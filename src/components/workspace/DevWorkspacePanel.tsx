import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Database,
  Download,
  Eye,
  FileCode2,
  FolderTree,
  Lock,
  Monitor,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Users,
  Wrench,
} from 'lucide-react';
import type {
  ProjectAdminConfig,
  ProjectDetailsBundle,
  ProjectFile,
} from '../../types/roxforge.ts';
import {
  buildPreviewHtml,
  detectPreviewErrors,
  extractSqlTableNames,
  formatCurrencyCents,
  sanitizeUploadedFilePath,
} from '../../utils/forgeLogic.ts';
import { exportProjectAsZip } from '../../utils/zipExport.ts';

type WorkspaceTab = 'preview' | 'code' | 'admin' | 'database';
type AdminSubTab = 'overview' | 'users' | 'records' | 'security';
type ViewportMode = 'desktop' | 'tablet' | 'mobile';

interface DevWorkspacePanelProps {
  bundle: ProjectDetailsBundle | null;
  activeFilePath: string;
  onSelectFile: (path: string) => void;
  draftFiles: ProjectFile[];
  draftSchemaSql: string;
  hasUnsavedChanges: boolean;
  onUpdateFileContent: (path: string, content: string) => void;
  onCreateFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
  onUpdateSchemaSql: (sql: string) => void;
  onSaveWorkspace: () => Promise<void>;
  onCreateBackup: () => Promise<void>;
  onAddAdminUser: (payload: { name: string; email: string; role: string }) => Promise<void>;
  onToggleAdminUserStatus: (adminUserId: number, nextStatus: string) => Promise<void>;
  onUpdateAdminUserRole: (adminUserId: number, nextRole: string) => Promise<void>;
  onCreateAdminRecord: (payload: {
    collectionName: string;
    title: string;
    status: string;
  }) => Promise<void>;
  onDeleteAdminRecord: (recordId: number) => Promise<void>;
  onUpdateAdminSettings: (adminConfig: ProjectAdminConfig) => Promise<void>;
  onRepairWithAi: (errorSummary: string) => Promise<void>;
  savingWorkspace: boolean;
  busyAi: boolean;
  previewSignal?: number;
}

export function DevWorkspacePanel({
  bundle,
  activeFilePath,
  onSelectFile,
  draftFiles,
  draftSchemaSql,
  hasUnsavedChanges,
  onUpdateFileContent,
  onCreateFile,
  onDeleteFile,
  onUpdateSchemaSql,
  onSaveWorkspace,
  onCreateBackup,
  onAddAdminUser,
  onToggleAdminUserStatus,
  onUpdateAdminUserRole,
  onCreateAdminRecord,
  onDeleteAdminRecord,
  onUpdateAdminSettings,
  onRepairWithAi,
  savingWorkspace,
  busyAi,
  previewSignal = 0,
}: DevWorkspacePanelProps) {
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('preview');
  const [adminSubTab, setAdminSubTab] = useState<AdminSubTab>('overview');
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [showExplorer, setShowExplorer] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  const [previewKey, setPreviewKey] = useState(0);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  React.useEffect(() => {
    if (previewSignal > 0) {
      setWorkspaceTab('preview');
      setPreviewKey((k) => k + 1);
    }
  }, [previewSignal]);

  const [addingFile, setAddingFile] = useState(false);
  const [newFilePath, setNewFilePath] = useState('');

  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminRole, setNewAdminRole] = useState('Editor');

  const [newCollection, setNewCollection] = useState('Content');
  const [newRecordTitle, setNewRecordTitle] = useState('');

  const [adminLoginEmail, setAdminLoginEmail] = useState('admin@workspace.local');
  const [adminLoginStatus, setAdminLoginStatus] = useState<string | null>(null);

  const project = bundle?.project ?? null;

  const activeFile = useMemo(
    () => draftFiles.find((f) => f.path === activeFilePath) ?? draftFiles[0] ?? null,
    [draftFiles, activeFilePath],
  );

  const diagnostics = useMemo(() => detectPreviewErrors(draftFiles), [draftFiles]);
  const errorDiagnostics = useMemo(
    () => diagnostics.filter((d) => d.severity === 'error'),
    [diagnostics],
  );

  const previewHtml = useMemo(() => {
    if (!project) return '';
    return buildPreviewHtml(draftFiles, project.name, project.adminConfigJson);
  }, [draftFiles, project]);

  const detectedTables = useMemo(
    () => extractSqlTableNames(draftSchemaSql),
    [draftSchemaSql],
  );

  const handleAddFileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const safePath = sanitizeUploadedFilePath(newFilePath);
    if (!safePath) return;
    onCreateFile(safePath);
    setNewFilePath('');
    setAddingFile(false);
    setWorkspaceTab('code');
  };

  const handleAddAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminName.trim() || !newAdminEmail.trim()) return;
    await onAddAdminUser({
      name: newAdminName.trim(),
      email: newAdminEmail.trim(),
      role: newAdminRole,
    });
    setNewAdminName('');
    setNewAdminEmail('');
  };

  const handleAddRecordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRecordTitle.trim()) return;
    await onCreateAdminRecord({
      collectionName: newCollection.trim() || 'Content',
      title: newRecordTitle.trim(),
      status: 'published',
    });
    setNewRecordTitle('');
  };

  const handleExportZip = async () => {
    if (!project) return;
    await exportProjectAsZip({
      ...project,
      filesJson: draftFiles,
      dbSchemaSql: draftSchemaSql,
    });
  };

  const latestDeployment = bundle?.deployments[0] ?? null;

  return (
    <section
      aria-label="Development Workspace"
      className="flex flex-col h-full bg-white min-h-0 min-w-0"
    >
      {/* Workspace Mode Sub-Toolbar */}
      <div className="h-11 shrink-0 border-b border-slate-200 px-3 flex items-center justify-between gap-2 bg-white overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowExplorer((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
              showExplorer
                ? 'border-violet-200 bg-violet-50 text-violet-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
            title="Toggle File Explorer"
          >
            <FolderTree className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Files ({draftFiles.length})</span>
          </button>

          <div className="h-4 w-px bg-slate-200 mx-0.5" aria-hidden="true" />

          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setWorkspaceTab('preview')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                workspaceTab === 'preview'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="h-3.5 w-3.5 text-violet-600" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('code')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                workspaceTab === 'code'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Code2 className="h-3.5 w-3.5 text-blue-600" />
              <span>Code Editor</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('admin')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                workspaceTab === 'admin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-violet-600" />
              <span>Auto Admin</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('database')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                workspaceTab === 'database'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Database className="h-3.5 w-3.5 text-blue-600" />
              <span>DB Schema</span>
            </button>
          </div>
        </div>

        {/* Right Controls: Viewport, Save, Export */}
        <div className="flex items-center gap-1.5 shrink-0">
          {workspaceTab === 'preview' && (
            <div className="hidden md:inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                aria-label="Desktop viewport"
                onClick={() => setViewport('desktop')}
                className={`rounded-md p-1 transition-colors ${
                  viewport === 'desktop'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Tablet viewport"
                onClick={() => setViewport('tablet')}
                className={`rounded-md p-1 transition-colors ${
                  viewport === 'tablet'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Tablet className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Mobile viewport"
                onClick={() => setViewport('mobile')}
                className={`rounded-md p-1 transition-colors ${
                  viewport === 'mobile'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Reload preview"
                onClick={() => setPreviewKey((k) => k + 1)}
                className="rounded-md p-1 text-slate-500 hover:text-slate-900"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

        </div>
      </div>

      {/* Main Split: File Explorer + Active Workspace Tab */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden bg-white">
        {showExplorer && (
          <aside
            aria-label="File Explorer"
            className="absolute inset-y-0 left-0 z-20 md:static w-56 shrink-0 border-r border-slate-200 bg-slate-50 md:bg-slate-50/70 flex flex-col min-h-0 shadow-lg md:shadow-none"
          >
            <div className="px-3 py-2 border-b border-slate-200 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Project Files
              </span>
              <button
                type="button"
                aria-label="Add new file"
                onClick={() => setAddingFile((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-3 w-3" />
                <span>New</span>
              </button>
            </div>

            {addingFile && (
              <form
                onSubmit={handleAddFileSubmit}
                className="p-2 border-b border-slate-200 bg-white space-y-1.5"
              >
                <input
                  type="text"
                  value={newFilePath}
                  onChange={(e) => setNewFilePath(e.target.value)}
                  placeholder="src/utils.js"
                  aria-label="New file path"
                  className="w-full rounded-md border border-violet-300 px-2 py-1 font-mono text-[11px] text-slate-900 focus:outline-none"
                />
                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => setAddingFile(false)}
                    className="rounded px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white"
                  >
                    Add
                  </button>
                </div>
              </form>
            )}

            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {draftFiles.map((file) => {
                const isSelected = activeFile?.path === file.path;
                return (
                  <div
                    key={file.path}
                    className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                      isSelected
                        ? 'bg-violet-50 text-violet-900 border border-violet-200/80 font-medium'
                        : 'text-slate-700 hover:bg-slate-100 border border-transparent'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectFile(file.path);
                        if (workspaceTab === 'preview' || workspaceTab === 'admin') {
                          setWorkspaceTab('code');
                        }
                      }}
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                    >
                      <FileCode2
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isSelected ? 'text-violet-600' : 'text-slate-400'
                        }`}
                      />
                      <span className="truncate font-mono text-[11px]">{file.path}</span>
                    </button>
                    {file.path !== 'index.html' && (
                      <button
                        type="button"
                        aria-label={`Delete ${file.path}`}
                        onClick={() => onDeleteFile(file.path)}
                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 p-0.5 transition-opacity"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="border-t border-slate-200 p-2 bg-white">
              <button
                type="button"
                onClick={() => setWorkspaceTab('database')}
                className="w-full flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-left font-mono text-[11px] text-slate-600 hover:bg-slate-100"
              >
                <Database className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                <span className="truncate">db/schema.sql</span>
              </button>
            </div>
          </aside>
        )}

        {/* Active View Area */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-white">
          {!project ? (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-slate-500">
              Loading workspace...
            </div>
          ) : workspaceTab === 'preview' ? (
            <div className="flex-1 bg-slate-50/80 p-3 sm:p-5 overflow-auto flex justify-center items-stretch min-h-0">
              <div
                className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col transition-all duration-200"
                style={{
                  width:
                    viewport === 'desktop'
                      ? '100%'
                      : viewport === 'tablet'
                        ? '768px'
                        : '390px',
                  maxWidth: '100%',
                  minHeight: '100%',
                }}
              >
                <div className="h-8 shrink-0 border-b border-slate-200 bg-slate-50 px-3 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-mono truncate">
                    preview://{project.slug}.roxforge.app
                  </span>
                  <span className="font-mono text-slate-400">
                    {viewport === 'desktop' ? '100%' : viewport === 'tablet' ? '768px' : '390px'}
                  </span>
                </div>
                <iframe
                  key={`${project.id}-${previewKey}`}
                  title={`${project.name} Live Preview`}
                  srcDoc={previewHtml}
                  sandbox="allow-scripts allow-forms allow-modals"
                  className="w-full flex-1 border-0 bg-white min-h-[420px]"
                />
              </div>
            </div>
          ) : workspaceTab === 'code' ? (
            <div className="flex-1 flex flex-col min-h-0 bg-white">
              {activeFile ? (
                <>
                  <div className="h-9 shrink-0 border-b border-slate-200 bg-slate-50/70 px-4 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-mono text-slate-800">
                      <span>{activeFile.path}</span>
                      <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] text-slate-600">
                        {activeFile.language}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {activeFile.content.split('\n').length} lines
                    </span>
                  </div>
                  <textarea
                    aria-label={`Code editor for ${activeFile.path}`}
                    value={activeFile.content}
                    onChange={(e) => onUpdateFileContent(activeFile.path, e.target.value)}
                    spellCheck={false}
                    className="flex-1 w-full resize-none border-0 bg-white p-4 font-mono text-xs leading-6 text-slate-900 focus:outline-none"
                  />
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                  Select a file from the explorer to edit its source code.
                </div>
              )}
            </div>
          ) : workspaceTab === 'admin' ? (
            <div className="flex-1 overflow-y-auto bg-slate-50/50 p-4 sm:p-6 space-y-5 min-h-0">
              {/* Isolated Project Admin Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-violet-600" />
                    <h2 className="font-display text-base font-semibold text-slate-900">
                      {project.name} — Isolated Auto Admin
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Route: <code className="font-mono text-slate-700">{project.adminConfigJson.adminRoute}</code> ·
                    Scoped exclusively to this project&apos;s users, database records, and security policy.
                  </p>
                </div>

                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
                  {(
                    [
                      { id: 'overview', label: 'Overview & Login' },
                      { id: 'users', label: `Users (${bundle?.adminUsers.length ?? 0})` },
                      { id: 'records', label: `Database (${bundle?.adminRecords.length ?? 0})` },
                      { id: 'security', label: 'Settings & Logs' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setAdminSubTab(tab.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        adminSubTab === tab.id
                          ? 'bg-violet-50 text-violet-800'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {adminSubTab === 'overview' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="text-xs text-slate-500">Daily Active Users</div>
                      <div className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
                        {project.adminConfigJson.analyticsSummary.dailyActiveUsers.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="text-xs text-slate-500">Conversion Rate</div>
                      <div className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
                        {project.adminConfigJson.analyticsSummary.conversionRate}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="text-xs text-slate-500">Tracked Revenue</div>
                      <div className="mt-1 font-display text-xl font-semibold text-slate-900 tabular-nums">
                        {formatCurrencyCents(
                          project.adminConfigJson.analyticsSummary.monthlyRevenueCents,
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Generated Project Admin Login Preview & Configuration */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                          <Lock className="h-3.5 w-3.5 text-violet-600" />
                          <span>Generated Project Admin Login</span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">
                          {project.adminConfigJson.adminRoute}/login
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        Verify isolated login credentials configured for this project&apos;s administrators.
                      </p>
                      <div className="space-y-2">
                        <input
                          type="email"
                          value={adminLoginEmail}
                          onChange={(e) => setAdminLoginEmail(e.target.value)}
                          placeholder="admin@project.app"
                          className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const matched = bundle?.adminUsers.find(
                              (u) =>
                                u.email.toLowerCase() === adminLoginEmail.trim().toLowerCase() &&
                                u.status === 'active',
                            );
                            setAdminLoginStatus(
                              matched
                                ? `Authorized as ${matched.role} (${matched.permissionsJson.join(', ')})`
                                : 'No active project admin matches that email in this project.',
                            );
                          }}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                        >
                          Verify Admin Access
                        </button>
                        {adminLoginStatus && (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                            {adminLoginStatus}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                      <div className="text-xs font-semibold text-slate-800">
                        Enabled Modules & Roles
                      </div>
                      <div className="space-y-2 text-xs">
                        <div>
                          <span className="text-slate-500">Roles: </span>
                          <span className="font-medium text-slate-800">
                            {project.adminConfigJson.roles.join(' · ')}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">Modules: </span>
                          <span className="font-medium text-slate-800">
                            {project.adminConfigJson.modules.join(' · ')}
                          </span>
                        </div>
                      </div>
                      <label className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-700">
                        <span>Auto-Admin Console Enabled</span>
                        <input
                          type="checkbox"
                          checked={project.adminConfigJson.enabled}
                          onChange={(e) =>
                            onUpdateAdminSettings({
                              ...project.adminConfigJson,
                              enabled: e.target.checked,
                            })
                          }
                          className="h-4 w-4 accent-violet-600"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {adminSubTab === 'users' && (
                <div className="space-y-4">
                  <form
                    onSubmit={handleAddAdminSubmit}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-2"
                  >
                    <input
                      type="text"
                      value={newAdminName}
                      onChange={(e) => setNewAdminName(e.target.value)}
                      placeholder="Full name"
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                    />
                    <input
                      type="email"
                      value={newAdminEmail}
                      onChange={(e) => setNewAdminEmail(e.target.value)}
                      placeholder="user@company.com"
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                    />
                    <select
                      value={newAdminRole}
                      onChange={(e) => setNewAdminRole(e.target.value)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                    >
                      {project.adminConfigJson.roles.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg rox-accent-btn px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>Add User</span>
                    </button>
                  </form>

                  <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Member</th>
                          <th className="px-4 py-2.5 font-medium">Role</th>
                          <th className="px-4 py-2.5 font-medium">Status</th>
                          <th className="px-4 py-2.5 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bundle?.adminUsers.map((u) => (
                          <tr key={u.id}>
                            <td className="px-4 py-2.5">
                              <div className="font-medium text-slate-900">{u.name}</div>
                              <div className="text-[11px] text-slate-500">{u.email}</div>
                            </td>
                            <td className="px-4 py-2.5">
                              <select
                                value={u.role}
                                onChange={(e) => onUpdateAdminUserRole(u.id, e.target.value)}
                                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800"
                              >
                                {project.adminConfigJson.roles.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium ${
                                  u.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                {u.status}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleAdminUserStatus(
                                    u.id,
                                    u.status === 'active' ? 'suspended' : 'active',
                                  )
                                }
                                className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                              >
                                {u.status === 'active' ? 'Suspend' : 'Activate'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {adminSubTab === 'records' && (
                <div className="space-y-4">
                  <form
                    onSubmit={handleAddRecordSubmit}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2"
                  >
                    <input
                      type="text"
                      value={newCollection}
                      onChange={(e) => setNewCollection(e.target.value)}
                      placeholder="Collection (e.g. Orders, Posts)"
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newRecordTitle}
                      onChange={(e) => setNewRecordTitle(e.target.value)}
                      placeholder="Record title..."
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-lg rox-accent-btn px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Add Isolated Record
                    </button>
                  </form>

                  <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                    {bundle?.adminRecords.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500">
                        No records in this project&apos;s admin database yet.
                      </div>
                    ) : (
                      bundle?.adminRecords.map((rec) => (
                        <div
                          key={rec.id}
                          className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <span className="font-mono text-[11px] text-violet-700 mr-2">
                              [{rec.collectionName}]
                            </span>
                            <span className="font-medium text-slate-900">{rec.title}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteAdminRecord(rec.id)}
                            className="text-slate-400 hover:text-rose-600 p-1"
                            aria-label={`Delete ${rec.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {adminSubTab === 'security' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                    <div className="text-xs font-semibold text-slate-900">
                      Project Security Policy
                    </div>
                    <label className="flex items-center justify-between text-xs text-slate-700">
                      <span>Require 2FA for Admin Login</span>
                      <input
                        type="checkbox"
                        checked={project.adminConfigJson.securityPolicy.require2fa}
                        onChange={(e) =>
                          onUpdateAdminSettings({
                            ...project.adminConfigJson,
                            securityPolicy: {
                              ...project.adminConfigJson.securityPolicy,
                              require2fa: e.target.checked,
                            },
                          })
                        }
                        className="h-4 w-4 accent-violet-600"
                      />
                    </label>
                    <label className="flex items-center justify-between text-xs text-slate-700">
                      <span>Enable Activity Audit Trail</span>
                      <input
                        type="checkbox"
                        checked={project.adminConfigJson.securityPolicy.auditTrailEnabled}
                        onChange={(e) =>
                          onUpdateAdminSettings({
                            ...project.adminConfigJson,
                            securityPolicy: {
                              ...project.adminConfigJson.securityPolicy,
                              auditTrailEnabled: e.target.checked,
                            },
                          })
                        }
                        className="h-4 w-4 accent-violet-600"
                      />
                    </label>
                    <label className="flex items-center justify-between text-xs text-slate-700">
                      <span>Restrict Admin to IP Allowlist</span>
                      <input
                        type="checkbox"
                        checked={project.adminConfigJson.securityPolicy.ipAllowlistOnly}
                        onChange={(e) =>
                          onUpdateAdminSettings({
                            ...project.adminConfigJson,
                            securityPolicy: {
                              ...project.adminConfigJson.securityPolicy,
                              ipAllowlistOnly: e.target.checked,
                            },
                          })
                        }
                        className="h-4 w-4 accent-violet-600"
                      />
                    </label>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-900">
                      Project Activity Logs
                    </div>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {bundle?.auditLogs.slice(0, 10).map((log) => (
                        <div
                          key={log.id}
                          className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="font-mono font-semibold text-slate-800">{log.action}</div>
                          <div className="text-slate-600">{log.details}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Database Schema Editor */
            <div className="flex-1 flex flex-col min-h-0 bg-white">
              <div className="border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-800 mr-1">
                    PostgreSQL Schema:
                  </span>
                  {detectedTables.length === 0 ? (
                    <span className="text-xs text-slate-500">No tables detected</span>
                  ) : (
                    detectedTables.map((table) => (
                      <span
                        key={table}
                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700"
                      >
                        {table}
                      </span>
                    ))
                  )}
                </div>

                <button
                  type="button"
                  onClick={onCreateBackup}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Database className="h-3.5 w-3.5 text-blue-600" />
                  <span>Create Backup Snapshot</span>
                </button>
              </div>
              <textarea
                aria-label="PostgreSQL schema SQL editor"
                value={draftSchemaSql}
                onChange={(e) => onUpdateSchemaSql(e.target.value)}
                spellCheck={false}
                className="flex-1 w-full resize-none border-0 bg-white p-4 font-mono text-xs leading-6 text-slate-900 focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Diagnostics & Build Strip */}
      <div className="shrink-0 border-t border-slate-200 bg-slate-50/80">
        <div className="h-9 px-3 sm:px-4 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => setShowDiagnostics((v) => !v)}
            className="inline-flex items-center gap-2 text-slate-700 hover:text-slate-900"
          >
            {errorDiagnostics.length === 0 ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
            )}
            <span className="font-medium">
              {errorDiagnostics.length === 0
                ? 'Build Check Clean (0 errors)'
                : `${errorDiagnostics.length} Build Error(s) Detected`}
            </span>
            {latestDeployment?.deployUrl && (
              <span className="hidden sm:inline font-mono text-[11px] text-slate-500">
                · Live: {latestDeployment.deployUrl}
              </span>
            )}
            {showDiagnostics ? (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>

          {errorDiagnostics.length > 0 && (
            <button
              type="button"
              disabled={busyAi}
              onClick={() =>
                onRepairWithAi(
                  errorDiagnostics.map((d) => `${d.file}:${d.line} - ${d.message}`).join('\n'),
                )
              }
              className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              <Wrench className="h-3 w-3" />
              <span>Auto-Repair with AI</span>
            </button>
          )}
        </div>

        {showDiagnostics && (
          <div className="border-t border-slate-200 bg-white px-4 py-2.5 max-h-36 overflow-y-auto space-y-1.5 text-xs">
            {diagnostics.length === 0 ? (
              <div className="text-emerald-700">
                All files parsed cleanly with valid entry point and balanced syntax.
              </div>
            ) : (
              diagnostics.map((d, idx) => (
                <div
                  key={`${d.file}-${idx}`}
                  className={`font-mono text-[11px] ${
                    d.severity === 'error' ? 'text-rose-700' : 'text-amber-700'
                  }`}
                >
                  [{d.severity.toUpperCase()}] {d.file}:{d.line} — {d.message}
                </div>
              ))
            )}
            {latestDeployment?.buildLogs && (
              <pre className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[10px] text-slate-600 whitespace-pre-wrap">
                {latestDeployment.buildLogs}
              </pre>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
