import { EventEmitter } from 'node:events';
import { db } from '../db/index.ts';
import {
  generationJobs,
  generationEvents,
  projects,
  projectVersions,
  projectMessages,
  aiUsageLogs,
  aiProviders,
  projectAdminUsers,
  projectAdminRecords,
  auditLogs,
  type ProjectFile,
  type ProjectAdminConfig,
} from '../db/schema.ts';
import { eq, desc } from 'drizzle-orm';
import { generateOrModifyProjectWithAI, type ProviderRecord } from './aiEngine.ts';
import { verifyAndBundleProject } from './projectBuilder.ts';
import { mergeProjectFiles } from '../utils/forgeLogic.ts';
import { createProjectWithAdmin, getOwnedProjectById, getProjectDetailsBundle } from '../db/queries.ts';

export const jobEventEmitter = new EventEmitter();
jobEventEmitter.setMaxListeners(100);

export async function createGenerationJob(params: {
  userId: number;
  projectId?: number | null;
  mode: 'create' | 'modify' | 'repair';
  prompt: string;
  providerId?: number | null;
}) {
  const inserted = await db
    .insert(generationJobs)
    .values({
      userId: params.userId,
      projectId: params.projectId ?? null,
      mode: params.mode,
      prompt: params.prompt,
      providerId: params.providerId ?? null,
      status: 'queued',
      currentStage: 'planning',
    })
    .returning();

  const job = inserted[0];
  await emitJobEvent({
    jobId: job.id,
    projectId: job.projectId,
    status: 'RUNNING',
    operation: 'plan',
    message: `[RUNNING] Analyzing prompt & preparing architecture for: "${params.prompt.slice(0, 60)}"`,
  });

  // Run in background asynchronously without blocking HTTP response
  runGenerationJobWorker(job.id).catch((err) => {
    console.error(`Background generation job #${job.id} crashed:`, err);
  });

  return job;
}

async function emitJobEvent(params: {
  jobId: number;
  projectId?: number | null;
  status: 'RUNNING' | 'COMPLETED' | 'ERROR' | 'FIXED';
  operation: string;
  filePath?: string | null;
  message: string;
  detail?: string | null;
}) {
  const eventRecord = await db
    .insert(generationEvents)
    .values({
      jobId: params.jobId,
      projectId: params.projectId ?? null,
      status: params.status,
      operation: params.operation,
      filePath: params.filePath ?? null,
      message: params.message,
      detail: params.detail ?? null,
    })
    .returning();

  jobEventEmitter.emit(`job:${params.jobId}`, eventRecord[0]);
  return eventRecord[0];
}

async function updateJobState(jobId: number, patch: Partial<typeof generationJobs.$inferInsert>) {
  const updated = await db
    .update(generationJobs)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(generationJobs.id, jobId))
    .returning();
  return updated[0];
}

async function runGenerationJobWorker(jobId: number) {
  const jobRows = await db.select().from(generationJobs).where(eq(generationJobs.id, jobId)).limit(1);
  const job = jobRows[0];
  if (!job) return;

  await updateJobState(jobId, { status: 'running', currentStage: 'generating' });

  try {
    const userProviders = await db.select().from(aiProviders).where(eq(aiProviders.userId, job.userId));
    const primary =
      (job.providerId && userProviders.find((p) => p.id === job.providerId)) ||
      userProviders.find((p) => p.isDefault) ||
      userProviders[0];

    if (!primary) {
      throw new Error('No active AI provider configured in workspace.');
    }

    let existingProject = job.projectId ? await getOwnedProjectById(job.projectId, job.userId) : null;

    await emitJobEvent({
      jobId,
      projectId: job.projectId,
      status: 'RUNNING',
      operation: 'plan',
      message: `[RUNNING] Calling AI provider (${primary.label} / ${primary.modelName})`,
    });

    const aiResult = await generateOrModifyProjectWithAI({
      prompt: job.prompt,
      mode: existingProject ? ((job.mode === 'create' ? 'modify' : job.mode) as 'create' | 'modify' | 'repair') : 'create',
      existingProject: existingProject
        ? {
            name: existingProject.name,
            description: existingProject.description,
            appType: existingProject.appType,
            files: existingProject.filesJson,
            dbSchemaSql: existingProject.dbSchemaSql,
          }
        : undefined,
      primaryProvider: primary,
      fallbackProviders: userProviders,
      allowFallback: true,
    });

    await updateJobState(jobId, {
      providerUsed: aiResult.providerUsed,
      modelUsed: aiResult.modelUsed,
      summary: aiResult.summary,
      currentStage: 'files',
    });

    await db.insert(aiUsageLogs).values({
      userId: job.userId,
      projectId: existingProject?.id ?? null,
      providerType: aiResult.providerUsed,
      modelName: aiResult.modelUsed,
      promptTokens: aiResult.promptTokens,
      completionTokens: aiResult.completionTokens,
      totalTokens: aiResult.totalTokens,
      latencyMs: aiResult.latencyMs,
      status: aiResult.usedFallback ? 'fallback' : 'success',
    });

    // Emit live file events for each generated/modified file
    for (const f of aiResult.files) {
      const op = existingProject?.filesJson?.some((ef) => ef.path === f.path) ? 'modify_file' : 'create_file';
      await emitJobEvent({
        jobId,
        projectId: existingProject?.id ?? null,
        status: 'COMPLETED',
        operation: op,
        filePath: f.path,
        message: `[COMPLETED] ${op === 'create_file' ? 'Created' : 'Updated'} ${f.path} (${f.content.length} chars)`,
      });
    }

    await emitJobEvent({
      jobId,
      projectId: existingProject?.id ?? null,
      status: 'RUNNING',
      operation: 'deps',
      message: `[RUNNING] Configuring project dependencies & Cloud SQL schema (${aiResult.dbSchemaSql ? 'SQL DDL included' : 'standard'})`,
    });

    let targetProjectId = existingProject?.id;
    let nextVersion = (existingProject?.activeVersion ?? 0) + 1;
    let finalFiles = aiResult.files;
    let finalSchema = aiResult.dbSchemaSql || existingProject?.dbSchemaSql || '';

    if (!existingProject) {
      const adminConfig: ProjectAdminConfig = {
        enabled: aiResult.requiresAdmin,
        adminRoute: '/admin',
        roles: aiResult.adminRoles,
        modules: aiResult.adminModules,
        securityPolicy: {
          require2fa: true,
          sessionTimeoutMinutes: 60,
          auditTrailEnabled: true,
          ipAllowlistOnly: false,
        },
        analyticsSummary: {
          dailyActiveUsers: 84,
          conversionRate: '4.5%',
          monthlyRevenueCents: 0,
        },
      };

      const created = await createProjectWithAdmin({
        ownerId: job.userId,
        ownerEmail: 'vivneetkakodiya9131@gmail.com',
        ownerName: 'RoxForge Owner',
        name: aiResult.projectName,
        description: aiResult.description,
        appType: aiResult.appType,
        hasAutoAdmin: aiResult.requiresAdmin,
        adminConfig,
        dbSchemaSql: finalSchema,
        files: finalFiles,
        prompt: job.prompt,
        modelUsed: aiResult.modelUsed,
        tokensUsed: aiResult.totalTokens,
      });

      targetProjectId = created.id;
      nextVersion = created.activeVersion;
      await updateJobState(jobId, { projectId: created.id });
    } else {
      finalFiles = mergeProjectFiles(existingProject.filesJson, aiResult.files);
      const enableAdmin = existingProject.hasAutoAdmin || aiResult.requiresAdmin;
      const nextAdminConfig: ProjectAdminConfig = enableAdmin
        ? {
            ...existingProject.adminConfigJson,
            enabled: true,
            roles: existingProject.adminConfigJson.roles?.length ? existingProject.adminConfigJson.roles : aiResult.adminRoles,
            modules: existingProject.adminConfigJson.modules?.length ? existingProject.adminConfigJson.modules : aiResult.adminModules,
          }
        : existingProject.adminConfigJson;

      await db
        .update(projects)
        .set({
          filesJson: finalFiles,
          dbSchemaSql: finalSchema,
          hasAutoAdmin: enableAdmin,
          adminConfigJson: nextAdminConfig,
          activeVersion: nextVersion,
          status: 'draft',
          updatedAt: new Date(),
        })
        .where(eq(projects.id, existingProject.id));

      await db.insert(projectVersions).values({
        projectId: existingProject.id,
        versionNumber: nextVersion,
        summary: aiResult.summary,
        prompt: job.prompt,
        filesJson: finalFiles,
        dbSchemaSql: finalSchema,
      });

      await db.insert(projectMessages).values([
        {
          projectId: existingProject.id,
          role: 'user',
          content: job.prompt,
          tokensUsed: 0,
        },
        {
          projectId: existingProject.id,
          role: 'assistant',
          content: aiResult.summary,
          modelUsed: aiResult.modelUsed,
          tokensUsed: aiResult.totalTokens,
        },
      ]);
    }

    // Build & Verify with esbuild
    await updateJobState(jobId, { currentStage: 'building' });
    await emitJobEvent({
      jobId,
      projectId: targetProjectId,
      status: 'RUNNING',
      operation: 'build',
      message: `[RUNNING] Compiling & verifying project bundle with esbuild...`,
    });

    let buildRes = await verifyAndBundleProject(finalFiles);

    // Auto-repair loop if build fails
    if (!buildRes.success && targetProjectId) {
      await updateJobState(jobId, { currentStage: 'repairing' });
      await emitJobEvent({
        jobId,
        projectId: targetProjectId,
        status: 'ERROR',
        operation: 'repair',
        message: `[ERROR] Build errors detected: ${buildRes.errorOutput?.slice(0, 180)}`,
        detail: buildRes.errorOutput,
      });

      const repairPrompt = `The previous code generation produced build errors:\n${buildRes.errorOutput}\nPlease fix all syntax, import, or brace errors and return corrected files.`;
      const repairResult = await generateOrModifyProjectWithAI({
        prompt: repairPrompt,
        mode: 'repair',
        existingProject: {
          name: aiResult.projectName,
          description: aiResult.description,
          appType: aiResult.appType,
          files: finalFiles,
          dbSchemaSql: finalSchema,
        },
        primaryProvider: primary,
        fallbackProviders: userProviders,
        allowFallback: true,
      });

      finalFiles = mergeProjectFiles(finalFiles, repairResult.files);
      buildRes = await verifyAndBundleProject(finalFiles);

      if (buildRes.success) {
        await emitJobEvent({
          jobId,
          projectId: targetProjectId,
          status: 'FIXED',
          operation: 'repair',
          message: `[FIXED] Automatic AI self-repair successfully resolved build errors.`,
        });
      }
    }

    if (!buildRes.success) {
      throw new Error(`Build verification failed: ${buildRes.errorOutput}`);
    }

    if (targetProjectId) {
      await db
        .update(projects)
        .set({ status: 'live', updatedAt: new Date() })
        .where(eq(projects.id, targetProjectId));
    }

    await updateJobState(jobId, {
      status: 'completed',
      currentStage: 'completed',
      checkpointVersion: nextVersion,
      completedAt: new Date(),
    });

    await emitJobEvent({
      jobId,
      projectId: targetProjectId,
      status: 'COMPLETED',
      operation: 'preview',
      message: `[COMPLETED] Build verified clean. Live preview ready for v${nextVersion}!`,
    });
  } catch (error: unknown) {
    const errMessage = error instanceof Error ? error.message : String(error);
    console.error(`Generation job #${jobId} failed:`, errMessage);
    await updateJobState(jobId, {
      status: 'failed',
      currentStage: 'completed',
      errorMessage: errMessage,
      completedAt: new Date(),
    });

    await emitJobEvent({
      jobId,
      projectId: job.projectId,
      status: 'ERROR',
      operation: 'build',
      message: `[ERROR] Job failed: ${errMessage.slice(0, 240)}`,
      detail: errMessage,
    });
  }
}
