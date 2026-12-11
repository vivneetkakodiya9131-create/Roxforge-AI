export type NavSection =
  | 'dashboard'
  | 'ai-builder'
  | 'projects'
  | 'templates'
  | 'api-manager'
  | 'database'
  | 'admin-panel'
  | 'github'
  | 'deployments'
  | 'analytics'
  | 'billing'
  | 'settings'
  | 'help';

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
  scope: 'production' | 'preview' | 'all';
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: 'super_admin' | 'user';
  status: 'active' | 'suspended';
  planId: string;
  projectLimit: number;
  monthlyTokenLimit: number;
  createdAt: string;
}

export interface ProjectRecord {
  id: number;
  ownerId: number;
  name: string;
  slug: string;
  description: string;
  appType: string;
  status: 'draft' | 'building' | 'live' | 'error';
  hasAutoAdmin: boolean;
  adminConfigJson: ProjectAdminConfig;
  dbSchemaSql: string;
  filesJson: ProjectFile[];
  githubRepo: string | null;
  githubBranch: string;
  githubAutoCommit?: boolean;
  githubLastCommitSha?: string | null;
  githubLastSyncedAt?: string | null;
  customDomain: string | null;
  envVarsJson: EnvVarEntry[];
  activeVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectVersion {
  id: number;
  projectId: number;
  versionNumber: number;
  summary: string;
  prompt: string | null;
  filesJson: ProjectFile[];
  dbSchemaSql: string;
  createdAt: string;
}

export interface ProjectMessage {
  id: number;
  projectId: number;
  role: 'user' | 'assistant' | 'system';
  content: string;
  modelUsed: string | null;
  tokensUsed: number;
  createdAt: string;
}

export interface ProjectAdminUser {
  id: number;
  projectId: number;
  name: string;
  email: string;
  role: string;
  permissionsJson: string[];
  status: string;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface ProjectAdminContentRecord {
  id: number;
  projectId: number;
  collectionName: string;
  title: string;
  status: string;
  payloadJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface DeploymentRecord {
  id: number;
  projectId: number;
  userId: number;
  versionNumber: number;
  environment: string;
  status: 'building' | 'verified' | 'failed' | 'rolled_back';
  deployUrl: string | null;
  customDomain: string | null;
  buildLogs: string;
  verifiedAt: string | null;
  createdAt: string;
}

export interface AuditLogRecord {
  id: number;
  userId: number | null;
  projectId: number | null;
  scope: 'platform' | 'project';
  action: string;
  actorEmail: string;
  details: string;
  createdAt: string;
}

export interface ProjectDetailsBundle {
  project: ProjectRecord;
  versions: ProjectVersion[];
  messages: ProjectMessage[];
  adminUsers: ProjectAdminUser[];
  adminRecords: ProjectAdminContentRecord[];
  deployments: DeploymentRecord[];
  auditLogs: AuditLogRecord[];
}

export interface AiProviderItem {
  id: number;
  providerType: 'gemini' | 'openai' | 'anthropic' | 'deepseek' | 'llama' | 'custom';
  label: string;
  baseUrl: string | null;
  modelName: string;
  keyHint: string;
  isDefault: boolean;
  isFallback: boolean;
  healthStatus: 'healthy' | 'degraded' | 'offline' | 'untested';
  lastLatencyMs: number | null;
  lastTestedAt: string | null;
}

export interface TemplateItem {
  id: number;
  slug: string;
  title: string;
  category: string;
  description: string;
  stack: string;
  includesAdmin: boolean;
  popularity: number;
  filesJson: ProjectFile[];
  dbSchemaSql: string;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  targetAudience: string;
  monthlyPriceCents: number;
  projectLimit: number;
  monthlyTokenLimit: number;
  featuresJson: string[];
}

export interface BillingInvoice {
  id: number;
  planId: string;
  amountCents: number;
  status: string;
  periodLabel: string;
  createdAt: string;
}

export interface UsageLog {
  id: number;
  providerType: string;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  status: string;
  createdAt: string;
}

export interface GithubConnectionStatus {
  connected: boolean;
  oauthConfigured: boolean;
  authMethod: 'oauth' | 'token' | null;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  scopes: string[];
  tokenHint: string | null;
  connectedAt: string | null;
}

export interface GithubRepoItem {
  id: number;
  name: string;
  fullName: string;
  private: boolean;
  defaultBranch: string;
  htmlUrl: string;
  description: string | null;
  updatedAt: string;
}

