import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Code2,
  Database,
  Download,
  Eye,
  FileCode,
  FolderTree,
  History,
  KeyRound,
  Monitor,
  Play,
  Plus,
  Rocket,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Tablet,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import type {
  AiProviderItem,
  ProjectDetailsBundle,
  ProjectFile,
  ProjectRecord,
} from '../../types/roxforge.ts';
import { buildPreviewHtml, detectPreviewErrors } from '../../utils/forgeLogic.ts';
import { exportProjectAsZip } from '../../utils/zipExport.ts';

interface AiWorkspaceViewProps {
  isSignedIn: boolean;
  onSignIn: () => void;
  projects: ProjectRecord[];
  activeBundle: ProjectDetailsBundle | null;
  providers: AiProviderItem[];
  onSelectProject: (projectId: number) => void;
  onSaveFiles: (files: ProjectFile[], dbSchemaSql: string, summary: string) => Promise<void>;
  onRollbackVersion: (versionId: number) => Promise<void>;
  onAiPrompt: (params: {
    prompt: string;
    mode: 'create' | 'modify' | 'repair';
    providerId?: number;
  }) => Promise<void>;
  onDeployProject: () => Promise<void>;
  onOpenFullAdmin: () => void;
  onOpenApiManager?: () => void;
  busyAi: boolean;
  workspaceNotice: { type: 'success' | 'error'; text: string } | null;
}

const DEMO_FALLBACK_PROJECT: ProjectRecord = {
  id: 0,
  ownerId: 0,
  name: 'NexusPay Sandbox Workspace',
  slug: 'nexuspay-sandbox',
  description: 'Interactive RoxForge AI full-stack preview workspace with isolated Admin Panel.',
  appType: 'saas',
  status: 'draft',
  hasAutoAdmin: true,
  adminConfigJson: {
    enabled: true,
    adminRoute: '/admin',
    roles: ['Admin', 'Editor', 'Analyst', 'Viewer'],
    modules: ['Users & RBAC', 'Analytics', 'Database Records', 'Activity Logs', 'Security'],
    securityPolicy: {
      require2fa: true,
      sessionTimeoutMinutes: 60,
      auditTrailEnabled: true,
      ipAllowlistOnly: false,
    },
    analyticsSummary: {
      dailyActiveUsers: 318,
      conversionRate: '5.4%',
      monthlyRevenueCents: 489000,
    },
  },
  dbSchemaSql: `CREATE TABLE customers (\n  id SERIAL PRIMARY KEY,\n  email TEXT NOT NULL UNIQUE,\n  plan_tier TEXT NOT NULL DEFAULT 'pro',\n  mrr_cents INTEGER NOT NULL DEFAULT 4900,\n  created_at TIMESTAMP DEFAULT NOW()\n);\n\nCREATE TABLE invoices (\n  id SERIAL PRIMARY KEY,\n  customer_id INTEGER REFERENCES customers(id),\n  amount_cents INTEGER NOT NULL,\n  status TEXT NOT NULL DEFAULT 'paid'\n);`,
  filesJson: [
    {
      path: 'index.html',
      language: 'html',
      content: `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <title>NexusPay Billing</title>\n</head>\n<body>\n  <div class="shell">\n    <header class="hdr">\n      <span class="logo">NexusPay</span>\n      <nav><a href="#metrics">Metrics</a><a href="#plans">Plans</a><button id="demo-btn" type="button">Run Billing Sync</button></nav>\n    </header>\n    <main class="hero">\n      <h1>Automated SaaS Revenue Infrastructure</h1>\n      <p>PostgreSQL-backed metering, Stripe-ready webhooks, and isolated RBAC administration.</p>\n      <div id="sync-status" class="status">Ledger ready · 0 pending webhooks</div>\n    </main>\n    <section id="metrics" class="cards">\n      <div class="card"><strong>$48,900</strong><span>Monthly Recurring Revenue</span></div>\n      <div class="card"><strong>318</strong><span>Active Organizations</span></div>\n      <div class="card"><strong>99.98%</strong><span>Settlement Uptime</span></div>\n    </section>\n  </div>\n</body>\n</html>`,
    },
    {
      path: 'src/styles.css',
      language: 'css',
      content: `body { margin: 0; font-family: system-ui, sans-serif; background: #070514; color: #f8fafc; }\n.shell { max-width: 960px; margin: 0 auto; padding: 28px; }\n.hdr { display: flex; justify-content: space-between; align-items: center; padding-bottom: 18px; border-bottom: 1px solid rgba(148,163,184,0.18); }\n.logo { font-weight: 700; font-size: 18px; color: #c4b5fd; }\n.hdr nav { display: flex; gap: 18px; align-items: center; font-size: 13px; }\n.hdr a { color: #cbd5e1; text-decoration: none; }\n.hdr button { background: linear-gradient(90deg,#7c3aed,#06b6d4); border: none; color: #fff; padding: 8px 14px; border-radius: 8px; cursor: pointer; font-weight: 600; }\n.hero { padding: 40px 0 28px; }\n.hero h1 { margin: 0 0 10px; font-size: 32px; }\n.hero p { color: #94a3b8; max-width: 560px; line-height: 1.5; }\n.status { margin-top: 14px; font-size: 13px; color: #67e8f9; }\n.cards { display: grid; grid-template-columns: repeat(auto-fit,minmax(180px,1fr)); gap: 14px; }\n.card { background: rgba(15,23,42,0.75); border: 1px solid rgba(139,92,246,0.28); border-radius: 14px; padding: 18px; display: flex; flex-direction: column; gap: 6px; }\n.card strong { font-size: 22px; }\n.card span { font-size: 12px; color: #94a3b8; }`,
    },
    {
      path: 'src/app.js',
      language: 'javascript',
      content: `document.getElementById('demo-btn')?.addEventListener('click', () => {\n  const el = document.getElementById('sync-status');\n  if (el) el.textContent = 'Ledger synchronized cleanly at ' + new Date().toLocaleTimeString();\n});`,
    },
    {
      path: 'server/routes.ts',
      language: 'typescript',
      content: `import express from 'express';\nconst router = express.Router();\n\nrouter.get('/api/billing/summary', (_req, res) => {\n  res.json({ mrrCents: 4890000, activeOrgs: 318 });\n});\n\nexport default router;`,
    },
  ],
  githubRepo: null,
  githubBranch: 'main',
  customDomain: null,
  envVarsJson: [],
  activeVersion: 1,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

export function AiWorkspaceView({
  isSignedIn,
  onSignIn,
  projects,
  activeBundle,
  providers,
  onSelectProject,
  onSaveFiles,
  onRollbackVersion,
  onAiPrompt,
  onDeployProject,
  onOpenFullAdmin,
  onOpenApiManager,
  busyAi,
  workspaceNotice,
}: AiWorkspaceViewProps) {
  const project = activeBundle?.project ?? DEMO_FALLBACK_PROJECT;
  const [draftFiles, setDraftFiles] = useState<ProjectFile[] | null>(null);
  const [draftSql, setDraftSql] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string>('index.html');
  const [centerTab, setCenterTab] = useState<'preview' | 'code' | 'admin' | 'schema'>('preview');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewKey, setPreviewKey] = useState(0);
  const [showVersions, setShowVersions] = useState(false);
  const [showConsole, setShowConsole] = useState(true);
  const [newFileName, setNewFileName] = useState('');
  const [addingFile, setAddingFile] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [selectedProviderId, setSelectedProviderId] = useState<number | undefined>(
    providers.find((p) => p.isDefault)?.id ?? providers[0]?.id,
  );
  const [saving, setSaving] = useState(false);
  const [deploying, setDeploying] = useState(false);

  // Reset unsaved drafts and selected file when switching projects
  useEffect(() => {
    setDraftFiles(null);
    setDraftSql(null);
    setSelectedPath((prev) => {
      if (project.filesJson.some((f) => f.path === prev)) return prev;
      return (
        project.filesJson.find((f) => f.path === 'index.html')?.path ??
        project.filesJson[0]?.path ??
        'index.html'
      );
    });
  }, [project.id, project.filesJson]);

  // Keep AI provider selection aligned with user's configured default provider
  useEffect(() => {
    if (providers.length === 0) {
      setSelectedProviderId(undefined);
      return;
    }
    const defaultProvider = providers.find((p) => p.isDefault) ?? providers[0];
    setSelectedProviderId((prev) => {
      if (prev && providers.some((p) => p.id === prev)) return prev;
      return defaultProvider.id;
    });
  }, [providers]);

  const files = useMemo(() => {
    if (draftFiles && draftFiles.length > 0) return draftFiles;
    return project.filesJson;
  }, [draftFiles, project.filesJson]);

  const currentSql = draftSql !== null ? draftSql : project.dbSchemaSql;
  const hasUnsavedChanges = draftFiles !== null || draftSql !== null;

  const activeFile =
    files.find((f) => f.path === selectedPath) ?? files[0] ?? null;

  const activeProvider =
    providers.find((p) => p.id === selectedProviderId) ??
    providers.find((p) => p.isDefault) ??
    providers[0] ??
    null;

  const diagnostics = useMemo(() => detectPreviewErrors(files), [files]);
  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;

  const previewHtml = useMemo(
    () => buildPreviewHtml(files, project.name, project.adminConfigJson),
    [files, project.name, project.adminConfigJson],
  );

  const handleFileContentChange = (nextContent: string) => {
    if (!activeFile) return;
    const updated = files.map((f) =>
      f.path === activeFile.path ? { ...f, content: nextContent } : f,
    );
    setDraftFiles(updated);
  };

  const handleAddFile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFileName.trim().replace(/^\/+/, '');
    if (!cleaned || files.some((f) => f.path === cleaned)) return;
    const ext = cleaned.split('.').pop() || 'txt';
    const lang =
      ext === 'ts' || ext === 'tsx'
        ? 'typescript'
        : ext === 'js'
        ? 'javascript'
        : ext === 'css'
        ? 'css'
        : ext === 'html'
        ? 'html'
        : 'text';
    const next = [...files, { path: cleaned, language: lang, content: `// ${cleaned}\n` }];
    setDraftFiles(next);
    setSelectedPath(cleaned);
    setCenterTab('code');
    setNewFileName('');
    setAddingFile(false);
  };

  const handleDeleteFile = (filePath: string) => {
    if (files.length <= 1 || filePath === 'index.html') return;
    const next = files.filter((f) => f.path !== filePath);
    setDraftFiles(next);
    if (selectedPath === filePath) {
      setSelectedPath(next[0]?.path ?? 'index.html');
    }
  };

  const handleSave = async () => {
    if (!isSignedIn || project.id === 0) {
      onSignIn();
      return;
    }
    setSaving(true);
    try {
      await onSaveFiles(files, currentSql, `Updated workspace (${files.length} files)`);
      setDraftFiles(null);
      setDraftSql(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDeploy = async () => {
    if (!isSignedIn || project.id === 0) {
      onSignIn();
      return;
    }
    setDeploying(true);
    try {
      await onDeployProject();
    } finally {
      setDeploying(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    const text = chatInput.trim();
    setChatInput('');
    setDraftFiles(null);
    setDraftSql(null);
    await onAiPrompt({
      prompt: text,
      mode: project.id === 0 ? 'create' : 'modify',
      providerId: selectedProviderId,
    });
  };

  const handleAutoRepair = async () => {
    if (!isSignedIn || project.id === 0) {
      onSignIn();
      return;
    }
    const summary = diagnostics.map((d) => `${d.file}:${d.line} ${d.message}`).join('; ');
    await onAiPrompt({
      prompt: `Repair these workspace diagnostics and preserve all existing features: ${summary || 'Verify HTML, CSS, and JS integrity'}`,
      mode: 'repair',
      providerId: selectedProviderId,
    });
  };

  return (
    <div className="space-y-4">
      {/* Top IDE Control Bar */}
      <div className="rox-glass rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {projects.length > 0 ? (
            <select
              aria-label="Select active project"
              value={project.id}
              onChange={(e) => {
                setDraftFiles(null);
                setDraftSql(null);
                onSelectProject(Number(e.target.value));
              }}
              className="rounded-xl border border-violet-500/30 bg-[#080614] px-3 py-2 text-xs font-semibold text-white focus:border-cyan-400 focus:outline-none"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (v{p.activeVersion})
                </option>
              ))}
            </select>
          ) : (
            <div className="rounded-xl border border-violet-500/25 bg-white/[0.03] px-3 py-2 text-xs font-semibold text-white">
              {project.name}
            </div>
          )}

          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400">
            <span className="capitalize">{project.appType}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">v{project.activeVersion}</span>
            {project.hasAutoAdmin && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-cyan-300">Auto-Admin Ready</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap ${
              hasUnsavedChanges
                ? 'border-cyan-400/50 bg-cyan-500/15'
                : 'border-white/15 bg-white/[0.05]'
            }`}
          >
            <Save className="h-3.5 w-3.5 text-cyan-300" />
            <span>{saving ? 'Saving...' : hasUnsavedChanges ? 'Save*' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCenterTab('preview');
              setPreviewKey((k) => k + 1);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5 text-emerald-400" />
            <span>Run Preview</span>
          </button>

          {activeBundle && activeBundle.versions.length > 0 && (
            <button
              type="button"
              onClick={() => setShowVersions((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
            >
              <History className="h-3.5 w-3.5 text-violet-300" />
              <span>History ({activeBundle.versions.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              exportProjectAsZip({ ...project, filesJson: files, dbSchemaSql: currentSql })
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-slate-300" />
            <span>Export ZIP</span>
          </button>

          <button
            type="button"
            onClick={handleDeploy}
            disabled={deploying}
            className="inline-flex items-center gap-1.5 rounded-xl rox-glow-btn px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap disabled:opacity-60"
          >
            <Rocket className="h-3.5 w-3.5" />
            <span>{deploying ? 'Verifying...' : 'Deploy'}</span>
          </button>
        </div>
      </div>

      {workspaceNotice && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            workspaceNotice.type === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          {workspaceNotice.text}
        </div>
      )}

      {/* Version History & Rollback Drawer */}
      {showVersions && activeBundle && (
        <div className="rox-glass-subtle rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">
              Version History &amp; Rollback
            </h2>
            <button
              type="button"
              onClick={() => setShowVersions(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {activeBundle.versions.map((ver) => (
              <div
                key={ver.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold text-cyan-300">
                    v{ver.versionNumber}
                  </div>
                  <div className="text-xs text-slate-300 truncate">{ver.summary}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await onRollbackVersion(ver.id);
                    setDraftFiles(null);
                    setDraftSql(null);
                    setShowVersions(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-500/30 bg-violet-600/20 px-2.5 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-600/35 shrink-0"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restore</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main 3-Column IDE Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Project File Explorer (2 cols) */}
        <aside className="lg:col-span-3 xl:col-span-2 rox-glass-subtle rounded-2xl p-3 flex flex-col justify-between min-h-[460px]">
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <FolderTree className="h-4 w-4 text-violet-400" />
                <span>Explorer</span>
              </div>
              <button
                type="button"
                aria-label="Add new file"
                onClick={() => setAddingFile((v) => !v)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            {addingFile && (
              <form onSubmit={handleAddFile} className="space-y-1.5">
                <input
                  type="text"
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="src/utils.ts"
                  className="w-full rounded-lg border border-violet-500/35 bg-[#080614] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
                <button
                  type="submit"
                  className="w-full rounded-lg bg-violet-600 py-1 text-[11px] font-medium text-white"
                >
                  Create File
                </button>
              </form>
            )}

            <div className="space-y-1">
              {files.map((file) => {
                const isSelected = activeFile?.path === file.path && centerTab === 'code';
                const canDelete = files.length > 1 && file.path !== 'index.html';
                return (
                  <div key={file.path} className="group flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPath(file.path);
                        setCenterTab('code');
                      }}
                      className={`flex flex-1 min-w-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                        isSelected
                          ? 'bg-violet-600/30 text-white border border-violet-400/35'
                          : 'text-slate-300 hover:bg-white/[0.04]'
                      }`}
                    >
                      <FileCode className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate">{file.path}</span>
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        aria-label={`Delete ${file.path}`}
                        onClick={() => handleDeleteFile(file.path)}
                        className="hidden group-hover:inline-flex group-focus-within:inline-flex shrink-0 rounded-md p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => setCenterTab('schema')}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                  centerTab === 'schema'
                    ? 'bg-violet-600/30 text-white border border-violet-400/35'
                    : 'text-slate-300 hover:bg-white/[0.04]'
                }`}
              >
                <Database className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span className="truncate">db/schema.sql</span>
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 text-[11px] text-slate-400">
            {project.hasAutoAdmin && (
              <button
                type="button"
                onClick={() => setCenterTab('admin')}
                className="flex w-full items-center gap-2 rounded-lg bg-cyan-500/10 border border-cyan-500/25 px-2.5 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Auto-Admin</span>
              </button>
            )}
          </div>
        </aside>

        {/* Center: Preview / Code / Auto-Admin / Schema (6 cols) */}
        <section className="lg:col-span-5 xl:col-span-6 rox-glass rounded-2xl flex flex-col overflow-hidden min-h-[540px]">
          {/* Center Tabs & Viewport Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5 bg-[#0a0718]">
            <div className="flex items-center gap-1 rounded-xl bg-white/[0.04] p-1">
              {[
                { id: 'preview', label: 'Preview', icon: Eye },
                { id: 'code', label: 'Code', icon: Code2 },
                { id: 'admin', label: 'Auto-Admin', icon: ShieldCheck },
                { id: 'schema', label: 'DB Schema', icon: Database },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = centerTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCenterTab(tab.id as typeof centerTab)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      active ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {centerTab === 'preview' && (
              <div className="flex items-center gap-1 rounded-xl bg-white/[0.04] p-1">
                {[
                  { id: 'desktop', label: 'Desktop preview', icon: Monitor },
                  { id: 'tablet', label: 'Tablet preview', icon: Tablet },
                  { id: 'mobile', label: 'Mobile preview', icon: Smartphone },
                ].map((vp) => {
                  const Icon = vp.icon;
                  return (
                    <button
                      key={vp.id}
                      type="button"
                      aria-label={vp.label}
                      onClick={() => setViewportMode(vp.id as typeof viewportMode)}
                      className={`rounded-lg p-1.5 transition-colors ${
                        viewportMode === vp.id
                          ? 'bg-cyan-500/25 text-cyan-200'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Center Viewport Body */}
          <div className="flex-1 bg-[#06040f] p-3 flex justify-center overflow-auto">
            {centerTab === 'preview' && (
              <div
                className="h-full min-h-[480px] rounded-xl border border-white/10 overflow-hidden bg-[#070612] transition-all duration-200"
                style={{
                  width:
                    viewportMode === 'mobile'
                      ? '390px'
                      : viewportMode === 'tablet'
                      ? '768px'
                      : '100%',
                }}
              >
                <iframe
                  key={`${project.id}-${previewKey}`}
                  title={`${project.name} Live Preview`}
                  sandbox="allow-scripts"
                  srcDoc={previewHtml}
                  className="h-full min-h-[480px] w-full border-0"
                />
              </div>
            )}

            {centerTab === 'code' && activeFile && (
              <div className="w-full flex flex-col gap-2">
                <div className="flex items-center justify-between px-1 text-xs text-slate-400">
                  <span className="font-mono text-cyan-300">{activeFile.path}</span>
                  <span>{activeFile.content.split('\n').length} lines</span>
                </div>
                <textarea
                  aria-label={`Code editor for ${activeFile.path}`}
                  value={activeFile.content}
                  onChange={(e) => handleFileContentChange(e.target.value)}
                  spellCheck={false}
                  className="w-full flex-1 min-h-[410px] rounded-xl border border-white/10 bg-[#090717] p-4 font-mono text-xs leading-relaxed text-slate-100 focus:border-cyan-400/60 focus:outline-none resize-none"
                />
              </div>
            )}

            {centerTab === 'admin' && (
              <div className="w-full space-y-4 p-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-cyan-500/25 bg-cyan-950/20 p-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">
                      Isolated Project Admin Console ({project.adminConfigJson.adminRoute})
                    </h3>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Dedicated administration system scoped exclusively to {project.name}.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenFullAdmin}
                    className="rounded-xl rox-glow-btn px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    Manage Users &amp; Records →
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                    <div className="text-xs text-slate-400">Generated Roles</div>
                    <div className="mt-1.5 text-sm font-semibold text-white">
                      {project.adminConfigJson.roles.join(', ')}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                    <div className="text-xs text-slate-400">Security Enforcement</div>
                    <div className="mt-1.5 text-sm font-semibold text-emerald-400">
                      {project.adminConfigJson.securityPolicy.auditTrailEnabled
                        ? 'RBAC + Audit Trail Active'
                        : 'Standard RBAC'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                    <div className="text-xs text-slate-400">Admin Users</div>
                    <div className="mt-1.5 font-mono text-sm font-semibold text-cyan-300 tabular-nums">
                      {activeBundle?.adminUsers.length ?? 1} active
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                  <div className="text-xs font-semibold text-slate-200 mb-2">
                    Auto-Provisioned Admin Modules
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {project.adminConfigJson.modules.map((mod) => (
                      <div
                        key={mod}
                        className="rounded-lg border border-violet-500/20 bg-violet-950/25 px-3 py-2 text-xs text-violet-100"
                      >
                        {mod}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {centerTab === 'schema' && (
              <div className="w-full flex flex-col gap-2">
                <div className="flex items-center justify-between px-1 text-xs text-slate-400">
                  <span className="font-mono text-amber-300">PostgreSQL DDL Schema</span>
                  <span>Project-isolated migration</span>
                </div>
                <textarea
                  aria-label="PostgreSQL schema SQL editor"
                  value={currentSql}
                  onChange={(e) => setDraftSql(e.target.value)}
                  spellCheck={false}
                  className="w-full flex-1 min-h-[410px] rounded-xl border border-white/10 bg-[#090717] p-4 font-mono text-xs leading-relaxed text-amber-100 focus:border-amber-400/60 focus:outline-none resize-none"
                />
              </div>
            )}
          </div>
        </section>

        {/* Right: AI Chat & Development Assistant (4 cols) */}
        <aside className="lg:col-span-4 rox-glass-subtle rounded-2xl flex flex-col justify-between p-4 min-h-[520px]">
          <div className="space-y-3 flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <Bot className="h-4 w-4 text-cyan-300 shrink-0" />
                <div className="min-w-0">
                  <h2 className="font-display text-sm font-semibold text-white">
                    AI Architect
                  </h2>
                  <p className="text-[11px] text-slate-400 truncate font-mono">
                    {activeProvider ? `${activeProvider.providerType} · ${activeProvider.modelName}` : 'gemini-4-hydrogen'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {providers.length > 0 && (
                  <select
                    aria-label="Select AI model provider"
                    value={selectedProviderId ?? providers[0]?.id}
                    onChange={(e) => setSelectedProviderId(Number(e.target.value))}
                    className="max-w-[140px] rounded-lg border border-white/15 bg-[#080614] px-2 py-1 text-[11px] text-slate-200 focus:outline-none"
                  >
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.modelName}
                      </option>
                    ))}
                  </select>
                )}
                {onOpenApiManager && (
                  <button
                    type="button"
                    aria-label="Open Multi-AI API Manager"
                    onClick={onOpenApiManager}
                    className="rounded-lg border border-white/15 bg-white/[0.04] p-1.5 text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200 transition-colors"
                    title="Manage AI API Keys & Models"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Chat History */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 max-h-[300px]">
              {(activeBundle?.messages && activeBundle.messages.length > 0
                ? activeBundle.messages
                : [
                    {
                      id: 1,
                      role: 'assistant' as const,
                      content:
                        'Describe a new app to generate from scratch, or ask me to modify the active project (e.g., add login, redesign the hero, generate an admin panel, or fix an error).',
                      modelUsed: 'gemini-4-hydrogen',
                      tokensUsed: 0,
                    },
                  ]
              ).map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl px-3 py-2.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'ml-6 bg-violet-600/25 border border-violet-500/30 text-white'
                      : 'mr-4 bg-white/[0.04] border border-white/10 text-slate-200'
                  }`}
                >
                  <div>{msg.content}</div>
                  {msg.modelUsed && (
                    <div className="mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
                      {msg.modelUsed} {msg.tokensUsed > 0 ? `· ${msg.tokensUsed} tok` : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Iterative Prompt Presets */}
            <div className="flex flex-wrap gap-1.5 pt-2">
              {[
                'Change the homepage design',
                'Add login',
                'Create an admin panel',
                'Fix this error',
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setChatInput(suggestion)}
                  className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-slate-300 hover:border-violet-400/40 hover:text-white transition-colors"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSendChat} className="mt-3 pt-3 border-t border-white/10 space-y-2">
            <textarea
              rows={3}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendChat(e);
                }
              }}
              placeholder={
                isSignedIn
                  ? 'Instruct RoxForge AI to build or modify this app... (Enter to send)'
                  : 'Sign in with Google to run server-side AI code generation...'
              }
              aria-label="AI assistant prompt"
              className="w-full rounded-xl border border-violet-500/25 bg-[#080614] p-2.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none resize-none"
            />
            <button
              type="submit"
              disabled={busyAi}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl rox-glow-btn py-2.5 text-xs font-semibold text-white transition-all disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{busyAi ? 'Generating Code...' : 'Execute AI Build'}</span>
            </button>
          </form>
        </aside>
      </div>

      {/* Bottom: Terminal, Diagnostics & Logs */}
      <section className="rox-glass-subtle rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10">
          <button
            type="button"
            onClick={() => setShowConsole((v) => !v)}
            className="flex items-center gap-2 text-xs font-semibold text-slate-200"
          >
            <Terminal className="h-4 w-4 text-cyan-300" />
            <span>Terminal, Build Logs &amp; Error Diagnostics</span>
            <span
              className={`ml-2 font-mono text-[11px] ${
                errorCount > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {errorCount > 0 ? `${errorCount} error(s)` : '0 errors'}
            </span>
          </button>

          {errorCount > 0 && (
            <button
              type="button"
              disabled={busyAi}
              onClick={handleAutoRepair}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 px-3 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/30"
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Auto-Repair with AI</span>
            </button>
          )}
        </div>

        {showConsole && (
          <div className="p-3.5 font-mono text-xs space-y-1.5 max-h-40 overflow-y-auto bg-[#06040e]">
            {diagnostics.length === 0 ? (
              <div className="flex items-center gap-2 text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Static check passed across {files.length} workspace file(s). Ready for preview or verified deployment.
                </span>
              </div>
            ) : (
              diagnostics.map((d, idx) => (
                <div
                  key={`${d.file}-${idx}`}
                  className={`flex items-center gap-2 ${
                    d.severity === 'error' ? 'text-rose-300' : 'text-amber-300'
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {d.file}:{d.line} — {d.message}
                  </span>
                </div>
              ))
            )}
            {activeBundle?.deployments[0] && (
              <pre className="mt-2 pt-2 border-t border-white/10 text-[11px] text-slate-400 whitespace-pre-wrap">
                {activeBundle.deployments[0].buildLogs}
              </pre>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
