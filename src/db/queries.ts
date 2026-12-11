import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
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
  subscriptionPlans,
  templates,
  users,
  type ProjectAdminConfig,
  type ProjectFile,
} from './schema.ts';
import { slugifyProjectName } from '../utils/forgeLogic.ts';

export function sanitizeProjectRecord<T extends { envVarsJson?: Array<{ key: string; maskedValue: string; encryptedValue?: string; scope: 'production' | 'preview' | 'all' }> }>(
  project: T,
): T {
  if (!Array.isArray(project.envVarsJson)) return project;
  return {
    ...project,
    envVarsJson: project.envVarsJson.map(({ key, maskedValue, scope }) => ({
      key,
      maskedValue,
      scope,
    })),
  };
}

function getSuperAdminEmail(): string {
  return (process.env['SUPER_ADMIN_EMAIL'] || 'vivneetkakodiya9131@gmail.com').toLowerCase();
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  avatarUrl?: string | null;
}) {
  const normalizedEmail = params.email.toLowerCase();
  const isOwner = normalizedEmail === getSuperAdminEmail();

  try {
    const existing = await db.select().from(users).where(eq(users.uid, params.uid)).limit(1);
    const assignedRole =
      existing[0]?.role === 'super_admin' || isOwner ? 'super_admin' : 'user';

    const result = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: params.displayName ?? params.email.split('@')[0],
        avatarUrl: params.avatarUrl ?? null,
        role: assignedRole,
        planId: isOwner ? 'enterprise' : 'pro',
        projectLimit: isOwner ? 250 : 25,
        monthlyTokenLimit: isOwner ? 15000000 : 2000000,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          displayName: params.displayName ?? undefined,
          avatarUrl: params.avatarUrl ?? undefined,
          role: assignedRole,
          updatedAt: new Date(),
        },
      })
      .returning();

    const user = result[0];

    // Ensure default platform-managed Google Gemini provider exists for the user
    const existingProviders = await db
      .select()
      .from(aiProviders)
      .where(eq(aiProviders.userId, user.id))
      .limit(1);

    if (existingProviders.length === 0) {
      await db.insert(aiProviders).values({
        userId: user.id,
        providerType: 'gemini',
        label: 'Google Gemini (Platform Managed)',
        modelName: 'gemini-4-hydrogen',
        keyHint: 'Platform Managed',
        isDefault: true,
        isFallback: true,
        healthStatus: process.env['GEMINI_API_KEY'] ? 'healthy' : 'untested',
        lastLatencyMs: 240,
      });
    }

    return user;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function getSingleOwnerUser() {
  const email = getSuperAdminEmail();
  const owner = await getOrCreateUser({
    uid: 'roxforge-single-owner',
    email,
    displayName: 'RoxForge Owner',
  });

  const existingProjects = await getUserProjects(owner.id);
  if (existingProjects.length === 0) {
    await createProjectWithAdmin({
      ownerId: owner.id,
      ownerEmail: owner.email,
      ownerName: owner.displayName || 'RoxForge Owner',
      name: 'PulseMetrics SaaS',
      description: 'Clean SaaS analytics platform with PostgreSQL persistence and isolated Auto-Admin.',
      appType: 'saas',
      hasAutoAdmin: true,
      adminConfig: {
        enabled: true,
        adminRoute: '/admin',
        roles: ['Admin', 'Editor', 'Analyst', 'Viewer'],
        modules: ['Admin Login', 'Dashboard Analytics', 'User Management', 'Database Controls', 'Application Settings'],
        securityPolicy: {
          require2fa: true,
          sessionTimeoutMinutes: 60,
          auditTrailEnabled: true,
          ipAllowlistOnly: false,
        },
        analyticsSummary: {
          dailyActiveUsers: 312,
          conversionRate: '4.9%',
          monthlyRevenueCents: 248000,
        },
      },
      dbSchemaSql: `CREATE TABLE organizations (\n  id SERIAL PRIMARY KEY,\n  name TEXT NOT NULL,\n  plan_tier TEXT NOT NULL DEFAULT 'pro',\n  mrr_cents INTEGER NOT NULL DEFAULT 4900,\n  created_at TIMESTAMP DEFAULT NOW()\n);\n\nCREATE TABLE workspace_events (\n  id SERIAL PRIMARY KEY,\n  org_id INTEGER REFERENCES organizations(id),\n  event_name TEXT NOT NULL,\n  recorded_at TIMESTAMP DEFAULT NOW()\n);`,
      files: [
        {
          path: 'index.html',
          language: 'html',
          content: `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>PulseMetrics SaaS</title>\n</head>\n<body>\n  <div class="app-shell">\n    <header class="topbar">\n      <div class="brand">PulseMetrics</div>\n      <nav class="nav">\n        <a href="#overview">Overview</a>\n        <a href="#metrics">Metrics</a>\n        <button id="sync-btn" class="btn-primary" type="button">Sync Telemetry</button>\n      </nav>\n    </header>\n    <main class="hero">\n      <p class="eyebrow">Revenue &amp; Product Intelligence</p>\n      <h1>Real-time SaaS telemetry built on clean architecture.</h1>\n      <p class="lead">Monitor customer growth, API throughput, and isolated tenant administration from one minimal interface.</p>\n      <div id="live-status" class="status-pill">Telemetry engine ready · 0 pending jobs</div>\n    </main>\n    <section id="metrics" class="cards">\n      <article class="card"><span>Monthly Revenue</span><strong>$24,800</strong></article>\n      <article class="card"><span>Active Organizations</span><strong>312</strong></article>\n      <article class="card"><span>API Success Rate</span><strong>99.98%</strong></article>\n    </section>\n  </div>\n</body>\n</html>`,
        },
        {
          path: 'src/styles.css',
          language: 'css',
          content: `* { box-sizing: border-box; }\nbody { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #ffffff; color: #0f172a; }\n.app-shell { max-width: 960px; margin: 0 auto; padding: 28px; }\n.topbar { display: flex; align-items: center; justify-content: space-between; padding-bottom: 18px; border-bottom: 1px solid #e2e8f0; }\n.brand { font-weight: 700; font-size: 17px; color: #0f172a; letter-spacing: -0.02em; }\n.nav { display: flex; align-items: center; gap: 20px; font-size: 13px; }\n.nav a { color: #475569; text-decoration: none; font-weight: 500; }\n.btn-primary { background: linear-gradient(90deg, #7c3aed, #2563eb); color: #ffffff; border: none; padding: 8px 14px; border-radius: 8px; font-weight: 600; font-size: 12px; cursor: pointer; }\n.hero { padding: 36px 0 28px; }\n.eyebrow { margin: 0 0 8px; font-size: 12px; font-weight: 600; color: #7c3aed; }\n.hero h1 { margin: 0 0 12px; font-size: 30px; line-height: 1.2; letter-spacing: -0.025em; max-width: 620px; }\n.lead { margin: 0; color: #475569; font-size: 15px; line-height: 1.6; max-width: 560px; }\n.status-pill { margin-top: 16px; display: inline-block; padding: 6px 12px; border-radius: 8px; background: #f8fafc; border: 1px solid #e2e8f0; color: #2563eb; font-size: 12px; font-weight: 500; }\n.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; }\n.card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; display: flex; flex-direction: column; gap: 6px; }\n.card span { font-size: 12px; color: #64748b; }\n.card strong { font-size: 24px; color: #0f172a; }`,
        },
        {
          path: 'src/app.js',
          language: 'javascript',
          content: `document.getElementById('sync-btn')?.addEventListener('click', () => {\n  const el = document.getElementById('live-status');\n  if (el) el.textContent = 'Telemetry synced cleanly at ' + new Date().toLocaleTimeString();\n});`,
        },
        {
          path: 'server/routes.ts',
          language: 'typescript',
          content: `import express from 'express';\nconst router = express.Router();\n\nrouter.get('/api/metrics/summary', (_req, res) => {\n  res.json({ mrrCents: 2480000, activeOrgs: 312, uptime: '99.98%' });\n});\n\nexport default router;`,
        },
      ],
      prompt: 'Create a minimal PulseMetrics SaaS analytics starter with Auto-Admin',
    });
  }

  return owner;
}

export async function getPublicBootstrapData() {
  try {
    const [allTemplates, allPlans, projectCountRow, userCountRow, deployCountRow] =
      await Promise.all([
        db.select().from(templates).orderBy(desc(templates.popularity)),
        db.select().from(subscriptionPlans),
        db.select({ value: sql<number>`count(*)::int` }).from(projects),
        db.select({ value: sql<number>`count(*)::int` }).from(users),
        db.select({ value: sql<number>`count(*)::int` }).from(deployments),
      ]);

    return {
      templates: allTemplates,
      plans: allPlans,
      stats: {
        totalProjects: projectCountRow[0]?.value ?? 0,
        totalUsers: userCountRow[0]?.value ?? 0,
        totalDeployments: deployCountRow[0]?.value ?? 0,
      },
    };
  } catch (error) {
    console.error('Failed to load public bootstrap data:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserProjects(ownerId: number) {
  try {
    const rows = await db
      .select()
      .from(projects)
      .where(eq(projects.ownerId, ownerId))
      .orderBy(desc(projects.updatedAt));
    return rows.map(sanitizeProjectRecord);
  } catch (error) {
    console.error('Failed to list user projects:', error);
    throw new Error('Failed to load projects.', { cause: error });
  }
}

export async function getOwnedProjectById(projectId: number, ownerId: number) {
  try {
    const rows = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.ownerId, ownerId)))
      .limit(1);
    return rows[0] ? sanitizeProjectRecord(rows[0]) : null;
  } catch (error) {
    console.error('Failed to get project:', error);
    throw new Error('Failed to load project.', { cause: error });
  }
}

export async function createProjectWithAdmin(params: {
  ownerId: number;
  ownerEmail: string;
  ownerName: string;
  name: string;
  description: string;
  appType: string;
  hasAutoAdmin: boolean;
  adminConfig: ProjectAdminConfig;
  dbSchemaSql: string;
  files: ProjectFile[];
  prompt?: string;
  modelUsed?: string;
  tokensUsed?: number;
}) {
  try {
    const slug = `${slugifyProjectName(params.name)}-${Math.random().toString(36).slice(2, 6)}`;
    const inserted = await db
      .insert(projects)
      .values({
        ownerId: params.ownerId,
        name: params.name,
        slug,
        description: params.description,
        appType: params.appType,
        status: 'draft',
        hasAutoAdmin: params.hasAutoAdmin,
        adminConfigJson: params.adminConfig,
        dbSchemaSql: params.dbSchemaSql,
        filesJson: params.files,
        activeVersion: 1,
      })
      .returning();

    const project = inserted[0];

    await db.insert(projectVersions).values({
      projectId: project.id,
      versionNumber: 1,
      summary: 'Initial project architecture generated',
      prompt: params.prompt ?? params.description,
      filesJson: params.files,
      dbSchemaSql: params.dbSchemaSql,
    });

    if (params.prompt) {
      await db.insert(projectMessages).values([
        {
          projectId: project.id,
          role: 'user',
          content: params.prompt,
          tokensUsed: 0,
        },
        {
          projectId: project.id,
          role: 'assistant',
          content: `Generated ${params.name} with ${params.files.length} files${
            params.hasAutoAdmin ? ' and an isolated Project Admin Dashboard' : ''
          }.`,
          modelUsed: params.modelUsed ?? 'gemini-4-hydrogen',
          tokensUsed: params.tokensUsed ?? 0,
        },
      ]);
    }

    if (params.hasAutoAdmin) {
      await db.insert(projectAdminUsers).values({
        projectId: project.id,
        name: params.ownerName,
        email: params.ownerEmail,
        role: 'Admin',
        permissionsJson: ['users:manage', 'roles:manage', 'db:manage', 'settings:manage', 'logs:view'],
        status: 'active',
        lastLoginAt: new Date(),
      });

      await db.insert(projectAdminRecords).values([
        {
          projectId: project.id,
          collectionName: 'Pages & Content',
          title: 'Primary Landing Hero',
          status: 'published',
          payloadJson: { route: '/', visibility: 'public', updatedBy: params.ownerEmail },
        },
        {
          projectId: project.id,
          collectionName: 'System Policies',
          title: 'Tenant Isolation & RBAC Policy',
          status: 'published',
          payloadJson: { enforcement: 'strict', projectId: project.id },
        },
      ]);
    }

    await db.insert(auditLogs).values({
      userId: params.ownerId,
      projectId: project.id,
      scope: 'project',
      action: 'PROJECT_CREATED',
      actorEmail: params.ownerEmail,
      details: `Created project "${params.name}" (${params.appType}) with auto-admin=${params.hasAutoAdmin}`,
    });

    return project;
  } catch (error) {
    console.error('Failed to create project:', error);
    throw new Error('Failed to create project in database.', { cause: error });
  }
}

export async function getProjectDetailsBundle(projectId: number, ownerId: number) {
  const project = await getOwnedProjectById(projectId, ownerId);
  if (!project) return null;

  const [versions, messages, adminUsers, adminRecords, projectDeployments, projectLogs] =
    await Promise.all([
      db
        .select()
        .from(projectVersions)
        .where(eq(projectVersions.projectId, project.id))
        .orderBy(desc(projectVersions.versionNumber)),
      db
        .select()
        .from(projectMessages)
        .where(eq(projectMessages.projectId, project.id))
        .orderBy(projectMessages.createdAt),
      db
        .select()
        .from(projectAdminUsers)
        .where(eq(projectAdminUsers.projectId, project.id))
        .orderBy(projectAdminUsers.createdAt),
      db
        .select()
        .from(projectAdminRecords)
        .where(eq(projectAdminRecords.projectId, project.id))
        .orderBy(desc(projectAdminRecords.updatedAt)),
      db
        .select()
        .from(deployments)
        .where(eq(deployments.projectId, project.id))
        .orderBy(desc(deployments.createdAt)),
      db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.projectId, project.id), eq(auditLogs.scope, 'project')))
        .orderBy(desc(auditLogs.createdAt))
        .limit(50),
    ]);

  return {
    project,
    versions,
    messages,
    adminUsers,
    adminRecords,
    deployments: projectDeployments,
    auditLogs: projectLogs,
  };
}
