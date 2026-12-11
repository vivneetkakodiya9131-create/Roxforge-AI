import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Code2, FolderOpen, LayoutTemplate, Loader2, Search, Sparkles, X } from 'lucide-react';
import type {
  AiProviderItem,
  GithubConnectionStatus,
  ProjectAdminConfig,
  ProjectDetailsBundle,
  ProjectFile,
  ProjectRecord,
  TemplateItem,
  UsageLog,
} from './types/roxforge.ts';
import { SidebarNav, type SidebarTab } from './components/workspace/SidebarNav.tsx';
import { TopToolbar } from './components/workspace/TopToolbar.tsx';
import { HomeScreen } from './components/workspace/HomeScreen.tsx';
import { AiAssistantPanel } from './components/workspace/AiAssistantPanel.tsx';
import { DevWorkspacePanel } from './components/workspace/DevWorkspacePanel.tsx';
import {
  ConnectorsMarketplaceView,
  ProjectsLibraryView,
  WorkspaceSettingsView,
} from './components/workspace/LibraryViews.tsx';
import { TemplatesMarketplaceView } from './components/workspace/TemplatesMarketplaceView.tsx';
import { GithubSyncModal } from './components/workspace/GithubSyncModal.tsx';
import { ShareModal } from './components/workspace/SettingsModal.tsx';
import { exportProjectAsZip } from './utils/zipExport.ts';

interface WorkspaceBootstrapResponse {
  owner: {
    id: number;
    displayName: string | null;
    email: string;
    planId: string;
  };
  providers: AiProviderItem[];
  projects: ProjectRecord[];
  templates: TemplateItem[];
  activeBundle: ProjectDetailsBundle | null;
  githubStatus?: GithubConnectionStatus;
  usageSummary: {
    totalTokensUsed: number;
    monthlyLimit: number;
    recentLogs: UsageLog[];
  };
}

const DEFAULT_GITHUB_STATUS: GithubConnectionStatus = {
  connected: false,
  oauthConfigured: false,
  authMethod: null,
  username: null,
  displayName: null,
  avatarUrl: null,
  scopes: [],
  tokenHint: null,
  connectedAt: null,
};

async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  const resp = await fetch(url, { ...init, headers });
  const text = await resp.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }
  if (!resp.ok) {
    throw new Error(String(parsed['error'] ?? `Request failed (${resp.status})`));
  }
  return parsed as T;
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<SidebarTab>('home');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [activeBundle, setActiveBundle] = useState<ProjectDetailsBundle | null>(null);
  const [providers, setProviders] = useState<AiProviderItem[]>([]);
  const [usageLogs, setUsageLogs] = useState<UsageLog[]>([]);
  const [usageTotalTokens, setUsageTotalTokens] = useState(0);
  const [monthlyTokenLimit, setMonthlyTokenLimit] = useState(500000);

  // Local Workspace Editor Draft State
  const [activeFilePath, setActiveFilePath] = useState('index.html');
  const [draftFiles, setDraftFiles] = useState<ProjectFile[]>([]);
  const [draftSchemaSql, setDraftSchemaSql] = useState('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [previewSignal, setPreviewSignal] = useState(0);

  // Mobile Two-Panel Switcher (< lg)
  const [mobilePane, setMobilePane] = useState<'assistant' | 'workspace'>('workspace');
  const [shareOpen, setShareOpen] = useState(false);
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [githubStatus, setGithubStatus] = useState<GithubConnectionStatus>(DEFAULT_GITHUB_STATUS);
  const [busyAi, setBusyAi] = useState(false);
  const [savingWorkspace, setSavingWorkspace] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [remixing, setRemixing] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Private Owner-Only Super Admin Bearer Token (React memory only)
  const [superAdminToken, setSuperAdminToken] = useState<string | null>(null);

  const showNotice = useCallback((kind: 'ok' | 'err', text: string) => {
    setNotice({ kind, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const applyBundle = useCallback((bundle: ProjectDetailsBundle | null) => {
    setActiveBundle(bundle);
    if (!bundle) {
      setDraftFiles([]);
      setDraftSchemaSql('');
      setHasUnsavedChanges(false);
      return;
    }
    const files = bundle.project.filesJson ?? [];
    setDraftFiles(files);
    setDraftSchemaSql(bundle.project.dbSchemaSql ?? '');
    setHasUnsavedChanges(false);
    setActiveFilePath((prev) =>
      files.some((f) => f.path === prev) ? prev : files[0]?.path ?? 'index.html',
    );
  }, []);

  const refreshGithubStatus = useCallback(async () => {
    try {
      const res = await apiJson<{ status: GithubConnectionStatus }>('/api/github/status');
      setGithubStatus(res.status);
    } catch {
      // ignore transient status errors
    }
  }, []);

  const loadWorkspaceBootstrap = useCallback(async () => {
    try {
      const data = await apiJson<WorkspaceBootstrapResponse>('/api/workspace/bootstrap');
      setProviders(data.providers);
      setProjects(data.projects);
      setTemplates(data.templates ?? []);
      setUsageLogs(data.usageSummary.recentLogs);
      setUsageTotalTokens(data.usageSummary.totalTokensUsed);
      setMonthlyTokenLimit(data.usageSummary.monthlyLimit);
      if (data.githubStatus) {
        setGithubStatus(data.githubStatus);
      }
      applyBundle(data.activeBundle);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to load workspace.');
    } finally {
      setLoading(false);
    }
  }, [applyBundle, showNotice]);

  useEffect(() => {
    void loadWorkspaceBootstrap();
  }, [loadWorkspaceBootstrap]);

  const refreshBootstrap = useCallback(async () => {
    const data = await apiJson<WorkspaceBootstrapResponse>('/api/workspace/bootstrap');
    setProviders(data.providers);
    setProjects(data.projects);
    setTemplates(data.templates ?? []);
    setUsageLogs(data.usageSummary.recentLogs);
    setUsageTotalTokens(data.usageSummary.totalTokensUsed);
    if (data.githubStatus) {
      setGithubStatus(data.githubStatus);
    }
  }, []);

  const handleOpenProject = async (projectId: number) => {
    try {
      const bundle = await apiJson<ProjectDetailsBundle>(`/api/projects/${projectId}`);
      applyBundle(bundle);
      setActiveTab('workspace');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to open project.');
    }
  };

  const handleCreateNewProject = async (name: string) => {
    try {
      const bundle = await apiJson<ProjectDetailsBundle>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({ name, appType: 'saas', hasAutoAdmin: true }),
      });
      setProjects((prev) => [bundle.project, ...prev]);
      applyBundle(bundle);
      setActiveTab('workspace');
      showNotice('ok', `Created project "${bundle.project.name}".`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to create project.');
    }
  };

  const handleUseTemplate = async (templateId: number, customName?: string) => {
    try {
      const bundle = await apiJson<ProjectDetailsBundle>('/api/projects', {
        method: 'POST',
        body: JSON.stringify({ templateId, name: customName }),
      });
      setProjects((prev) => [bundle.project, ...prev]);
      applyBundle(bundle);
      setActiveTab('workspace');
      showNotice('ok', `Cloned template into "${bundle.project.name}".`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to create from template.');
    }
  };

  const handleDeleteProject = async (projectId: number) => {
    try {
      await apiJson(`/api/projects/${projectId}`, { method: 'DELETE' });
      const remaining = projects.filter((p) => p.id !== projectId);
      setProjects(remaining);
      if (activeBundle?.project.id === projectId) {
        if (remaining.length > 0) {
          const next = await apiJson<ProjectDetailsBundle>(`/api/projects/${remaining[0].id}`);
          applyBundle(next);
        } else {
          applyBundle(null);
          setActiveTab('home');
        }
      }
      showNotice('ok', 'Deleted project.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to delete project.');
    }
  };

  const handleRenameProject = async (projectId: number, nextName: string) => {
    try {
      const bundle = await apiJson<ProjectDetailsBundle>(`/api/projects/${projectId}/rename`, {
        method: 'PATCH',
        body: JSON.stringify({ name: nextName }),
      });
      setProjects((prev) => prev.map((p) => (p.id === bundle.project.id ? bundle.project : p)));
      applyBundle(bundle);
      showNotice('ok', `Renamed project to "${bundle.project.name}".`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to rename project.');
    }
  };

  const handleRemixProject = async (targetId?: number) => {
    const projectId = targetId ?? activeBundle?.project.id;
    if (!projectId) return;
    setRemixing(true);
    try {
      const bundle = await apiJson<ProjectDetailsBundle>(
        `/api/projects/${projectId}/remix`,
        { method: 'POST' },
      );
      setProjects((prev) => [bundle.project, ...prev]);
      applyBundle(bundle);
      setActiveTab('workspace');
      showNotice('ok', `Created remix "${bundle.project.name}".`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to remix project.');
    } finally {
      setRemixing(false);
    }
  };

  const handlePublishProject = async () => {
    if (!activeBundle) return;
    setPublishing(true);
    try {
      if (hasUnsavedChanges) {
        await apiJson<ProjectDetailsBundle>(
          `/api/projects/${activeBundle.project.id}/files`,
          {
            method: 'POST',
            body: JSON.stringify({
              files: draftFiles,
              dbSchemaSql: draftSchemaSql,
              summary: 'Pre-publish workspace save',
            }),
          },
        );
      }
      const res = await apiJson<ProjectDetailsBundle & { deployment: { deployUrl?: string } }>(
        `/api/projects/${activeBundle.project.id}/deploy`,
        {
          method: 'POST',
          body: JSON.stringify({ environment: 'production' }),
        },
      );
      applyBundle(res);
      setProjects((prev) => prev.map((p) => (p.id === res.project.id ? res.project : p)));
      showNotice('ok', `Published live at ${res.deployment?.deployUrl ?? 'production'}.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Publish failed verification.');
    } finally {
      setPublishing(false);
    }
  };

  const handleExecuteAiBuild = async (params: {
    prompt: string;
    mode: 'create' | 'modify' | 'repair';
    providerId?: number;
    forceNew?: boolean;
    uploadedFiles?: ProjectFile[];
    imageAttachment?: { mimeType: string; dataBase64: string };
  }) => {
    setBusyAi(true);
    try {
      const targetProjectId =
        params.forceNew || params.mode === 'create' ? undefined : activeBundle?.project.id;
      const result = await apiJson<
        ProjectDetailsBundle & {
          aiMeta?: {
            modelUsed?: string;
            usedFallback?: boolean;
            githubAutoSync?: { synced: boolean; commitSha?: string; error?: string } | null;
          };
        }
      >('/api/ai/generate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: params.prompt,
          mode: params.mode,
          projectId: targetProjectId,
          providerId: params.providerId,
          uploadedFiles: params.uploadedFiles,
          imageAttachment: params.imageAttachment,
        }),
      });
      applyBundle(result);
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === result.project.id);
        return exists
          ? prev.map((p) => (p.id === result.project.id ? result.project : p))
          : [result.project, ...prev];
      });
      setActiveTab('workspace');
      setMobilePane('workspace');
      setPreviewSignal((s) => s + 1);
      await refreshBootstrap();
      const autoNote = result.aiMeta?.githubAutoSync?.synced
        ? ` · Auto-committed (${result.aiMeta.githubAutoSync.commitSha?.slice(0, 7)})`
        : '';
      showNotice(
        'ok',
        `Built "${result.project.name}" (v${result.project.activeVersion}) via ${result.aiMeta?.modelUsed ?? 'AI'}${autoNote}.`,
      );
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'AI build failed.');
    } finally {
      setBusyAi(false);
    }
  };

  const handleRollbackVersion = async (versionId: number) => {
    if (!activeBundle) return;
    try {
      const bundle = await apiJson<ProjectDetailsBundle>(
        `/api/projects/${activeBundle.project.id}/rollback`,
        {
          method: 'POST',
          body: JSON.stringify({ versionId }),
        },
      );
      applyBundle(bundle);
      setPreviewSignal((s) => s + 1);
      showNotice('ok', `Restored snapshot into v${bundle.project.activeVersion}.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to rollback snapshot.');
    }
  };

  const handleSaveWorkspace = async () => {
    if (!activeBundle) return;
    setSavingWorkspace(true);
    try {
      const bundle = await apiJson<ProjectDetailsBundle>(
        `/api/projects/${activeBundle.project.id}/files`,
        {
          method: 'POST',
          body: JSON.stringify({
            files: draftFiles,
            dbSchemaSql: draftSchemaSql,
            summary: 'Manual code & schema save',
          }),
        },
      );
      applyBundle(bundle);
      setProjects((prev) => prev.map((p) => (p.id === bundle.project.id ? bundle.project : p)));
      showNotice('ok', `Saved workspace snapshot v${bundle.project.activeVersion}.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to save workspace.');
    } finally {
      setSavingWorkspace(false);
    }
  };

  const handleCreateBackup = async () => {
    if (!activeBundle) return;
    try {
      const res = await apiJson<{ versionNumber: number }>(
        `/api/database/backup/${activeBundle.project.id}`,
        { method: 'POST' },
      );
      await handleOpenProject(activeBundle.project.id);
      showNotice('ok', `PostgreSQL backup snapshot v${res.versionNumber} saved.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to create backup.');
    }
  };

  const handleAddAdminUser = async (payload: {
    name: string;
    email: string;
    role: string;
  }) => {
    if (!activeBundle) return;
    try {
      await apiJson(`/api/projects/${activeBundle.project.id}/admin/users`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await handleOpenProject(activeBundle.project.id);
      showNotice('ok', `Added ${payload.email} to project admin console.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to add admin user.');
    }
  };

  const handleToggleAdminUserStatus = async (adminUserId: number, nextStatus: string) => {
    if (!activeBundle) return;
    try {
      await apiJson(`/api/projects/${activeBundle.project.id}/admin/users/${adminUserId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await handleOpenProject(activeBundle.project.id);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to update admin status.');
    }
  };

  const handleUpdateAdminUserRole = async (adminUserId: number, nextRole: string) => {
    if (!activeBundle) return;
    try {
      await apiJson(`/api/projects/${activeBundle.project.id}/admin/users/${adminUserId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      await handleOpenProject(activeBundle.project.id);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to update admin role.');
    }
  };

  const handleCreateAdminRecord = async (payload: {
    collectionName: string;
    title: string;
    status: string;
  }) => {
    if (!activeBundle) return;
    try {
      await apiJson(`/api/projects/${activeBundle.project.id}/admin/records`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await handleOpenProject(activeBundle.project.id);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to create record.');
    }
  };

  const handleDeleteAdminRecord = async (recordId: number) => {
    if (!activeBundle) return;
    try {
      await apiJson(`/api/projects/${activeBundle.project.id}/admin/records/${recordId}`, {
        method: 'DELETE',
      });
      await handleOpenProject(activeBundle.project.id);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to delete record.');
    }
  };

  const handleUpdateAdminSettings = async (adminConfig: ProjectAdminConfig) => {
    if (!activeBundle) return;
    try {
      await apiJson(`/api/projects/${activeBundle.project.id}/admin/settings`, {
        method: 'PATCH',
        body: JSON.stringify({ adminConfig }),
      });
      await handleOpenProject(activeBundle.project.id);
      showNotice('ok', 'Updated isolated project admin settings.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to update admin policy.');
    }
  };

  const handleAddProvider = async (payload: {
    providerType: string;
    label: string;
    modelName: string;
    baseUrl?: string;
    apiKey?: string;
    isDefault: boolean;
  }) => {
    try {
      await apiJson('/api/providers', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshBootstrap();
      showNotice('ok', `Encrypted & saved provider "${payload.label}".`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to add provider.');
    }
  };

  const handleUpdateProvider = async (
    providerId: number,
    payload: {
      label?: string;
      modelName?: string;
      baseUrl?: string;
      apiKey?: string;
      isDefault?: boolean;
      isFallback?: boolean;
    },
  ) => {
    try {
      await apiJson(`/api/providers/${providerId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await refreshBootstrap();
      showNotice('ok', 'Updated AI provider configuration.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to update provider.');
    }
  };

  const handleDeleteProvider = async (providerId: number) => {
    try {
      await apiJson(`/api/providers/${providerId}`, { method: 'DELETE' });
      await refreshBootstrap();
      showNotice('ok', 'Removed AI provider.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to delete provider.');
    }
  };

  const handleTestProvider = async (providerId: number) => {
    try {
      const res = await apiJson<{ ok: boolean; message: string }>(
        `/api/providers/${providerId}/test`,
        { method: 'POST' },
      );
      await refreshBootstrap();
      showNotice(res.ok ? 'ok' : 'err', res.message);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Connection test failed.');
    }
  };

  const handleSaveProjectConfig = async (payload: {
    customDomain?: string;
    newEnvKey?: string;
    newEnvValue?: string;
    scope?: 'production' | 'preview' | 'all';
  }) => {
    if (!activeBundle) return;
    try {
      const bundle = await apiJson<ProjectDetailsBundle>(
        `/api/projects/${activeBundle.project.id}/config`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      applyBundle(bundle);
      showNotice('ok', 'Saved project domain and encrypted environment settings.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to save config.');
    }
  };

  const handleConnectGithub = async (repo: string, branch: string) => {
    if (!activeBundle) return;
    try {
      const bundle = await apiJson<ProjectDetailsBundle>(
        `/api/projects/${activeBundle.project.id}/github`,
        {
          method: 'POST',
          body: JSON.stringify({ githubRepo: repo, githubBranch: branch }),
        },
      );
      applyBundle(bundle);
      showNotice('ok', `Connected GitHub repository ${repo}.`);
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to connect GitHub.');
    }
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return {
      projects: projects
        .filter((p) => !q || p.name.toLowerCase().includes(q) || p.appType.toLowerCase().includes(q))
        .slice(0, 5),
      templates: templates
        .filter((t) => !q || t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q))
        .slice(0, 4),
    };
  }, [projects, templates, searchQuery]);

  if (loading) {
    return (
      <div className="h-screen w-screen bg-white flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="h-6 w-6 animate-spin text-violet-600" />
        <span className="text-xs font-medium">Opening ROXFORGE AI...</span>
      </div>
    );
  }

  const inWorkspace = activeTab === 'workspace' && Boolean(activeBundle);

  return (
    <div className="h-screen w-screen flex bg-white text-slate-900 overflow-hidden">
      {/* Left Sidebar (New App, My Projects, Templates, API Manager, Settings) */}
      <SidebarNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        projectCount={projects.length}
        hasActiveProject={Boolean(activeBundle)}
      />

      {/* Main Column: Top Bar + Center View */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-white">
        <TopToolbar
          inWorkspace={inWorkspace}
          activeProject={activeBundle?.project ?? null}
          hasUnsavedChanges={hasUnsavedChanges}
          githubConnected={githubStatus.connected}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          onOpenSearchPalette={() => setSearchOpen(true)}
          onRenameProject={handleRenameProject}
          onSaveProject={handleSaveWorkspace}
          onRunPreview={() => setPreviewSignal((s) => s + 1)}
          onRemixProject={() => handleRemixProject()}
          onOpenGithub={() => setGithubModalOpen(true)}
          onOpenShare={() => setShareOpen(true)}
          onPublishProject={handlePublishProject}
          onExportZip={async () => {
            if (!activeBundle) return;
            const summary = await exportProjectAsZip({
              ...activeBundle.project,
              filesJson: draftFiles,
              dbSchemaSql: draftSchemaSql,
            });
            showNotice(
              'ok',
              `Exported ${summary.filename} (${summary.fileCount} files, ${(summary.totalBytes / 1024).toFixed(1)} KB).`,
            );
          }}
          saving={savingWorkspace}
          publishing={publishing}
          remixing={remixing}
        />

        {/* Inline Status Notice */}
        {notice && (
          <div
            role="status"
            className={`shrink-0 px-4 py-2 text-xs flex items-center justify-between border-b ${
              notice.kind === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
              className="p-0.5 hover:opacity-70"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Active Page / Workspace View */}
        {activeTab === 'home' && (
          <HomeScreen
            providers={providers}
            projects={projects}
            busyAi={busyAi}
            onGenerateApp={async (params) => {
              await handleExecuteAiBuild({
                prompt: params.prompt,
                mode: 'create',
                providerId: params.providerId,
                forceNew: true,
                uploadedFiles: params.uploadedFiles,
                imageAttachment: params.imageAttachment,
              });
            }}
            onOpenProject={handleOpenProject}
            onViewAllProjects={() => setActiveTab('projects')}
          />
        )}

        {activeTab === 'projects' && (
          <ProjectsLibraryView
            projects={projects}
            onOpenProject={handleOpenProject}
            onCreateNewProject={handleCreateNewProject}
            onRemixProject={(id) => handleRemixProject(id)}
            onDeleteProject={handleDeleteProject}
          />
        )}

        {activeTab === 'templates' && (
          <TemplatesMarketplaceView
            templates={templates}
            onCloneTemplate={handleUseTemplate}
          />
        )}

        {activeTab === 'connectors' && (
          <ConnectorsMarketplaceView
            providers={providers}
            usageLogs={usageLogs}
            usageTotalTokens={usageTotalTokens}
            monthlyTokenLimit={monthlyTokenLimit}
            onAddProvider={handleAddProvider}
            onUpdateProvider={handleUpdateProvider}
            onDeleteProvider={handleDeleteProvider}
            onTestProvider={handleTestProvider}
          />
        )}

        {activeTab === 'settings' && (
          <WorkspaceSettingsView
            activeBundle={activeBundle}
            githubStatus={githubStatus}
            onOpenGithubModal={() => setGithubModalOpen(true)}
            onSaveProjectConfig={handleSaveProjectConfig}
            onConnectGithub={handleConnectGithub}
            onUpdateProvider={handleUpdateProvider}
            onOpenProject={handleOpenProject}
            onRefreshBootstrap={refreshBootstrap}
            superAdminToken={superAdminToken}
            onSetSuperAdminToken={setSuperAdminToken}
          />
        )}

        {activeTab === 'workspace' && activeBundle && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-white">
            {/* Mobile Pane Switcher (< lg) */}
            <div className="lg:hidden shrink-0 border-b border-slate-200 bg-slate-50 px-3 py-1.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMobilePane('assistant')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                  mobilePane === 'assistant'
                    ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-violet-600" />
                <span>AI Assistant</span>
              </button>
              <button
                type="button"
                onClick={() => setMobilePane('workspace')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                  mobilePane === 'workspace'
                    ? 'bg-white text-slate-900 border border-slate-200 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                <Code2 className="h-3.5 w-3.5 text-blue-600" />
                <span>Workspace</span>
              </button>
            </div>

            <main className="flex-1 flex min-h-0 overflow-hidden bg-white">
              <div
                className={`${
                  mobilePane === 'assistant' ? 'flex w-full' : 'hidden'
                } lg:flex lg:w-[36%] lg:min-w-[330px] lg:max-w-[440px] flex-col min-h-0`}
              >
                <AiAssistantPanel
                  bundle={activeBundle}
                  providers={providers}
                  busyAi={busyAi}
                  onExecuteAiBuild={handleExecuteAiBuild}
                  onRollbackVersion={handleRollbackVersion}
                  onOpenApiSettings={() => setActiveTab('connectors')}
                />
              </div>

              <div
                className={`${
                  mobilePane === 'workspace' ? 'flex w-full' : 'hidden'
                } lg:flex flex-1 min-w-0 min-h-0 flex-col`}
              >
                <DevWorkspacePanel
                  bundle={activeBundle}
                  activeFilePath={activeFilePath}
                  onSelectFile={setActiveFilePath}
                  draftFiles={draftFiles}
                  draftSchemaSql={draftSchemaSql}
                  hasUnsavedChanges={hasUnsavedChanges}
                  onUpdateFileContent={(path, content) => {
                    setDraftFiles((prev) =>
                      prev.map((f) => (f.path === path ? { ...f, content } : f)),
                    );
                    setHasUnsavedChanges(true);
                  }}
                  onCreateFile={(path) => {
                    setDraftFiles((prev) => {
                      if (prev.some((f) => f.path === path)) return prev;
                      const ext = path.split('.').pop() || 'txt';
                      return [...prev, { path, language: ext, content: '' }];
                    });
                    setActiveFilePath(path);
                    setHasUnsavedChanges(true);
                  }}
                  onDeleteFile={(path) => {
                    setDraftFiles((prev) => prev.filter((f) => f.path !== path));
                    if (activeFilePath === path) {
                      setActiveFilePath('index.html');
                    }
                    setHasUnsavedChanges(true);
                  }}
                  onUpdateSchemaSql={(sql) => {
                    setDraftSchemaSql(sql);
                    setHasUnsavedChanges(true);
                  }}
                  onSaveWorkspace={handleSaveWorkspace}
                  onCreateBackup={handleCreateBackup}
                  onAddAdminUser={handleAddAdminUser}
                  onToggleAdminUserStatus={handleToggleAdminUserStatus}
                  onUpdateAdminUserRole={handleUpdateAdminUserRole}
                  onCreateAdminRecord={handleCreateAdminRecord}
                  onDeleteAdminRecord={handleDeleteAdminRecord}
                  onUpdateAdminSettings={handleUpdateAdminSettings}
                  onRepairWithAi={async (errorSummary) => {
                    await handleExecuteAiBuild({
                      prompt: `Repair these build errors cleanly while preserving functionality:\n${errorSummary}`,
                      mode: 'repair',
                    });
                  }}
                  savingWorkspace={savingWorkspace}
                  busyAi={busyAi}
                  previewSignal={previewSignal}
                />
              </div>
            </main>
          </div>
        )}
      </div>

      {/* Ctrl+K Quick Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-slate-900/30 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Quick Search"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Jump to project or template..."
                className="flex-1 text-xs text-slate-900 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Close quick search"
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-3 space-y-3 text-xs">
              {searchResults.projects.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Projects
                  </div>
                  {searchResults.projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        void handleOpenProject(p.id);
                      }}
                      className="w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-left hover:bg-slate-50"
                    >
                      <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                        <FolderOpen className="h-3.5 w-3.5 text-violet-600" />
                        <span>{p.name}</span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">v{p.activeVersion}</span>
                    </button>
                  ))}
                </div>
              )}

              {searchResults.templates.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Templates
                  </div>
                  {searchResults.templates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        void handleUseTemplate(t.id);
                      }}
                      className="w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-left hover:bg-slate-50"
                    >
                      <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                        <LayoutTemplate className="h-3.5 w-3.5 text-blue-600" />
                        <span>{t.title}</span>
                      </span>
                      <span className="text-[11px] text-slate-400">{t.category}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ShareModal
        open={shareOpen}
        bundle={activeBundle}
        onClose={() => setShareOpen(false)}
        onPublishProject={handlePublishProject}
        publishing={publishing}
      />

      <GithubSyncModal
        open={githubModalOpen}
        onClose={() => setGithubModalOpen(false)}
        githubStatus={githubStatus}
        activeBundle={activeBundle}
        draftFiles={draftFiles}
        draftSchemaSql={draftSchemaSql}
        hasUnsavedChanges={hasUnsavedChanges}
        onSaveProjectBeforePush={handleSaveWorkspace}
        onRefreshGithubStatus={refreshGithubStatus}
        onApplyBundle={(bundle, addToList) => {
          applyBundle(bundle);
          if (addToList) {
            setProjects((prev) => [bundle.project, ...prev]);
            setActiveTab('workspace');
          } else {
            setProjects((prev) =>
              prev.map((p) => (p.id === bundle.project.id ? bundle.project : p)),
            );
          }
        }}
        onNotify={showNotice}
      />
    </div>
  );
}
