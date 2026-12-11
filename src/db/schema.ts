import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface ProjectFile {
  path: string;
  language: string;
  content: string;
}

export interface ProjectAdminConfig {
  enabled: boolean;
  adminRoute: string;
  roles: string[];
  modules: string[];
  securityPolicy: {
    require2fa: boolean;
    sessionTimeoutMinutes: number;
    auditTrailEnabled: boolean;
    ipAllowlistOnly: boolean;
  };
  analyticsSummary: {
    dailyActiveUsers: number;
    conversionRate: string;
    monthlyRevenueCents: number;
  };
}

export interface EnvVarEntry {
  key: string;
  maskedValue: string;
  encryptedValue?: string;
  scope: 'production' | 'preview' | 'all';
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  avatarUrl: text('avatar_url'),
  role: text('role').notNull().default('user'), // 'super_admin' | 'user'
  status: text('status').notNull().default('active'), // 'active' | 'suspended'
  planId: text('plan_id').notNull().default('pro'), // 'starter' | 'pro' | 'enterprise'
  projectLimit: integer('project_limit').notNull().default(25),
  monthlyTokenLimit: integer('monthly_token_limit').notNull().default(2000000),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description').notNull(),
  appType: text('app_type').notNull().default('saas'), // 'saas' | 'ecommerce' | 'website' | 'dashboard' | 'ai-app' | 'portfolio'
  status: text('status').notNull().default('draft'), // 'draft' | 'building' | 'live' | 'error'
  hasAutoAdmin: boolean('has_auto_admin').notNull().default(true),
  adminConfigJson: jsonb('admin_config_json').$type<ProjectAdminConfig>().notNull(),
  dbSchemaSql: text('db_schema_sql').notNull().default(''),
  filesJson: jsonb('files_json').$type<ProjectFile[]>().notNull(),
  githubRepo: text('github_repo'),
  githubBranch: text('github_branch').notNull().default('main'),
  githubAutoCommit: boolean('github_auto_commit').notNull().default(false),
  githubLastCommitSha: text('github_last_commit_sha'),
  githubLastSyncedAt: timestamp('github_last_synced_at'),
  customDomain: text('custom_domain'),
  envVarsJson: jsonb('env_vars_json').$type<EnvVarEntry[]>().notNull().default([]),
  activeVersion: integer('active_version').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const projectVersions = pgTable('project_versions', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  versionNumber: integer('version_number').notNull(),
  summary: text('summary').notNull(),
  prompt: text('prompt'),
  filesJson: jsonb('files_json').$type<ProjectFile[]>().notNull(),
  dbSchemaSql: text('db_schema_sql').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projectMessages = pgTable('project_messages', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull(), // 'user' | 'assistant' | 'system'
  content: text('content').notNull(),
  modelUsed: text('model_used'),
  tokensUsed: integer('tokens_used').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const generationJobs = pgTable('generation_jobs', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  mode: text('mode').notNull().default('create'), // 'create' | 'modify' | 'repair'
  prompt: text('prompt').notNull(),
  providerId: integer('provider_id'),
  status: text('status').notNull().default('queued'), // 'queued' | 'running' | 'completed' | 'failed'
  currentStage: text('current_stage').notNull().default('planning'), // 'planning' | 'generating' | 'files' | 'dependencies' | 'building' | 'repairing' | 'completed'
  providerUsed: text('provider_used'),
  modelUsed: text('model_used'),
  summary: text('summary'),
  errorMessage: text('error_message'),
  checkpointVersion: integer('checkpoint_version').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const generationEvents = pgTable('generation_events', {
  id: serial('id').primaryKey(),
  jobId: integer('job_id')
    .references(() => generationJobs.id, { onDelete: 'cascade' })
    .notNull(),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('RUNNING'), // 'RUNNING' | 'COMPLETED' | 'ERROR' | 'FIXED'
  operation: text('operation').notNull().default('plan'), // 'plan' | 'create_file' | 'modify_file' | 'delete_file' | 'deps' | 'build' | 'test' | 'repair' | 'preview'
  filePath: text('file_path'),
  message: text('message').notNull(),
  detail: text('detail'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projectAdminUsers = pgTable('project_admin_users', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  role: text('role').notNull().default('Editor'), // 'Admin' | 'Editor' | 'Analyst' | 'Viewer'
  permissionsJson: jsonb('permissions_json').$type<string[]>().notNull(),
  status: text('status').notNull().default('active'), // 'active' | 'invited' | 'suspended'
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projectAdminRecords = pgTable('project_admin_records', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  collectionName: text('collection_name').notNull(),
  title: text('title').notNull(),
  status: text('status').notNull().default('published'), // 'published' | 'draft' | 'archived'
  payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const aiProviders = pgTable('ai_providers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  providerType: text('provider_type').notNull(), // 'gemini' | 'openai' | 'anthropic' | 'deepseek' | 'llama' | 'custom'
  label: text('label').notNull(),
  baseUrl: text('base_url'),
  modelName: text('model_name').notNull(),
  encryptedApiKey: text('encrypted_api_key'),
  keyHint: text('key_hint').notNull().default('Platform Managed'),
  isDefault: boolean('is_default').notNull().default(false),
  isFallback: boolean('is_fallback').notNull().default(true),
  healthStatus: text('health_status').notNull().default('healthy'), // 'healthy' | 'degraded' | 'offline' | 'untested'
  lastLatencyMs: integer('last_latency_ms'),
  lastTestedAt: timestamp('last_tested_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const aiUsageLogs = pgTable('ai_usage_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'set null' }),
  providerType: text('provider_type').notNull(),
  modelName: text('model_name').notNull(),
  promptTokens: integer('prompt_tokens').notNull().default(0),
  completionTokens: integer('completion_tokens').notNull().default(0),
  totalTokens: integer('total_tokens').notNull().default(0),
  latencyMs: integer('latency_ms').notNull().default(0),
  status: text('status').notNull().default('success'), // 'success' | 'fallback' | 'error'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const deployments = pgTable('deployments', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  versionNumber: integer('version_number').notNull(),
  environment: text('environment').notNull().default('production'),
  status: text('status').notNull().default('verified'), // 'building' | 'verified' | 'failed' | 'rolled_back'
  deployUrl: text('deploy_url'),
  customDomain: text('custom_domain'),
  buildLogs: text('build_logs').notNull(),
  verifiedAt: timestamp('verified_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const templates = pgTable('templates', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  description: text('description').notNull(),
  stack: text('stack').notNull(),
  includesAdmin: boolean('includes_admin').notNull().default(true),
  popularity: integer('popularity').notNull().default(100),
  filesJson: jsonb('files_json').$type<ProjectFile[]>().notNull(),
  dbSchemaSql: text('db_schema_sql').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subscriptionPlans = pgTable('subscription_plans', {
  id: text('id').primaryKey(), // 'starter' | 'pro' | 'enterprise'
  name: text('name').notNull(),
  targetAudience: text('target_audience').notNull(),
  monthlyPriceCents: integer('monthly_price_cents').notNull(),
  projectLimit: integer('project_limit').notNull(),
  monthlyTokenLimit: integer('monthly_token_limit').notNull(),
  featuresJson: jsonb('features_json').$type<string[]>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const billingInvoices = pgTable('billing_invoices', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  planId: text('plan_id').notNull(),
  amountCents: integer('amount_cents').notNull(),
  status: text('status').notNull().default('paid'),
  periodLabel: text('period_label').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  scope: text('scope').notNull().default('project'), // 'platform' | 'project'
  action: text('action').notNull(),
  actorEmail: text('actor_email').notNull(),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const platformSettings = pgTable('platform_settings', {
  key: text('key').primaryKey(),
  valueJson: jsonb('value_json').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  projects: many(projects),
  aiProviders: many(aiProviders),
  aiUsageLogs: many(aiUsageLogs),
  deployments: many(deployments),
  billingInvoices: many(billingInvoices),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  owner: one(users, {
    fields: [projects.ownerId],
    references: [users.id],
  }),
  versions: many(projectVersions),
  messages: many(projectMessages),
  jobs: many(generationJobs),
  adminUsers: many(projectAdminUsers),
  adminRecords: many(projectAdminRecords),
  deployments: many(deployments),
  auditLogs: many(auditLogs),
}));

export const generationJobsRelations = relations(generationJobs, ({ one, many }) => ({
  project: one(projects, {
    fields: [generationJobs.projectId],
    references: [projects.id],
  }),
  user: one(users, {
    fields: [generationJobs.userId],
    references: [users.id],
  }),
  events: many(generationEvents),
}));

export const generationEventsRelations = relations(generationEvents, ({ one }) => ({
  job: one(generationJobs, {
    fields: [generationEvents.jobId],
    references: [generationJobs.id],
  }),
  project: one(projects, {
    fields: [generationEvents.projectId],
    references: [projects.id],
  }),
}));
