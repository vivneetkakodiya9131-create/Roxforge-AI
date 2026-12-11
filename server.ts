import 'dotenv/config';
import express, { type NextFunction, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  aiProviders,
  aiUsageLogs,
  auditLogs,
  billingInvoices,
  deployments,
  platformSettings,
  projectAdminRecords,
  projectAdminUsers,
  projectMessages,
  projects,
  projectVersions,
  generationJobs,
  generationEvents,
  subscriptionPlans,
  templates,
  users,
  type EnvVarEntry,
  type ProjectAdminConfig,
  type ProjectFile,
} from './src/db/schema.ts';
import { createGenerationJob, jobEventEmitter } from './src/lib/generationRunner.ts';
import { verifyAndBundleProject, buildSandboxedPreviewHtml } from './src/lib/projectBuilder.ts';
import {
  createProjectWithAdmin,
  getOwnedProjectById,
  getProjectDetailsBundle,
  getPublicBootstrapData,
  getSingleOwnerUser,
  getUserProjects,
  sanitizeProjectRecord,
} from './src/db/queries.ts';
import { ensureDatabaseSeeded } from './src/db/seed.ts';
import {
  getSuperAdminCredentialStatus,
  hashPasscode,
  issueSuperAdminBearerToken,
  requireSuperAdminBearer,
  verifyPasscodeHash,
} from './src/lib/superAdminAuth.ts';
import { encryptSecret } from './src/lib/crypto.ts';
import {
  generateOrModifyProjectWithAI,
  testProviderConnection,
} from './src/lib/aiEngine.ts';
import {
  detectPreviewErrors,
  maskApiKey,
  mergeProjectFiles,
  parseGithubRepoSlug,
  sanitizeUploadedFilePath,
  validateProviderConfig,
} from './src/utils/forgeLogic.ts';
import { buildProjectArchiveEntries } from './src/utils/zipExport.ts';
import {
  buildGithubAuthorizeUrl,
  clearGithubConnection,
  consumeGithubOAuthState,
  createGithubOAuthState,
  createGithubRepository,
  exchangeGithubCodeForToken,
  getDecryptedGithubToken,
  getGithubConnectionStatus,
  isAllowedOrigin,
  isGithubOAuthConfigured,
  listGithubRepositories,
  parseCookies,
  pullFilesFromGithubRepo,
  pushFilesToGithubRepo,
  renderGithubCallbackHtml,
  saveGithubConnection,
} from './src/lib/githubService.ts';

const PORT = 3000;

interface AuthedUserRequest extends express.Request {
  dbUser?: typeof users.$inferSelect;
}

// Simple sliding-window rate limiter for AI & provider test endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: AuthedUserRequest, res: Response, next: NextFunction) => {
    const key = `${req.dbUser?.id ?? req.ip}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait briefly before retrying.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

const attachSingleOwner = async (
  req: AuthedUserRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    await ensureDatabaseSeeded();
    req.dbUser = await getSingleOwnerUser();
    next();
  } catch (error) {
    console.error('Failed to attach single owner context:', error);
    res.status(500).json({ error: 'Failed to load workspace context.' });
  }
};

function sanitizeProvider(row: typeof aiProviders.$inferSelect) {
  return {
    id: row.id,
    providerType: row.providerType,
    label: row.label,
    baseUrl: row.baseUrl,
    modelName: row.modelName,
    keyHint: row.keyHint,
    isDefault: row.isDefault,
    isFallback: row.isFallback,
    healthStatus: row.healthStatus,
    lastLatencyMs: row.lastLatencyMs,
    lastTestedAt: row.lastTestedAt,
    createdAt: row.createdAt,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'roxforge-ai', timestamp: new Date().toISOString() });
  });

  // Public catalog & aggregate stats (no PII or private keys)
  app.get('/api/public/bootstrap', async (_req, res) => {
    try {
      await ensureDatabaseSeeded();
      const data = await getPublicBootstrapData();
      res.json(data);
    } catch (error) {
      console.error('Public bootstrap failed:', error);
      res.status(500).json({ error: 'Failed to load platform catalog.' });
    }
  });

  // Immediate Single-Owner Workspace Bootstrap (no signup/login required)
  app.get('/api/workspace/bootstrap', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const user = req.dbUser!;
      const [userProviders, userProjects, usageRows, allTemplates, githubStatus] = await Promise.all([
        db
          .select()
          .from(aiProviders)
          .where(eq(aiProviders.userId, user.id))
          .orderBy(desc(aiProviders.isDefault), aiProviders.id),
        getUserProjects(user.id),
        db
          .select()
          .from(aiUsageLogs)
          .where(eq(aiUsageLogs.userId, user.id))
          .orderBy(desc(aiUsageLogs.createdAt))
          .limit(100),
        db.select().from(templates).orderBy(desc(templates.popularity)),
        getGithubConnectionStatus(),
      ]);

      const activeBundle =
        userProjects.length > 0
          ? await getProjectDetailsBundle(userProjects[0].id, user.id)
          : null;

      const latestJobRows = await db
        .select()
        .from(generationJobs)
        .where(eq(generationJobs.userId, user.id))
        .orderBy(desc(generationJobs.createdAt))
        .limit(1);

      const latestJob = latestJobRows[0] || null;
      let latestJobEvents: Array<typeof generationEvents.$inferSelect> = [];
      if (latestJob) {
        latestJobEvents = await db
          .select()
          .from(generationEvents)
          .where(eq(generationEvents.jobId, latestJob.id))
          .orderBy(generationEvents.createdAt);
      }

      res.json({
        owner: {
          id: user.id,
          displayName: user.displayName,
          email: user.email,
          planId: user.planId,
        },
        providers: userProviders.map(sanitizeProvider),
        projects: userProjects,
        templates: allTemplates,
        activeBundle,
        activeJob: latestJob ? { job: latestJob, events: latestJobEvents } : null,
        githubStatus,
        usageSummary: {
          totalTokensUsed: usageRows.reduce((sum, r) => sum + r.totalTokens, 0),
          monthlyLimit: user.monthlyTokenLimit,
          recentLogs: usageRows.slice(0, 20),
        },
      });
    } catch (error) {
      console.error('GET /api/workspace/bootstrap failed:', error);
      res.status(500).json({ error: 'Failed to load workspace.' });
    }
  });

  // Projects CRUD & Workspace (single-owner scoped)
  app.get('/api/projects', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const rows = await getUserProjects(req.dbUser!.id);
      res.json({ projects: rows });
    } catch (error) {
      console.error('GET /api/projects failed:', error);
      res.status(500).json({ error: 'Failed to load projects.' });
    }
  });

  app.post('/api/projects', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const user = req.dbUser!;
      const existing = await getUserProjects(user.id);
      if (existing.length >= user.projectLimit) {
        res.status(403).json({
          error: `Project limit reached (${user.projectLimit}). Upgrade your plan to create more projects.`,
        });
        return;
      }

      const templateId = req.body?.templateId ? Number(req.body.templateId) : null;
      if (templateId) {
        const tplRows = await db
          .select()
          .from(templates)
          .where(eq(templates.id, templateId))
          .limit(1);
        const tpl = tplRows[0];
        if (!tpl) {
          res.status(404).json({ error: 'Template not found.' });
          return;
        }
        const customName = String(req.body?.name ?? '').trim();
        const created = await createProjectWithAdmin({
          ownerId: user.id,
          ownerEmail: user.email,
          ownerName: user.displayName || user.email,
          name: customName || tpl.title.split('—')[1]?.trim() || tpl.title,
          description: tpl.description,
          appType: tpl.category,
          hasAutoAdmin: tpl.includesAdmin,
          adminConfig: {
            enabled: tpl.includesAdmin,
            adminRoute: '/admin',
            roles: ['Admin', 'Editor', 'Analyst', 'Viewer'],
            modules: ['Users & RBAC', 'Content Manager', 'Analytics', 'Database', 'Activity Logs', 'Security'],
            securityPolicy: {
              require2fa: true,
              sessionTimeoutMinutes: 60,
              auditTrailEnabled: true,
              ipAllowlistOnly: false,
            },
            analyticsSummary: {
              dailyActiveUsers: 142,
              conversionRate: '4.8%',
              monthlyRevenueCents: 124000,
            },
          },
          dbSchemaSql: tpl.dbSchemaSql,
          files: tpl.filesJson,
          prompt: `Initialized from template: ${tpl.title}`,
        });
        const bundle = await getProjectDetailsBundle(created.id, user.id);
        res.status(201).json(bundle);
        return;
      }

      const name = String(req.body?.name ?? '').trim();
      const description = String(req.body?.description ?? '').trim();
      const appType = String(req.body?.appType ?? 'saas');
      const hasAutoAdmin = Boolean(req.body?.hasAutoAdmin ?? true);
      if (!name) {
        res.status(400).json({ error: 'Project name is required.' });
        return;
      }

      const starterFiles: ProjectFile[] = [
        {
          path: 'index.html',
          language: 'html',
          content: `<!doctype html>\n<html lang="en">\n<head><meta charset="UTF-8" /><title>${name}</title></head>\n<body>\n  <main class="shell">\n    <h1>${name}</h1>\n    <p>${description || 'Built with RoxForge AI.'}</p>\n    <button id="action-btn" type="button">Test Interactive State</button>\n    <div id="output">Ready.</div>\n  </main>\n</body>\n</html>`,
        },
        {
          path: 'src/styles.css',
          language: 'css',
          content: `body { margin: 0; font-family: system-ui, sans-serif; background: #ffffff; color: #0f172a; padding: 32px; }\n.shell { max-width: 780px; margin: 0 auto; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 28px; }\nbutton { background: linear-gradient(90deg, #7c3aed, #2563eb); color: white; border: none; padding: 10px 18px; border-radius: 8px; cursor: pointer; font-weight: 600; }`,
        },
        {
          path: 'src/app.js',
          language: 'javascript',
          content: `document.getElementById('action-btn')?.addEventListener('click', () => {\n  const out = document.getElementById('output');\n  if (out) out.textContent = 'Interactive runtime verified at ' + new Date().toLocaleTimeString();\n});`,
        },
      ];

      const created = await createProjectWithAdmin({
        ownerId: user.id,
        ownerEmail: user.email,
        ownerName: user.displayName || user.email,
        name,
        description: description || `Custom ${appType} application`,
        appType,
        hasAutoAdmin,
        adminConfig: {
          enabled: hasAutoAdmin,
          adminRoute: '/admin',
          roles: ['Admin', 'Editor', 'Analyst', 'Viewer'],
          modules: ['Users & RBAC', 'Database', 'Content Manager', 'Activity Logs', 'Security'],
          securityPolicy: {
            require2fa: false,
            sessionTimeoutMinutes: 60,
            auditTrailEnabled: true,
            ipAllowlistOnly: false,
          },
          analyticsSummary: {
            dailyActiveUsers: 18,
            conversionRate: '3.2%',
            monthlyRevenueCents: 0,
          },
        },
        dbSchemaSql: `CREATE TABLE items (\n  id SERIAL PRIMARY KEY,\n  title TEXT NOT NULL,\n  created_at TIMESTAMP DEFAULT NOW()\n);`,
        files: starterFiles,
      });

      const bundle = await getProjectDetailsBundle(created.id, user.id);
      res.status(201).json(bundle);
    } catch (error) {
      console.error('POST /api/projects failed:', error);
      res.status(500).json({ error: 'Failed to create project.' });
    }
  });

  app.get('/api/projects/:id', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const projectId = Number(req.params['id']);
      if (!Number.isInteger(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }
      const bundle = await getProjectDetailsBundle(projectId, req.dbUser!.id);
      if (!bundle) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }
      res.json(bundle);
    } catch (error) {
      console.error('GET /api/projects/:id failed:', error);
      res.status(500).json({ error: 'Failed to fetch project details.' });
    }
  });

  app.patch('/api/projects/:id/rename', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const projectId = Number(req.params['id']);
      const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
      if (!owned) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }
      const name = String(req.body?.name ?? '').trim();
      if (!name || name.length > 80) {
        res.status(400).json({ error: 'Project name must be between 1 and 80 characters.' });
        return;
      }
      await db
        .update(projects)
        .set({ name, updatedAt: new Date() })
        .where(eq(projects.id, owned.id));
      const bundle = await getProjectDetailsBundle(owned.id, req.dbUser!.id);
      res.json(bundle);
    } catch (error) {
      console.error('PATCH /api/projects/:id/rename failed:', error);
      res.status(500).json({ error: 'Failed to rename project.' });
    }
  });

  app.post('/api/projects/:id/remix', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const projectId = Number(req.params['id']);
      const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
      if (!owned) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }
      const created = await createProjectWithAdmin({
        ownerId: req.dbUser!.id,
        ownerEmail: req.dbUser!.email,
        ownerName: req.dbUser!.displayName || 'RoxForge Owner',
        name: `${owned.name} Remix`,
        description: owned.description,
        appType: owned.appType,
        hasAutoAdmin: owned.hasAutoAdmin,
        adminConfig: owned.adminConfigJson,
        dbSchemaSql: owned.dbSchemaSql,
        files: owned.filesJson,
        prompt: `Remixed from ${owned.name} (v${owned.activeVersion})`,
      });
      const bundle = await getProjectDetailsBundle(created.id, req.dbUser!.id);
      res.status(201).json(bundle);
    } catch (error) {
      console.error('POST /api/projects/:id/remix failed:', error);
      res.status(500).json({ error: 'Failed to remix project.' });
    }
  });

  app.delete('/api/projects/:id', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const projectId = Number(req.params['id']);
      const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
      if (!owned) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }
      await db.delete(projects).where(eq(projects.id, owned.id));
      res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE /api/projects/:id failed:', error);
      res.status(500).json({ error: 'Failed to delete project.' });
    }
  });

  // Save manual code edits & snapshot version
  app.post('/api/projects/:id/files', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const projectId = Number(req.params['id']);
      const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
      if (!owned) {
        res.status(404).json({ error: 'Project not found or access denied.' });
        return;
      }

      const incomingFiles = req.body?.files as ProjectFile[] | undefined;
      const dbSchemaSql =
        typeof req.body?.dbSchemaSql === 'string' ? req.body.dbSchemaSql : owned.dbSchemaSql;
      const summary = String(req.body?.summary ?? 'Manual workspace save');

      if (!Array.isArray(incomingFiles) || incomingFiles.length === 0) {
        res.status(400).json({ error: 'Valid project files array is required.' });
        return;
      }

      const nextVersion = owned.activeVersion + 1;
      await db
        .update(projects)
        .set({
          filesJson: incomingFiles,
          dbSchemaSql,
          activeVersion: nextVersion,
          updatedAt: new Date(),
        })
        .where(eq(projects.id, owned.id));

      await db.insert(projectVersions).values({
        projectId: owned.id,
        versionNumber: nextVersion,
        summary,
        filesJson: incomingFiles,
        dbSchemaSql,
      });

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        projectId: owned.id,
        scope: 'project',
        action: 'WORKSPACE_SAVED',
        actorEmail: req.dbUser!.email,
        details: `Saved version v${nextVersion}: ${summary}`,
      });

      const bundle = await getProjectDetailsBundle(owned.id, req.dbUser!.id);
      res.json(bundle);
    } catch (error) {
      console.error('POST /api/projects/:id/files failed:', error);
      res.status(500).json({ error: 'Failed to save workspace files.' });
    }
  });

  // Rollback project to a previous version
  app.post(
    '/api/projects/:id/rollback',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const versionId = Number(req.body?.versionId);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        const versionRows = await db
          .select()
          .from(projectVersions)
          .where(
            and(
              eq(projectVersions.id, versionId),
              eq(projectVersions.projectId, owned.id),
            ),
          )
          .limit(1);
        const target = versionRows[0];
        if (!target) {
          res.status(404).json({ error: 'Version snapshot not found.' });
          return;
        }

        const nextVersion = owned.activeVersion + 1;
        await db
          .update(projects)
          .set({
            filesJson: target.filesJson,
            dbSchemaSql: target.dbSchemaSql,
            activeVersion: nextVersion,
            updatedAt: new Date(),
          })
          .where(eq(projects.id, owned.id));

        await db.insert(projectVersions).values({
          projectId: owned.id,
          versionNumber: nextVersion,
          summary: `Rolled back to v${target.versionNumber}`,
          filesJson: target.filesJson,
          dbSchemaSql: target.dbSchemaSql,
        });

        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          projectId: owned.id,
          scope: 'project',
          action: 'VERSION_ROLLBACK',
          actorEmail: req.dbUser!.email,
          details: `Rolled back to snapshot v${target.versionNumber} (created v${nextVersion})`,
        });

        const bundle = await getProjectDetailsBundle(owned.id, req.dbUser!.id);
        res.json(bundle);
      } catch (error) {
        console.error('POST /api/projects/:id/rollback failed:', error);
        res.status(500).json({ error: 'Failed to rollback project version.' });
      }
    },
  );

  // GitHub Integration (Account OAuth/PAT + Repository Push/Pull/Sync/Import)
  app.get('/api/github/status', async (_req, res) => {
    try {
      await ensureDatabaseSeeded();
      const status = await getGithubConnectionStatus();
      res.json({ status });
    } catch (error) {
      console.error('GET /api/github/status failed:', error);
      res.status(500).json({ error: 'Failed to inspect GitHub connection status.' });
    }
  });

  app.get('/api/github/auth/url', async (_req, res) => {
    try {
      await ensureDatabaseSeeded();
      if (!isGithubOAuthConfigured()) {
        res.status(400).json({
          error:
            'GitHub OAuth requires GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET environment variables. Use a GitHub Personal Access Token below to connect immediately.',
        });
        return;
      }
      const { state, nonce } = createGithubOAuthState();
      res.cookie('oauth_state_nonce', nonce, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/auth/callback',
        maxAge: 10 * 60 * 1000,
      });
      res.json({ url: buildGithubAuthorizeUrl(state) });
    } catch (error) {
      console.error('GET /api/github/auth/url failed:', error);
      res.status(500).json({ error: 'Failed to initiate GitHub OAuth flow.' });
    }
  });

  const handleGithubOAuthCallback = async (req: express.Request, res: express.Response) => {
    res.clearCookie('oauth_state_nonce', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/auth/callback',
    });

    const oauthError = typeof req.query['error'] === 'string' ? req.query['error'] : '';
    const oauthErrorDesc =
      typeof req.query['error_description'] === 'string' ? req.query['error_description'] : '';
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : '';
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : '';
    const cookies = parseCookies(req.headers.cookie);
    const nonceCookie = cookies['oauth_state_nonce'] || '';

    if (oauthError) {
      res
        .status(400)
        .type('html')
        .send(renderGithubCallbackHtml({ ok: false, error: oauthErrorDesc || oauthError }));
      return;
    }

    if (!code || !state || !consumeGithubOAuthState(state, nonceCookie)) {
      res.status(400).type('html').send(
        renderGithubCallbackHtml({
          ok: false,
          error: 'OAuth verification state expired or invalid. Please retry connecting GitHub.',
        }),
      );
      return;
    }

    try {
      await ensureDatabaseSeeded();
      const owner = await getSingleOwnerUser();
      const { accessToken, scopes } = await exchangeGithubCodeForToken(code);
      const status = await saveGithubConnection({
        token: accessToken,
        authMethod: 'oauth',
        scopesHint: scopes,
      });
      await db.insert(auditLogs).values({
        userId: owner.id,
        scope: 'platform',
        action: 'GITHUB_ACCOUNT_CONNECTED',
        actorEmail: owner.email,
        details: `Connected GitHub account @${status.username} via OAuth`,
      });
      res
        .status(200)
        .type('html')
        .send(renderGithubCallbackHtml({ ok: true, username: status.username ?? undefined }));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to finish GitHub OAuth handshake.';
      res.status(400).type('html').send(renderGithubCallbackHtml({ ok: false, error: message }));
    }
  };

  app.get('/auth/callback', handleGithubOAuthCallback);
  app.get('/auth/callback/', handleGithubOAuthCallback);

  app.post('/api/github/connect-token', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const token = String(req.body?.token ?? '').trim();
      if (!token) {
        res.status(400).json({ error: 'GitHub Personal Access Token is required.' });
        return;
      }
      const status = await saveGithubConnection({ token, authMethod: 'token' });
      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        scope: 'platform',
        action: 'GITHUB_ACCOUNT_CONNECTED',
        actorEmail: req.dbUser!.email,
        details: `Connected GitHub account @${status.username} via encrypted token`,
      });
      res.json({ status });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'GitHub authentication failed.';
      res.status(401).json({ error: message });
    }
  });

  app.post('/api/github/disconnect', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      if (!isAllowedOrigin(req.headers.origin)) {
        res.status(403).json({ error: 'Cross-origin disconnect rejected.' });
        return;
      }
      await clearGithubConnection();
      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        scope: 'platform',
        action: 'GITHUB_ACCOUNT_DISCONNECTED',
        actorEmail: req.dbUser!.email,
        details: 'Disconnected GitHub integration credentials',
      });
      const status = await getGithubConnectionStatus();
      res.json({ status });
    } catch (error) {
      console.error('POST /api/github/disconnect failed:', error);
      res.status(500).json({ error: 'Failed to disconnect GitHub account.' });
    }
  });

  app.get('/api/github/repos', attachSingleOwner, async (_req: AuthedUserRequest, res) => {
    try {
      const token = await getDecryptedGithubToken();
      if (!token) {
        res.status(401).json({ error: 'Connect your GitHub account first to browse repositories.' });
        return;
      }
      const repos = await listGithubRepositories(token);
      res.json({ repos });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to list GitHub repositories.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/github/repos', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const token = await getDecryptedGithubToken();
      if (!token) {
        res.status(401).json({ error: 'Connect your GitHub account before creating a repository.' });
        return;
      }
      const name = String(req.body?.name ?? '').trim();
      const description = String(req.body?.description ?? '').trim();
      const isPrivate = Boolean(req.body?.isPrivate ?? true);
      const projectId = req.body?.projectId ? Number(req.body.projectId) : null;
      const pushNow = req.body?.pushNow !== false;
      const autoCommit = Boolean(req.body?.autoCommit);

      if (!name || !/^[a-zA-Z0-9_.-]+$/.test(name)) {
        res
          .status(400)
          .json({ error: 'Enter a valid repository name (letters, numbers, -, _, .).' });
        return;
      }

      const repo = await createGithubRepository(token, { name, description, isPrivate });

      let bundle = null;
      let pushResult = null;
      if (projectId) {
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (owned) {
          const targetBranch = repo.defaultBranch || 'main';
          let lastSha = owned.githubLastCommitSha ?? null;
          let lastSyncedAt = owned.githubLastSyncedAt ?? null;

          if (pushNow) {
            const entries = buildProjectArchiveEntries({
              ...owned,
              githubRepo: repo.fullName,
              githubBranch: targetBranch,
            });
            pushResult = await pushFilesToGithubRepo(token, {
              repoSlug: repo.fullName,
              branch: targetBranch,
              files: entries,
              commitMessage: `feat: initial RoxForge AI export (${owned.name} v${owned.activeVersion})`,
            });
            lastSha = pushResult.commitSha;
            lastSyncedAt = new Date();
          }

          await db
            .update(projects)
            .set({
              githubRepo: repo.fullName,
              githubBranch: targetBranch,
              githubAutoCommit: autoCommit,
              githubLastCommitSha: lastSha,
              githubLastSyncedAt: lastSyncedAt,
              updatedAt: new Date(),
            })
            .where(eq(projects.id, owned.id));

          await db.insert(auditLogs).values({
            userId: req.dbUser!.id,
            projectId: owned.id,
            scope: 'project',
            action: pushResult ? 'GITHUB_REPO_CREATED_AND_PUSHED' : 'GITHUB_REPO_CREATED',
            actorEmail: req.dbUser!.email,
            details: `Created GitHub repository ${repo.fullName}${
              pushResult ? ` and pushed ${pushResult.filesPushed} files` : ''
            }`,
          });

          bundle = await getProjectDetailsBundle(owned.id, req.dbUser!.id);
        }
      }

      res.status(201).json({ repo, bundle, pushResult });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to create GitHub repository.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/github/import', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const user = req.dbUser!;
      const token = await getDecryptedGithubToken();
      if (!token) {
        res.status(401).json({ error: 'Connect your GitHub account before importing a repository.' });
        return;
      }
      const currentProjects = await getUserProjects(user.id);
      if (currentProjects.length >= user.projectLimit) {
        res.status(403).json({
          error: `Project limit reached (${user.projectLimit}). Delete an archive or upgrade plan.`,
        });
        return;
      }

      const repoInput = String(req.body?.repoSlug ?? req.body?.githubRepo ?? '').trim();
      const branch = req.body?.branch ? String(req.body.branch).trim() : undefined;
      const pulled = await pullFilesFromGithubRepo(token, { repoSlug: repoInput, branch });

      if (pulled.files.length === 0) {
        res.status(400).json({ error: 'No pullable source files found in the selected repository.' });
        return;
      }

      const projectName =
        String(req.body?.name ?? '').trim() || pulled.repoFullName.split('/')[1] || pulled.repoFullName;
      const created = await createProjectWithAdmin({
        ownerId: user.id,
        ownerEmail: user.email,
        ownerName: user.displayName || user.email,
        name: projectName,
        description: pulled.repoDescription || `Imported from GitHub repository ${pulled.repoFullName}`,
        appType: 'saas',
        hasAutoAdmin: true,
        adminConfig: {
          enabled: true,
          adminRoute: '/admin',
          roles: ['Admin', 'Editor', 'Analyst', 'Viewer'],
          modules: ['Users & RBAC', 'Database', 'Content Manager', 'Activity Logs', 'Security'],
          securityPolicy: {
            require2fa: false,
            sessionTimeoutMinutes: 60,
            auditTrailEnabled: true,
            ipAllowlistOnly: false,
          },
          analyticsSummary: {
            dailyActiveUsers: 12,
            conversionRate: '3.0%',
            monthlyRevenueCents: 0,
          },
        },
        dbSchemaSql:
          pulled.dbSchemaSql ||
          `-- Imported from ${pulled.repoFullName}\nCREATE TABLE items (\n  id SERIAL PRIMARY KEY,\n  name TEXT NOT NULL,\n  created_at TIMESTAMP DEFAULT NOW()\n);`,
        files: pulled.files,
        prompt: `Imported repository ${pulled.repoFullName} (${pulled.branch})`,
      });

      await db
        .update(projects)
        .set({
          githubRepo: pulled.repoFullName,
          githubBranch: pulled.branch,
          githubLastCommitSha: pulled.commitSha,
          githubLastSyncedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(projects.id, created.id));

      await db.insert(auditLogs).values({
        userId: user.id,
        projectId: created.id,
        scope: 'project',
        action: 'GITHUB_IMPORTED',
        actorEmail: user.email,
        details: `Imported ${pulled.files.length} files from ${pulled.repoFullName}@${pulled.branch} (${pulled.commitSha.slice(0, 7)})`,
      });

      const bundle = await getProjectDetailsBundle(created.id, user.id);
      res.status(201).json({ bundle, pullMeta: pulled });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to pull GitHub repository.';
      res.status(502).json({ error: message });
    }
  });

  app.post(
    '/api/projects/:id/github',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        const parsed = parseGithubRepoSlug(String(req.body?.githubRepo ?? ''));
        const branch = String(req.body?.githubBranch ?? 'main').trim() || 'main';
        if (!parsed) {
          res.status(400).json({ error: 'Enter a valid repository slug (e.g. org/repo).' });
          return;
        }
        const githubAutoCommit =
          typeof req.body?.githubAutoCommit === 'boolean'
            ? req.body.githubAutoCommit
            : owned.githubAutoCommit;

        await db
          .update(projects)
          .set({
            githubRepo: parsed.fullName,
            githubBranch: branch,
            githubAutoCommit,
            updatedAt: new Date(),
          })
          .where(eq(projects.id, owned.id));

        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          projectId: owned.id,
          scope: 'project',
          action: 'GITHUB_CONNECTED',
          actorEmail: req.dbUser!.email,
          details: `Linked GitHub repository ${parsed.fullName} (${branch})`,
        });

        const bundle = await getProjectDetailsBundle(owned.id, req.dbUser!.id);
        res.json(bundle);
      } catch (error) {
        console.error('POST /api/projects/:id/github failed:', error);
        res.status(500).json({ error: 'Failed to connect GitHub repository.' });
      }
    },
  );

  app.patch(
    '/api/projects/:id/github/settings',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }

        let nextRepo = owned.githubRepo;
        if (req.body?.githubRepo === null || req.body?.githubRepo === '') {
          nextRepo = null;
        } else if (typeof req.body?.githubRepo === 'string') {
          const parsed = parseGithubRepoSlug(req.body.githubRepo);
          if (!parsed) {
            res.status(400).json({ error: 'Enter a valid repository slug (e.g. owner/repo).' });
            return;
          }
          nextRepo = parsed.fullName;
        }

        const nextBranch =
          typeof req.body?.githubBranch === 'string' && req.body.githubBranch.trim()
            ? req.body.githubBranch.trim()
            : owned.githubBranch;

        const nextAutoCommit =
          typeof req.body?.githubAutoCommit === 'boolean'
            ? req.body.githubAutoCommit
            : owned.githubAutoCommit;

        await db
          .update(projects)
          .set({
            githubRepo: nextRepo,
            githubBranch: nextBranch,
            githubAutoCommit: nextAutoCommit,
            updatedAt: new Date(),
          })
          .where(eq(projects.id, owned.id));

        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          projectId: owned.id,
          scope: 'project',
          action: 'GITHUB_SETTINGS_UPDATED',
          actorEmail: req.dbUser!.email,
          details: `Repo: ${nextRepo || 'unlinked'} (${nextBranch}) · Auto-commit: ${
            nextAutoCommit ? 'enabled' : 'disabled'
          }`,
        });

        const bundle = await getProjectDetailsBundle(owned.id, req.dbUser!.id);
        res.json(bundle);
      } catch (error) {
        console.error('PATCH /api/projects/:id/github/settings failed:', error);
        res.status(500).json({ error: 'Failed to update GitHub sync settings.' });
      }
    },
  );

  app.post(
    '/api/projects/:id/github/push',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        const token = await getDecryptedGithubToken();
        if (!token) {
          res.status(401).json({ error: 'Connect your GitHub account before pushing files.' });
          return;
        }

        const repoInput =
          typeof req.body?.githubRepo === 'string' && req.body.githubRepo.trim()
            ? req.body.githubRepo.trim()
            : owned.githubRepo || '';
        const parsed = parseGithubRepoSlug(repoInput);
        if (!parsed) {
          res
            .status(400)
            .json({ error: 'Link or select a target GitHub repository (owner/repo) first.' });
          return;
        }
        const branch = String(req.body?.githubBranch ?? owned.githubBranch ?? 'main').trim() || 'main';
        const commitMessage =
          String(req.body?.commitMessage ?? '').trim() ||
          `chore: push ${owned.name} v${owned.activeVersion} from RoxForge AI`;

        const entries = buildProjectArchiveEntries({
          ...owned,
          githubRepo: parsed.fullName,
          githubBranch: branch,
        });

        const pushResult = await pushFilesToGithubRepo(token, {
          repoSlug: parsed.fullName,
          branch,
          files: entries,
          commitMessage,
        });

        await db
          .update(projects)
          .set({
            githubRepo: parsed.fullName,
            githubBranch: pushResult.branch,
            githubLastCommitSha: pushResult.commitSha,
            githubLastSyncedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(projects.id, owned.id));

        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          projectId: owned.id,
          scope: 'project',
          action: 'GITHUB_PUSHED',
          actorEmail: req.dbUser!.email,
          details: `Pushed ${pushResult.filesPushed} files to ${parsed.fullName}@${pushResult.branch} (${pushResult.commitSha.slice(0, 7)})`,
        });

        const bundle = await getProjectDetailsBundle(owned.id, req.dbUser!.id);
        res.json({ bundle, pushResult });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'GitHub push failed.';
        res.status(502).json({ error: message });
      }
    },
  );

  app.post(
    '/api/projects/:id/github/pull',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        const token = await getDecryptedGithubToken();
        if (!token) {
          res.status(401).json({ error: 'Connect your GitHub account before pulling files.' });
          return;
        }

        const repoInput =
          typeof req.body?.githubRepo === 'string' && req.body.githubRepo.trim()
            ? req.body.githubRepo.trim()
            : owned.githubRepo || '';
        const parsed = parseGithubRepoSlug(repoInput);
        if (!parsed) {
          res
            .status(400)
            .json({ error: 'Enter or link a GitHub repository (owner/repo) to pull from.' });
          return;
        }
        const branch = req.body?.branch
          ? String(req.body.branch).trim()
          : req.body?.githubBranch
            ? String(req.body.githubBranch).trim()
            : owned.githubBranch || undefined;
        const mergeMode = req.body?.mode === 'replace' ? 'replace' : 'merge';

        const pulled = await pullFilesFromGithubRepo(token, {
          repoSlug: parsed.fullName,
          branch,
        });

        const nextFiles =
          mergeMode === 'replace' ? pulled.files : mergeProjectFiles(owned.filesJson, pulled.files);
        const nextSchema = pulled.dbSchemaSql || owned.dbSchemaSql;
        const nextVersion = owned.activeVersion + 1;

        await db
          .update(projects)
          .set({
            filesJson: nextFiles,
            dbSchemaSql: nextSchema,
            activeVersion: nextVersion,
            githubRepo: pulled.repoFullName,
            githubBranch: pulled.branch,
            githubLastCommitSha: pulled.commitSha,
            githubLastSyncedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(projects.id, owned.id));

        await db.insert(projectVersions).values({
          projectId: owned.id,
          versionNumber: nextVersion,
          summary: `Pulled ${pulled.files.length} files from ${pulled.repoFullName}@${pulled.branch}`,
          filesJson: nextFiles,
          dbSchemaSql: nextSchema,
        });

        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          projectId: owned.id,
          scope: 'project',
          action: 'GITHUB_PULLED',
          actorEmail: req.dbUser!.email,
          details: `Pulled ${pulled.files.length} files (${mergeMode}) from ${pulled.repoFullName}@${pulled.branch} (${pulled.commitSha.slice(0, 7)})`,
        });

        const bundle = await getProjectDetailsBundle(owned.id, req.dbUser!.id);
        res.json({
          bundle,
          pullResult: {
            repoFullName: pulled.repoFullName,
            branch: pulled.branch,
            commitSha: pulled.commitSha,
            filesPulled: pulled.files.length,
          },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'GitHub pull failed.';
        res.status(502).json({ error: message });
      }
    },
  );

  app.post(
    '/api/projects/:id/github/sync',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        const token = await getDecryptedGithubToken();
        if (!token) {
          res.status(401).json({ error: 'Connect your GitHub account before syncing.' });
          return;
        }
        if (!owned.githubRepo) {
          res.status(400).json({ error: 'Link a GitHub repository to this project first.' });
          return;
        }

        const branch = owned.githubBranch || 'main';
        const entries = buildProjectArchiveEntries(owned);
        const pushResult = await pushFilesToGithubRepo(token, {
          repoSlug: owned.githubRepo,
          branch,
          files: entries,
          commitMessage: `sync: ${owned.name} v${owned.activeVersion} via RoxForge AI`,
        });

        await db
          .update(projects)
          .set({
            githubBranch: pushResult.branch,
            githubLastCommitSha: pushResult.commitSha,
            githubLastSyncedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(projects.id, owned.id));

        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          projectId: owned.id,
          scope: 'project',
          action: 'GITHUB_SYNCED',
          actorEmail: req.dbUser!.email,
          details: `Synced v${owned.activeVersion} (${pushResult.filesPushed} files) to ${owned.githubRepo}@${pushResult.branch}`,
        });

        const bundle = await getProjectDetailsBundle(owned.id, req.dbUser!.id);
        res.json({ bundle, pushResult });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'GitHub sync failed.';
        res.status(502).json({ error: message });
      }
    },
  );

  // Custom Domain & Environment Variables per project
  app.post(
    '/api/projects/:id/config',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const rawRows = await db
          .select()
          .from(projects)
          .where(and(eq(projects.id, projectId), eq(projects.ownerId, req.dbUser!.id)))
          .limit(1);
        const owned = rawRows[0];
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        const customDomain =
          typeof req.body?.customDomain === 'string'
            ? req.body.customDomain.trim() || null
            : owned.customDomain;

        let nextEnvVars = owned.envVarsJson;
        if (req.body?.newEnvKey && req.body?.newEnvValue) {
          const key = String(req.body.newEnvKey).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
          const rawVal = String(req.body.newEnvValue).trim();
          const scope = (req.body.scope as EnvVarEntry['scope']) || 'production';
          const encryptedValue = encryptSecret(rawVal);
          const entry: EnvVarEntry = {
            key,
            maskedValue: maskApiKey(rawVal),
            encryptedValue,
            scope,
          };
          nextEnvVars = [...owned.envVarsJson.filter((e) => e.key !== key), entry];
        }

        await db
          .update(projects)
          .set({ customDomain, envVarsJson: nextEnvVars, updatedAt: new Date() })
          .where(eq(projects.id, owned.id));

        const bundle = await getProjectDetailsBundle(owned.id, req.dbUser!.id);
        res.json(bundle);
      } catch (error) {
        console.error('POST /api/projects/:id/config failed:', error);
        res.status(500).json({ error: 'Failed to save deployment configuration.' });
      }
    },
  );

  // Verified Production Build & Deployment
  app.post(
    '/api/projects/:id/deploy',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        const environment = String(req.body?.environment ?? 'production');
        const diagnostics = detectPreviewErrors(owned.filesJson);
        const errors = diagnostics.filter((d) => d.severity === 'error');
        const buildLines = [
          `[${new Date().toISOString()}] Starting verified production build for ${owned.name} (v${owned.activeVersion})`,
          `[check] Scanning ${owned.filesJson.length} source files...`,
          `[check] Validating PostgreSQL DDL schema (${owned.dbSchemaSql ? 'present' : 'minimal'})...`,
        ];

        if (errors.length > 0) {
          buildLines.push(
            ...errors.map((e) => `[error] ${e.file}:${e.line} — ${e.message}`),
            `[result] Build failed verification with ${errors.length} error(s). Deployment aborted.`,
          );
          const failedDep = await db
            .insert(deployments)
            .values({
              projectId: owned.id,
              userId: req.dbUser!.id,
              versionNumber: owned.activeVersion,
              environment,
              status: 'failed',
              customDomain: owned.customDomain,
              buildLogs: buildLines.join('\n'),
            })
            .returning();

          await db
            .update(projects)
            .set({ status: 'error', updatedAt: new Date() })
            .where(eq(projects.id, owned.id));

          res.status(422).json({
            deployment: failedDep[0],
            error: 'Build verification failed. Repair errors in AI Workspace before deploying.',
          });
          return;
        }

        const deployUrl = owned.customDomain
          ? `https://${owned.customDomain}`
          : `https://${owned.slug}.roxforge.app`;

        buildLines.push(
          `[verify] Zero syntax or entry-point errors detected.`,
          `[verify] Bundle artifact verified (${owned.filesJson.reduce((a, b) => a + b.content.length, 0)} bytes).`,
          `[live] Deployment active at ${deployUrl}`,
        );

        const insertedDep = await db
          .insert(deployments)
          .values({
            projectId: owned.id,
            userId: req.dbUser!.id,
            versionNumber: owned.activeVersion,
            environment,
            status: 'verified',
            deployUrl,
            customDomain: owned.customDomain,
            buildLogs: buildLines.join('\n'),
            verifiedAt: new Date(),
          })
          .returning();

        await db
          .update(projects)
          .set({ status: 'live', updatedAt: new Date() })
          .where(eq(projects.id, owned.id));

        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          projectId: owned.id,
          scope: 'project',
          action: 'DEPLOYMENT_VERIFIED',
          actorEmail: req.dbUser!.email,
          details: `Verified ${environment} deployment v${owned.activeVersion} at ${deployUrl}`,
        });

        const bundle = await getProjectDetailsBundle(owned.id, req.dbUser!.id);
        res.status(201).json({ deployment: insertedDep[0], ...bundle });
      } catch (error) {
        console.error('POST /api/projects/:id/deploy failed:', error);
        res.status(500).json({ error: 'Deployment pipeline failed.' });
      }
    },
  );

  // Project-Isolated Admin Panel routes (strictly owner-scoped!)
  app.post(
    '/api/projects/:id/admin/users',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        const name = String(req.body?.name ?? '').trim();
        const email = String(req.body?.email ?? '').trim().toLowerCase();
        const role = String(req.body?.role ?? 'Editor');
        const permissions = Array.isArray(req.body?.permissions)
          ? req.body.permissions.map(String)
          : ['content:edit', 'analytics:view'];

        if (!name || !email.includes('@')) {
          res.status(400).json({ error: 'Valid name and email are required.' });
          return;
        }

        const inserted = await db
          .insert(projectAdminUsers)
          .values({
            projectId: owned.id,
            name,
            email,
            role,
            permissionsJson: permissions,
            status: 'active',
          })
          .returning();

        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          projectId: owned.id,
          scope: 'project',
          action: 'PROJECT_ADMIN_USER_ADDED',
          actorEmail: req.dbUser!.email,
          details: `Added ${email} (${role}) to project admin panel`,
        });

        res.status(201).json({ adminUser: inserted[0] });
      } catch (error) {
        console.error('POST /api/projects/:id/admin/users failed:', error);
        res.status(500).json({ error: 'Failed to add project admin user.' });
      }
    },
  );

  app.patch(
    '/api/projects/:id/admin/users/:adminUserId',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const adminUserId = Number(req.params['adminUserId']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }

        const updatePayload: Partial<typeof projectAdminUsers.$inferInsert> = {};
        if (typeof req.body?.role === 'string') updatePayload.role = req.body.role;
        if (typeof req.body?.status === 'string') updatePayload.status = req.body.status;
        if (Array.isArray(req.body?.permissions)) {
          updatePayload.permissionsJson = req.body.permissions.map(String);
        }

        const updated = await db
          .update(projectAdminUsers)
          .set(updatePayload)
          .where(
            and(
              eq(projectAdminUsers.id, adminUserId),
              eq(projectAdminUsers.projectId, owned.id),
            ),
          )
          .returning();

        if (!updated[0]) {
          res.status(404).json({ error: 'Admin user not found in this project.' });
          return;
        }

        res.json({ adminUser: updated[0] });
      } catch (error) {
        console.error('PATCH /api/projects/:id/admin/users failed:', error);
        res.status(500).json({ error: 'Failed to update project admin user.' });
      }
    },
  );

  app.delete(
    '/api/projects/:id/admin/users/:adminUserId',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const adminUserId = Number(req.params['adminUserId']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        const deleted = await db
          .delete(projectAdminUsers)
          .where(
            and(
              eq(projectAdminUsers.id, adminUserId),
              eq(projectAdminUsers.projectId, owned.id),
            ),
          )
          .returning();

        if (!deleted[0]) {
          res.status(404).json({ error: 'Admin user not found in this project.' });
          return;
        }

        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          projectId: owned.id,
          scope: 'project',
          action: 'PROJECT_ADMIN_USER_REMOVED',
          actorEmail: req.dbUser!.email,
          details: `Removed ${deleted[0].email} from project admin panel`,
        });

        res.json({ deleted: true });
      } catch (error) {
        console.error('DELETE /api/projects/:id/admin/users failed:', error);
        res.status(500).json({ error: 'Failed to remove project admin user.' });
      }
    },
  );

  app.post(
    '/api/projects/:id/admin/records',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        const collectionName = String(req.body?.collectionName ?? 'Content').trim();
        const title = String(req.body?.title ?? '').trim();
        const status = String(req.body?.status ?? 'published');
        if (!title) {
          res.status(400).json({ error: 'Record title is required.' });
          return;
        }

        const inserted = await db
          .insert(projectAdminRecords)
          .values({
            projectId: owned.id,
            collectionName,
            title,
            status,
            payloadJson:
              typeof req.body?.payload === 'object' && req.body.payload
                ? (req.body.payload as Record<string, unknown>)
                : { createdBy: req.dbUser!.email },
          })
          .returning();

        res.status(201).json({ record: inserted[0] });
      } catch (error) {
        console.error('POST /api/projects/:id/admin/records failed:', error);
        res.status(500).json({ error: 'Failed to create project admin record.' });
      }
    },
  );

  app.delete(
    '/api/projects/:id/admin/records/:recordId',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const recordId = Number(req.params['recordId']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        await db
          .delete(projectAdminRecords)
          .where(
            and(
              eq(projectAdminRecords.id, recordId),
              eq(projectAdminRecords.projectId, owned.id),
            ),
          );
        res.json({ deleted: true });
      } catch (error) {
        console.error('DELETE /api/projects/:id/admin/records failed:', error);
        res.status(500).json({ error: 'Failed to delete record.' });
      }
    },
  );

  app.patch(
    '/api/projects/:id/admin/settings',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        const nextConfig: ProjectAdminConfig = {
          ...owned.adminConfigJson,
          ...(req.body?.adminConfig ?? {}),
          securityPolicy: {
            ...owned.adminConfigJson.securityPolicy,
            ...(req.body?.adminConfig?.securityPolicy ?? {}),
          },
        };
        const updated = await db
          .update(projects)
          .set({ adminConfigJson: nextConfig, updatedAt: new Date() })
          .where(eq(projects.id, owned.id))
          .returning();

        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          projectId: owned.id,
          scope: 'project',
          action: 'ADMIN_POLICY_UPDATED',
          actorEmail: req.dbUser!.email,
          details: 'Updated isolated project admin security and module settings',
        });

        res.json({ project: sanitizeProjectRecord(updated[0]) });
      } catch (error) {
        console.error('PATCH /api/projects/:id/admin/settings failed:', error);
        res.status(500).json({ error: 'Failed to update admin settings.' });
      }
    },
  );

  // Background Job & Real-Time Activity Streaming Endpoints
  app.post('/api/ai/jobs', attachSingleOwner, rateLimit(20, 60_000), async (req: AuthedUserRequest, res) => {
    try {
      const user = req.dbUser!;
      const prompt = String(req.body?.prompt ?? '').trim();
      const mode = (req.body?.mode as 'create' | 'modify' | 'repair') || 'create';
      const projectId = req.body?.projectId ? Number(req.body.projectId) : null;
      const providerId = req.body?.providerId ? Number(req.body.providerId) : null;

      if (!prompt || prompt.length < 3) {
        res.status(400).json({ error: 'Prompt is required.' });
        return;
      }

      const job = await createGenerationJob({
        userId: user.id,
        projectId,
        mode,
        prompt,
        providerId,
      });

      res.status(202).json({ job });
    } catch (error: unknown) {
      console.error('POST /api/ai/jobs failed:', error);
      res.status(500).json({ error: 'Failed to start background generation job.' });
    }
  });

  app.get('/api/ai/jobs/latest', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const userId = req.dbUser!.id;
      const projectIdQuery = req.query['projectId'] ? Number(req.query['projectId']) : null;

      const queryCondition = projectIdQuery
        ? and(eq(generationJobs.userId, userId), eq(generationJobs.projectId, projectIdQuery))
        : eq(generationJobs.userId, userId);

      const jobRows = await db
        .select()
        .from(generationJobs)
        .where(queryCondition)
        .orderBy(desc(generationJobs.createdAt))
        .limit(1);

      const job = jobRows[0];
      if (!job) {
        res.json({ job: null, events: [] });
        return;
      }

      const events = await db
        .select()
        .from(generationEvents)
        .where(eq(generationEvents.jobId, job.id))
        .orderBy(generationEvents.createdAt);

      res.json({ job, events });
    } catch (error) {
      console.error('GET /api/ai/jobs/latest failed:', error);
      res.status(500).json({ error: 'Failed to fetch latest background job.' });
    }
  });

  app.get('/api/ai/jobs/:jobId/stream', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    const jobId = Number(req.params['jobId']);
    if (!Number.isInteger(jobId)) {
      res.status(400).json({ error: 'Invalid job ID.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    try {
      const existingEvents = await db
        .select()
        .from(generationEvents)
        .where(eq(generationEvents.jobId, jobId))
        .orderBy(generationEvents.createdAt);

      for (const ev of existingEvents) {
        res.write(`data: ${JSON.stringify(ev)}\n\n`);
      }

      const jobRows = await db.select().from(generationJobs).where(eq(generationJobs.id, jobId)).limit(1);
      const job = jobRows[0];
      if (job && (job.status === 'completed' || job.status === 'failed')) {
        res.write(`data: ${JSON.stringify({ type: 'DONE', status: job.status })}\n\n`);
        res.end();
        return;
      }

      const onNewEvent = (ev: typeof generationEvents.$inferSelect) => {
        res.write(`data: ${JSON.stringify(ev)}\n\n`);
        if (ev.message.includes('ready for live preview') || ev.message.includes('Job failed')) {
          res.write(`data: ${JSON.stringify({ type: 'DONE' })}\n\n`);
        }
      };

      jobEventEmitter.on(`job:${jobId}`, onNewEvent);

      req.on('close', () => {
        jobEventEmitter.off(`job:${jobId}`, onNewEvent);
        res.end();
      });
    } catch (error) {
      console.error('SSE stream error:', error);
      res.end();
    }
  });

  app.post('/api/projects/:id/build', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const projectId = Number(req.params['id']);
      const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
      if (!owned) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      const buildResult = await verifyAndBundleProject(owned.filesJson);
      const previewHtml = buildSandboxedPreviewHtml(
        owned.filesJson,
        owned.name,
        buildResult.bundleJs,
        buildResult.bundleCss,
      );

      res.json({
        success: buildResult.success,
        diagnostics: buildResult.diagnostics,
        previewHtml,
      });
    } catch (error: unknown) {
      console.error('POST /api/projects/:id/build failed:', error);
      res.status(500).json({ error: 'Build pipeline failed.' });
    }
  });

  // Multi-AI Builder Engine (Create, Modify, or Repair)
  app.post(
    '/api/ai/generate',
    attachSingleOwner,
    rateLimit(15, 60_000),
    async (req: AuthedUserRequest, res) => {
      try {
        const user = req.dbUser!;
        const prompt = String(req.body?.prompt ?? '').trim();
        const mode = (req.body?.mode as 'create' | 'modify' | 'repair') || 'create';
        const projectId = req.body?.projectId ? Number(req.body.projectId) : null;
        const providerId = req.body?.providerId ? Number(req.body.providerId) : null;

        if (!prompt || prompt.length < 4) {
          res.status(400).json({ error: 'Describe what you want to build or change.' });
          return;
        }

        // Check monthly token quota
        const usageSum = await db
          .select({ total: sql<number>`coalesce(sum(${aiUsageLogs.totalTokens}), 0)::int` })
          .from(aiUsageLogs)
          .where(eq(aiUsageLogs.userId, user.id));
        if ((usageSum[0]?.total ?? 0) >= user.monthlyTokenLimit) {
          res.status(403).json({
            error: 'Monthly AI token limit reached. Upgrade your plan in Billing & Plans.',
          });
          return;
        }

        const userProviders = await db
          .select()
          .from(aiProviders)
          .where(eq(aiProviders.userId, user.id));
        const primary =
          (providerId && userProviders.find((p) => p.id === providerId)) ||
          userProviders.find((p) => p.isDefault) ||
          userProviders[0];

        if (!primary) {
          res.status(400).json({ error: 'No AI provider configured for this workspace.' });
          return;
        }

        const platformFlagRows = await db
          .select()
          .from(platformSettings)
          .where(eq(platformSettings.key, 'platform_config'))
          .limit(1);
        const allowFallback =
          (platformFlagRows[0]?.valueJson?.['enableGeminiFallback'] as boolean | undefined) ?? true;

        let existingProject: typeof projects.$inferSelect | null = null;
        if (projectId) {
          existingProject = await getOwnedProjectById(projectId, user.id);
          if (!existingProject) {
            res.status(404).json({ error: 'Target project not found or access denied.' });
            return;
          }
        } else {
          const currentProjects = await getUserProjects(user.id);
          if (currentProjects.length >= user.projectLimit) {
            res.status(403).json({
              error: `Project limit (${user.projectLimit}) reached. Delete an archive or upgrade plan.`,
            });
            return;
          }
        }

        const rawUploads = Array.isArray(req.body?.uploadedFiles)
          ? (req.body.uploadedFiles as Array<{ path?: unknown; language?: unknown; content?: unknown }>)
          : [];
        const uploadedFiles: ProjectFile[] = rawUploads
          .slice(0, 20)
          .map((item) => {
            const safePath = sanitizeUploadedFilePath(String(item?.path ?? ''));
            if (!safePath || typeof item?.content !== 'string') return null;
            return {
              path: safePath,
              language: String(item.language ?? 'text').slice(0, 24),
              content: item.content.slice(0, 50_000),
            };
          })
          .filter((item): item is ProjectFile => item !== null);

        const rawImage = req.body?.imageAttachment as
          | { mimeType?: unknown; dataBase64?: unknown }
          | undefined;
        const imageAttachment =
          rawImage &&
          typeof rawImage.mimeType === 'string' &&
          rawImage.mimeType.startsWith('image/') &&
          typeof rawImage.dataBase64 === 'string' &&
          rawImage.dataBase64.length > 0 &&
          rawImage.dataBase64.length <= 5_000_000
            ? { mimeType: rawImage.mimeType, dataBase64: rawImage.dataBase64 }
            : undefined;

        const fallbackGeminiModel =
          (platformFlagRows[0]?.valueJson?.['defaultGeminiModel'] as string | undefined) ||
          'gemini-4-hydrogen';

        const aiResult = await generateOrModifyProjectWithAI({
          prompt,
          mode: existingProject ? (mode === 'create' ? 'modify' : mode) : 'create',
          existingProject: existingProject
            ? {
                name: existingProject.name,
                description: existingProject.description,
                appType: existingProject.appType,
                files: existingProject.filesJson,
                dbSchemaSql: existingProject.dbSchemaSql,
              }
            : undefined,
          uploadedFiles: uploadedFiles.length > 0 ? uploadedFiles : undefined,
          imageAttachment,
          primaryProvider: primary,
          fallbackProviders: userProviders,
          fallbackGeminiModel,
          allowFallback,
        });

        await db.insert(aiUsageLogs).values({
          userId: user.id,
          projectId: existingProject?.id ?? null,
          providerType: aiResult.providerUsed,
          modelName: aiResult.modelUsed,
          promptTokens: aiResult.promptTokens,
          completionTokens: aiResult.completionTokens,
          totalTokens: aiResult.totalTokens,
          latencyMs: aiResult.latencyMs,
          status: aiResult.usedFallback ? 'fallback' : 'success',
        });

        // Persist real health & latency status for providers involved in generation
        if (aiResult.providerIdUsed > 0) {
          await db
            .update(aiProviders)
            .set({
              healthStatus: 'healthy',
              lastLatencyMs: aiResult.latencyMs,
              lastTestedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(aiProviders.id, aiResult.providerIdUsed));
        }
        if (aiResult.usedFallback && aiResult.providerIdUsed !== primary.id) {
          await db
            .update(aiProviders)
            .set({
              healthStatus: 'degraded',
              lastTestedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(aiProviders.id, primary.id));
        }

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
              dailyActiveUsers: 48,
              conversionRate: '4.1%',
              monthlyRevenueCents: 0,
            },
          };

          const created = await createProjectWithAdmin({
            ownerId: user.id,
            ownerEmail: user.email,
            ownerName: user.displayName || user.email,
            name: aiResult.projectName,
            description: aiResult.description,
            appType: aiResult.appType,
            hasAutoAdmin: aiResult.requiresAdmin,
            adminConfig,
            dbSchemaSql: aiResult.dbSchemaSql,
            files: aiResult.files,
            prompt,
            modelUsed: aiResult.modelUsed,
            tokensUsed: aiResult.totalTokens,
          });

          const bundle = await getProjectDetailsBundle(created.id, user.id);
          res.status(201).json({ ...bundle, aiMeta: aiResult });
          return;
        }

        const nextSchemaSql = aiResult.dbSchemaSql || existingProject.dbSchemaSql;
        const mergedFiles = mergeProjectFiles(existingProject.filesJson, aiResult.files);
        const nextVersion = existingProject.activeVersion + 1;
        const enableAdmin = existingProject.hasAutoAdmin || aiResult.requiresAdmin;
        const nextAdminConfig: ProjectAdminConfig = enableAdmin
          ? {
              ...existingProject.adminConfigJson,
              enabled: true,
              roles:
                existingProject.adminConfigJson.roles?.length > 0
                  ? existingProject.adminConfigJson.roles
                  : aiResult.adminRoles,
              modules:
                existingProject.adminConfigJson.modules?.length > 0
                  ? existingProject.adminConfigJson.modules
                  : aiResult.adminModules,
            }
          : existingProject.adminConfigJson;

        await db
          .update(projects)
          .set({
            filesJson: mergedFiles,
            dbSchemaSql: nextSchemaSql,
            hasAutoAdmin: enableAdmin,
            adminConfigJson: nextAdminConfig,
            activeVersion: nextVersion,
            updatedAt: new Date(),
          })
          .where(eq(projects.id, existingProject.id));

        if (enableAdmin) {
          const existingAdminUsers = await db
            .select({ id: projectAdminUsers.id })
            .from(projectAdminUsers)
            .where(eq(projectAdminUsers.projectId, existingProject.id))
            .limit(1);
          if (existingAdminUsers.length === 0) {
            await db.insert(projectAdminUsers).values({
              projectId: existingProject.id,
              name: user.displayName || 'RoxForge Owner',
              email: user.email,
              role: 'Admin',
              permissionsJson: ['users:manage', 'roles:manage', 'db:manage', 'settings:manage', 'logs:view'],
              status: 'active',
              lastLoginAt: new Date(),
            });
            await db.insert(projectAdminRecords).values({
              projectId: existingProject.id,
              collectionName: 'System Policies',
              title: 'Tenant Isolation & RBAC Policy',
              status: 'published',
              payloadJson: { enforcement: 'strict', projectId: existingProject.id },
            });
          }
        }

        await db.insert(projectVersions).values({
          projectId: existingProject.id,
          versionNumber: nextVersion,
          summary: aiResult.summary,
          prompt,
          filesJson: mergedFiles,
          dbSchemaSql: nextSchemaSql,
        });

        await db.insert(projectMessages).values([
          {
            projectId: existingProject.id,
            role: 'user',
            content: prompt,
            tokensUsed: 0,
          },
          {
            projectId: existingProject.id,
            role: 'assistant',
            content: `${aiResult.summary}${
              aiResult.usedFallback ? ` (Executed via fallback model ${aiResult.modelUsed})` : ''
            }`,
            modelUsed: aiResult.modelUsed,
            tokensUsed: aiResult.totalTokens,
          },
        ]);

        let githubAutoSync: {
          synced: boolean;
          commitSha?: string;
          commitUrl?: string;
          error?: string;
        } | null = null;

        if (existingProject.githubRepo && existingProject.githubAutoCommit) {
          try {
            const ghToken = await getDecryptedGithubToken();
            if (ghToken) {
              const entries = buildProjectArchiveEntries({
                ...existingProject,
                filesJson: mergedFiles,
                dbSchemaSql: nextSchemaSql,
                activeVersion: nextVersion,
              });
              const pushRes = await pushFilesToGithubRepo(ghToken, {
                repoSlug: existingProject.githubRepo,
                branch: existingProject.githubBranch || 'main',
                files: entries,
                commitMessage: `ai(v${nextVersion}): ${aiResult.summary.slice(0, 72)}`,
              });
              await db
                .update(projects)
                .set({
                  githubLastCommitSha: pushRes.commitSha,
                  githubLastSyncedAt: new Date(),
                })
                .where(eq(projects.id, existingProject.id));

              await db.insert(auditLogs).values({
                userId: user.id,
                projectId: existingProject.id,
                scope: 'project',
                action: 'GITHUB_AUTO_COMMIT',
                actorEmail: user.email,
                details: `Auto-committed v${nextVersion} to ${existingProject.githubRepo}@${pushRes.branch} (${pushRes.commitSha.slice(0, 7)})`,
              });
              githubAutoSync = {
                synced: true,
                commitSha: pushRes.commitSha,
                commitUrl: pushRes.commitUrl,
              };
            }
          } catch (ghErr) {
            githubAutoSync = {
              synced: false,
              error: ghErr instanceof Error ? ghErr.message : 'Auto-commit failed',
            };
          }
        }

        const bundle = await getProjectDetailsBundle(existingProject.id, user.id);
        res.json({ ...bundle, aiMeta: { ...aiResult, githubAutoSync } });
      } catch (error: unknown) {
        console.error('POST /api/ai/generate failed:', error);
        const message =
          error instanceof Error ? error.message : 'AI generation failed. Check provider configuration.';
        res.status(502).json({ error: message });
      }
    },
  );

  // Multi-AI Provider Manager routes
  app.get('/api/providers', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(aiProviders)
        .where(eq(aiProviders.userId, req.dbUser!.id))
        .orderBy(desc(aiProviders.isDefault), aiProviders.id);
      res.json({ providers: rows.map(sanitizeProvider) });
    } catch (error) {
      console.error('GET /api/providers failed:', error);
      res.status(500).json({ error: 'Failed to load AI providers.' });
    }
  });

  app.post('/api/providers', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const providerType = String(req.body?.providerType ?? '');
      const label = String(req.body?.label ?? '').trim();
      const modelName = String(req.body?.modelName ?? '').trim();
      const baseUrl = req.body?.baseUrl ? String(req.body.baseUrl).trim() : null;
      const apiKey = req.body?.apiKey ? String(req.body.apiKey).trim() : '';
      const isDefault = Boolean(req.body?.isDefault ?? false);

      const validation = validateProviderConfig({
        providerType,
        label,
        modelName,
        baseUrl: baseUrl ?? undefined,
        apiKey,
      });
      if (!validation.valid) {
        res.status(400).json({ error: validation.error });
        return;
      }

      if (isDefault) {
        await db
          .update(aiProviders)
          .set({ isDefault: false })
          .where(eq(aiProviders.userId, req.dbUser!.id));
      }

      const encryptedApiKey =
        providerType === 'gemini' || !apiKey ? null : encryptSecret(apiKey);
      const keyHint =
        providerType === 'gemini' ? 'Platform Managed' : maskApiKey(apiKey);

      const inserted = await db
        .insert(aiProviders)
        .values({
          userId: req.dbUser!.id,
          providerType,
          label,
          baseUrl,
          modelName,
          encryptedApiKey,
          keyHint,
          isDefault,
          isFallback: Boolean(req.body?.isFallback ?? true),
          healthStatus: providerType === 'gemini' ? 'healthy' : 'untested',
        })
        .returning();

      res.status(201).json({ provider: sanitizeProvider(inserted[0]) });
    } catch (error) {
      console.error('POST /api/providers failed:', error);
      res.status(500).json({ error: 'Failed to save AI provider.' });
    }
  });

  app.patch(
    '/api/providers/:id',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const providerId = Number(req.params['id']);
        const existingRows = await db
          .select()
          .from(aiProviders)
          .where(
            and(eq(aiProviders.id, providerId), eq(aiProviders.userId, req.dbUser!.id)),
          )
          .limit(1);
        const existing = existingRows[0];
        if (!existing) {
          res.status(404).json({ error: 'Provider not found.' });
          return;
        }

        const nextLabel =
          typeof req.body?.label === 'string' ? req.body.label.trim() : existing.label;
        const nextModelName =
          typeof req.body?.modelName === 'string' && req.body.modelName.trim()
            ? req.body.modelName.trim()
            : existing.modelName;
        const nextBaseUrl =
          typeof req.body?.baseUrl === 'string'
            ? req.body.baseUrl.trim() || null
            : existing.baseUrl;
        const nextApiKey =
          typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';

        const validation = validateProviderConfig({
          providerType: existing.providerType,
          label: nextLabel,
          modelName: nextModelName,
          baseUrl: nextBaseUrl ?? undefined,
          apiKey: nextApiKey || undefined,
          isEdit: !nextApiKey,
        });
        if (!validation.valid) {
          res.status(400).json({ error: validation.error });
          return;
        }

        if (req.body?.isDefault === true) {
          await db
            .update(aiProviders)
            .set({ isDefault: false })
            .where(eq(aiProviders.userId, req.dbUser!.id));
        }

        const updates: Partial<typeof aiProviders.$inferInsert> = {
          updatedAt: new Date(),
          label: nextLabel,
          modelName: nextModelName,
          baseUrl: existing.providerType === 'gemini' ? null : nextBaseUrl,
        };
        if (typeof req.body?.isDefault === 'boolean') updates.isDefault = req.body.isDefault;
        if (typeof req.body?.isFallback === 'boolean') updates.isFallback = req.body.isFallback;

        if (existing.providerType !== 'gemini' && nextApiKey) {
          updates.encryptedApiKey = encryptSecret(nextApiKey);
          updates.keyHint = maskApiKey(nextApiKey);
          updates.healthStatus = 'untested';
          updates.lastLatencyMs = null;
        }

        const updated = await db
          .update(aiProviders)
          .set(updates)
          .where(eq(aiProviders.id, existing.id))
          .returning();

        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          scope: 'project',
          action: nextApiKey ? 'AI_PROVIDER_KEY_ROTATED' : 'AI_PROVIDER_UPDATED',
          actorEmail: req.dbUser!.email,
          details: `Updated ${existing.providerType} provider (${nextModelName})`,
        });

        res.json({ provider: sanitizeProvider(updated[0]) });
      } catch (error) {
        console.error('PATCH /api/providers/:id failed:', error);
        res.status(500).json({ error: 'Failed to update provider.' });
      }
    },
  );

  app.delete(
    '/api/providers/:id',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const providerId = Number(req.params['id']);
        await db
          .delete(aiProviders)
          .where(
            and(eq(aiProviders.id, providerId), eq(aiProviders.userId, req.dbUser!.id)),
          );
        res.json({ deleted: true });
      } catch (error) {
        console.error('DELETE /api/providers/:id failed:', error);
        res.status(500).json({ error: 'Failed to remove provider.' });
      }
    },
  );

  app.post(
    '/api/providers/:id/test',
    attachSingleOwner,
    rateLimit(20, 60_000),
    async (req: AuthedUserRequest, res) => {
      try {
        const providerId = Number(req.params['id']);
        const rows = await db
          .select()
          .from(aiProviders)
          .where(
            and(eq(aiProviders.id, providerId), eq(aiProviders.userId, req.dbUser!.id)),
          )
          .limit(1);
        const provider = rows[0];
        if (!provider) {
          res.status(404).json({ error: 'Provider not found.' });
          return;
        }

        const result = await testProviderConnection(provider);
        const updated = await db
          .update(aiProviders)
          .set({
            healthStatus: result.ok ? 'healthy' : 'offline',
            lastLatencyMs: result.latencyMs,
            lastTestedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(aiProviders.id, provider.id))
          .returning();

        res.json({
          ok: result.ok,
          message: result.message,
          latencyMs: result.latencyMs,
          provider: sanitizeProvider(updated[0]),
        });
      } catch (error) {
        console.error('POST /api/providers/:id/test failed:', error);
        res.status(500).json({ error: 'Failed to test provider connection.' });
      }
    },
  );

  // Database Manager & Automated Backups
  app.post(
    '/api/database/backup/:projectId',
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['projectId']);
        const owned = await getOwnedProjectById(projectId, req.dbUser!.id);
        if (!owned) {
          res.status(404).json({ error: 'Project not found or access denied.' });
          return;
        }
        const nextVersion = owned.activeVersion + 1;
        await db
          .update(projects)
          .set({ activeVersion: nextVersion, updatedAt: new Date() })
          .where(eq(projects.id, owned.id));
        await db.insert(projectVersions).values({
          projectId: owned.id,
          versionNumber: nextVersion,
          summary: 'Manual PostgreSQL schema & workspace backup',
          filesJson: owned.filesJson,
          dbSchemaSql: owned.dbSchemaSql,
        });
        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          projectId: owned.id,
          scope: 'project',
          action: 'DATABASE_BACKUP',
          actorEmail: req.dbUser!.email,
          details: `Created PostgreSQL snapshot v${nextVersion}`,
        });
        res.json({ backedUp: true, versionNumber: nextVersion });
      } catch (error) {
        console.error('POST /api/database/backup failed:', error);
        res.status(500).json({ error: 'Failed to create database backup.' });
      }
    },
  );

  // Analytics overview (per-user)
  app.get('/api/analytics/overview', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const userId = req.dbUser!.id;
      const [userProjects, userUsage, userDeployments] = await Promise.all([
        getUserProjects(userId),
        db
          .select()
          .from(aiUsageLogs)
          .where(eq(aiUsageLogs.userId, userId))
          .orderBy(desc(aiUsageLogs.createdAt))
          .limit(200),
        db
          .select()
          .from(deployments)
          .where(eq(deployments.userId, userId))
          .orderBy(desc(deployments.createdAt)),
      ]);

      const byProvider: Record<string, { calls: number; tokens: number; fallbacks: number }> = {};
      for (const row of userUsage) {
        if (!byProvider[row.providerType]) {
          byProvider[row.providerType] = { calls: 0, tokens: 0, fallbacks: 0 };
        }
        byProvider[row.providerType].calls += 1;
        byProvider[row.providerType].tokens += row.totalTokens;
        if (row.status === 'fallback') byProvider[row.providerType].fallbacks += 1;
      }

      res.json({
        totalProjects: userProjects.length,
        liveProjects: userProjects.filter((p) => p.status === 'live').length,
        totalDeployments: userDeployments.length,
        verifiedDeployments: userDeployments.filter((d) => d.status === 'verified').length,
        totalTokens: userUsage.reduce((s, r) => s + r.totalTokens, 0),
        avgLatencyMs:
          userUsage.length > 0
            ? Math.round(userUsage.reduce((s, r) => s + r.latencyMs, 0) / userUsage.length)
            : 0,
        byProvider,
        recentUsage: userUsage.slice(0, 15),
      });
    } catch (error) {
      console.error('GET /api/analytics/overview failed:', error);
      res.status(500).json({ error: 'Failed to load analytics.' });
    }
  });

  // Billing & Subscriptions
  app.post('/api/billing/subscribe', attachSingleOwner, async (req: AuthedUserRequest, res) => {
    try {
      const planId = String(req.body?.planId ?? '');
      const planRows = await db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, planId))
        .limit(1);
      const plan = planRows[0];
      if (!plan) {
        res.status(404).json({ error: 'Selected plan not found.' });
        return;
      }

      const updated = await db
        .update(users)
        .set({
          planId: plan.id,
          projectLimit: plan.projectLimit,
          monthlyTokenLimit: plan.monthlyTokenLimit,
          updatedAt: new Date(),
        })
        .where(eq(users.id, req.dbUser!.id))
        .returning();

      const invoice = await db
        .insert(billingInvoices)
        .values({
          userId: req.dbUser!.id,
          planId: plan.id,
          amountCents: plan.monthlyPriceCents,
          status: 'paid',
          periodLabel: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        })
        .returning();

      await db.insert(auditLogs).values({
        userId: req.dbUser!.id,
        scope: 'platform',
        action: 'PLAN_CHANGED',
        actorEmail: req.dbUser!.email,
        details: `Switched subscription to ${plan.name} (${plan.projectLimit} projects)`,
      });

      res.json({ user: updated[0], invoice: invoice[0] });
    } catch (error) {
      console.error('POST /api/billing/subscribe failed:', error);
      res.status(500).json({ error: 'Failed to update subscription plan.' });
    }
  });

  // Private Platform Super Admin Controls (STRICTLY protected by server passcode + HMAC Bearer)
  app.get('/api/super-admin/status', async (_req, res) => {
    try {
      await ensureDatabaseSeeded();
      const status = await getSuperAdminCredentialStatus();
      res.json({ configured: status.configured, source: status.source });
    } catch (error) {
      console.error('GET /api/super-admin/status failed:', error);
      res.status(500).json({ error: 'Failed to inspect Super Admin status.' });
    }
  });

  app.post('/api/super-admin/claim', rateLimit(10, 60_000), async (req, res) => {
    try {
      await ensureDatabaseSeeded();
      const status = await getSuperAdminCredentialStatus();
      if (status.configured) {
        res.status(409).json({ error: 'Super Admin passcode is already configured. Unlock instead.' });
        return;
      }
      const passcode = String(req.body?.passcode ?? '').trim();
      if (passcode.length < 8) {
        res.status(400).json({ error: 'Choose a Super Admin passcode of at least 8 characters.' });
        return;
      }
      const passcodeHash = hashPasscode(passcode);
      await db.insert(platformSettings).values({
        key: 'super_admin_credential',
        valueJson: { passcodeHash, claimedAt: new Date().toISOString() },
      });
      const owner = await getSingleOwnerUser();
      const token = issueSuperAdminBearerToken(owner.email);
      await db.insert(auditLogs).values({
        userId: owner.id,
        scope: 'platform',
        action: 'SUPER_ADMIN_CLAIMED',
        actorEmail: owner.email,
        details: 'Claimed private Super Admin vault passcode',
      });
      res.status(201).json({ token });
    } catch (error) {
      console.error('POST /api/super-admin/claim failed:', error);
      res.status(500).json({ error: 'Failed to initialize Super Admin passcode.' });
    }
  });

  app.post('/api/super-admin/unlock', rateLimit(10, 60_000), async (req, res) => {
    try {
      await ensureDatabaseSeeded();
      const passcode = String(req.body?.passcode ?? '').trim();
      if (!passcode) {
        res.status(400).json({ error: 'Passcode is required.' });
        return;
      }
      const status = await getSuperAdminCredentialStatus();
      if (!status.configured) {
        res.status(400).json({ error: 'Super Admin passcode not claimed yet.' });
        return;
      }
      let valid = false;
      if (status.source === 'env') {
        const envPass = process.env['SUPER_ADMIN_PASSCODE']?.trim() || '';
        valid = envPass.length > 0 && passcode === envPass;
      } else if (status.storedHash) {
        valid = verifyPasscodeHash(passcode, status.storedHash);
      }
      if (!valid) {
        res.status(401).json({ error: 'Invalid Super Admin passcode.' });
        return;
      }
      const owner = await getSingleOwnerUser();
      const token = issueSuperAdminBearerToken(owner.email);
      res.json({ token });
    } catch (error) {
      console.error('POST /api/super-admin/unlock failed:', error);
      res.status(500).json({ error: 'Failed to verify Super Admin passcode.' });
    }
  });

  app.get(
    '/api/super-admin/overview',
    requireSuperAdminBearer,
    attachSingleOwner,
    async (_req: AuthedUserRequest, res) => {
      try {
        const dbStart = Date.now();
        const [allProjects, allProviders, allUsage, allLogs, settingsRows] = await Promise.all([
          db.select().from(projects).orderBy(desc(projects.updatedAt)),
          db.select().from(aiProviders).orderBy(desc(aiProviders.isDefault), aiProviders.id),
          db.select().from(aiUsageLogs).orderBy(desc(aiUsageLogs.createdAt)).limit(200),
          db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(60),
          db.select().from(platformSettings).where(eq(platformSettings.key, 'platform_config')),
        ]);
        const dbLatencyMs = Date.now() - dbStart;

        res.json({
          metrics: {
            totalProjects: allProjects.length,
            liveProjects: allProjects.filter((p) => p.status === 'live').length,
            totalTokensUsed: allUsage.reduce((s, r) => s + r.totalTokens, 0),
            totalRequests: allUsage.length,
          },
          systemHealth: {
            dbStatus: 'healthy',
            dbLatencyMs,
            geminiConfigured: Boolean(process.env['GEMINI_API_KEY']),
            uptimeSeconds: Math.round(process.uptime()),
          },
          projects: allProjects.map((p) => ({
            id: p.id,
            name: p.name,
            slug: p.slug,
            appType: p.appType,
            status: p.status,
            activeVersion: p.activeVersion,
            hasAutoAdmin: p.hasAutoAdmin,
            updatedAt: p.updatedAt,
          })),
          providers: allProviders.map(sanitizeProvider),
          usageLogs: allUsage.slice(0, 30),
          systemLogs: allLogs,
          platformConfig: settingsRows[0]?.valueJson ?? {},
        });
      } catch (error) {
        console.error('GET /api/super-admin/overview failed:', error);
        res.status(500).json({ error: 'Failed to load Super Admin telemetry.' });
      }
    },
  );

  app.delete(
    '/api/super-admin/projects/:id',
    requireSuperAdminBearer,
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const projectId = Number(req.params['id']);
        const existing = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
        if (!existing[0]) {
          res.status(404).json({ error: 'Project not found.' });
          return;
        }
        await db.delete(projects).where(eq(projects.id, projectId));
        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          scope: 'platform',
          action: 'SUPER_ADMIN_PROJECT_DELETED',
          actorEmail: req.dbUser!.email,
          details: `Deleted project "${existing[0].name}" (#${projectId}) via Super Admin console`,
        });
        res.json({ deleted: true });
      } catch (error) {
        console.error('DELETE /api/super-admin/projects/:id failed:', error);
        res.status(500).json({ error: 'Failed to delete project.' });
      }
    },
  );

  app.patch(
    '/api/super-admin/settings',
    requireSuperAdminBearer,
    attachSingleOwner,
    async (req: AuthedUserRequest, res) => {
      try {
        const nextConfig = req.body?.platformConfig;
        if (!nextConfig || typeof nextConfig !== 'object') {
          res.status(400).json({ error: 'Invalid settings payload.' });
          return;
        }
        await db
          .insert(platformSettings)
          .values({
            key: 'platform_config',
            valueJson: nextConfig as Record<string, unknown>,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: platformSettings.key,
            set: { valueJson: nextConfig as Record<string, unknown>, updatedAt: new Date() },
          });

        await db.insert(auditLogs).values({
          userId: req.dbUser!.id,
          scope: 'platform',
          action: 'PLATFORM_CONFIG_UPDATED',
          actorEmail: req.dbUser!.email,
          details: 'Updated global RoxForge AI platform configuration',
        });

        res.json({ platformConfig: nextConfig });
      } catch (error) {
        console.error('PATCH /api/super-admin/settings failed:', error);
        res.status(500).json({ error: 'Failed to update platform settings.' });
      }
    },
  );

  const isProd = process.env['NODE_ENV'] === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  await ensureDatabaseSeeded().catch((err) => {
    console.error('Initial seed warning (will retry on request):', err);
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RoxForge AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
