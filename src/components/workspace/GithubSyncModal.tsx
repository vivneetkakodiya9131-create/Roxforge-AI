import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import type {
  GithubConnectionStatus,
  GithubRepoItem,
  ProjectDetailsBundle,
  ProjectFile,
} from '../../types/roxforge.ts';
import { exportProjectAsZip } from '../../utils/zipExport.ts';
import { slugifyProjectName } from '../../utils/forgeLogic.ts';

interface GithubSyncModalProps {
  open: boolean;
  onClose: () => void;
  githubStatus: GithubConnectionStatus;
  activeBundle: ProjectDetailsBundle | null;
  draftFiles: ProjectFile[];
  draftSchemaSql: string;
  hasUnsavedChanges: boolean;
  onSaveProjectBeforePush: () => Promise<void>;
  onRefreshGithubStatus: () => Promise<void>;
  onApplyBundle: (bundle: ProjectDetailsBundle, addToList?: boolean) => void;
  onNotify: (kind: 'ok' | 'err', text: string) => void;
}

async function ghApi<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const resp = await fetch(url, { ...init, headers });
  const text = await resp.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { error: text };
    }
  }
  if (!resp.ok) {
    throw new Error(String(json['error'] ?? `GitHub request failed (${resp.status})`));
  }
  return json as T;
}

export function GithubSyncModal({
  open,
  onClose,
  githubStatus,
  activeBundle,
  draftFiles,
  draftSchemaSql,
  hasUnsavedChanges,
  onSaveProjectBeforePush,
  onRefreshGithubStatus,
  onApplyBundle,
  onNotify,
}: GithubSyncModalProps) {
  const [sectionTab, setSectionTab] = useState<'push' | 'create' | 'pull'>('push');
  const [patInput, setPatInput] = useState('');
  const [connecting, setConnecting] = useState(false);

  const [repos, setRepos] = useState<GithubRepoItem[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);

  // Push / Sync State
  const [commitMessage, setCommitMessage] = useState('');
  const [pushing, setPushing] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Create New Repo State
  const [newRepoName, setNewRepoName] = useState('');
  const [newRepoDesc, setNewRepoDesc] = useState('');
  const [newRepoPrivate, setNewRepoPrivate] = useState(true);
  const [newRepoPushNow, setNewRepoPushNow] = useState(true);
  const [newRepoAutoCommit, setNewRepoAutoCommit] = useState(true);
  const [creatingRepo, setCreatingRepo] = useState(false);

  // Link / Pull / Import State
  const [targetRepoSlug, setTargetRepoSlug] = useState('');
  const [targetBranch, setTargetBranch] = useState('main');
  const [pullMode, setPullMode] = useState<'merge' | 'replace'>('merge');
  const [pulling, setPulling] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (activeBundle) {
      const p = activeBundle.project;
      setNewRepoName(slugifyProjectName(p.name));
      setNewRepoDesc(p.description || '');
      setTargetRepoSlug(p.githubRepo ?? '');
      setTargetBranch(p.githubBranch || 'main');
      setCommitMessage(`feat: update ${p.name} (v${p.activeVersion}) from RoxForge AI`);
    }
  }, [open, activeBundle]);

  const loadRepos = useCallback(async () => {
    if (!githubStatus.connected) {
      setRepos([]);
      return;
    }
    setLoadingRepos(true);
    try {
      const res = await ghApi<{ repos: GithubRepoItem[] }>('/api/github/repos');
      setRepos(res.repos);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Unable to load GitHub repositories.');
    } finally {
      setLoadingRepos(false);
    }
  }, [githubStatus.connected, onNotify]);

  useEffect(() => {
    if (open && githubStatus.connected) {
      void loadRepos();
    }
  }, [open, githubStatus.connected, loadRepos]);

  // Listen for OAuth popup completion
  useEffect(() => {
    if (!open) return;
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; username?: string; error?: string } | null;
      if (!data || !data.type) return;
      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        await onRefreshGithubStatus();
        onNotify(
          'ok',
          `Connected to GitHub${data.username ? ` as @${data.username}` : ''}.`,
        );
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        onNotify('err', data.error || 'GitHub OAuth failed.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [open, onNotify, onRefreshGithubStatus]);

  if (!open) return null;

  const project = activeBundle?.project ?? null;

  const handleConnectOAuth = async () => {
    setConnecting(true);
    try {
      const res = await ghApi<{ url: string }>('/api/github/auth/url');
      const popup = window.open(
        res.url,
        'roxforge_github_oauth',
        'width=600,height=720,menubar=no,toolbar=no,status=no',
      );
      if (!popup) {
        onNotify('err', 'Popup was blocked. Please allow popups or connect via Personal Access Token.');
      }
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to open GitHub OAuth.');
    } finally {
      setConnecting(false);
    }
  };

  const handleConnectToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patInput.trim()) return;
    setConnecting(true);
    try {
      const res = await ghApi<{ status: GithubConnectionStatus }>('/api/github/connect-token', {
        method: 'POST',
        body: JSON.stringify({ token: patInput.trim() }),
      });
      setPatInput('');
      await onRefreshGithubStatus();
      onNotify('ok', `Connected GitHub account @${res.status.username}.`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'GitHub token validation failed.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setConnecting(true);
    try {
      await ghApi('/api/github/disconnect', { method: 'POST' });
      setRepos([]);
      await onRefreshGithubStatus();
      onNotify('ok', 'Disconnected GitHub account.');
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to disconnect GitHub.');
    } finally {
      setConnecting(false);
    }
  };

  const handleToggleAutoCommit = async (enabled: boolean) => {
    if (!project) return;
    try {
      const bundle = await ghApi<ProjectDetailsBundle>(
        `/api/projects/${project.id}/github/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({ githubAutoCommit: enabled }),
        },
      );
      onApplyBundle(bundle);
      onNotify(
        'ok',
        enabled
          ? 'Automatic commits on AI updates enabled.'
          : 'Automatic commits on AI updates disabled.',
      );
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to update auto-commit setting.');
    }
  };

  const handlePush = async () => {
    if (!project) return;
    setPushing(true);
    try {
      if (hasUnsavedChanges) {
        await onSaveProjectBeforePush();
      }
      const res = await ghApi<{
        bundle: ProjectDetailsBundle;
        pushResult: { commitSha: string; filesPushed: number; branch: string };
      }>(`/api/projects/${project.id}/github/push`, {
        method: 'POST',
        body: JSON.stringify({
          githubRepo: targetRepoSlug.trim() || project.githubRepo,
          githubBranch: targetBranch.trim() || project.githubBranch || 'main',
          commitMessage: commitMessage.trim(),
        }),
      });
      onApplyBundle(res.bundle);
      onNotify(
        'ok',
        `Pushed ${res.pushResult.filesPushed} files to ${res.bundle.project.githubRepo}@${res.pushResult.branch} (${res.pushResult.commitSha.slice(0, 7)}).`,
      );
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Push to GitHub failed.');
    } finally {
      setPushing(false);
    }
  };

  const handleSync = async () => {
    if (!project) return;
    setSyncing(true);
    try {
      if (hasUnsavedChanges) {
        await onSaveProjectBeforePush();
      }
      const res = await ghApi<{
        bundle: ProjectDetailsBundle;
        pushResult: { commitSha: string; filesPushed: number; branch: string };
      }>(`/api/projects/${project.id}/github/sync`, { method: 'POST' });
      onApplyBundle(res.bundle);
      onNotify(
        'ok',
        `Synced ${res.pushResult.filesPushed} files (${res.pushResult.commitSha.slice(0, 7)}).`,
      );
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'GitHub sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleCreateRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRepoName.trim()) return;
    setCreatingRepo(true);
    try {
      if (project && hasUnsavedChanges && newRepoPushNow) {
        await onSaveProjectBeforePush();
      }
      const res = await ghApi<{
        repo: GithubRepoItem;
        bundle: ProjectDetailsBundle | null;
        pushResult: { filesPushed: number; commitSha: string } | null;
      }>('/api/github/repos', {
        method: 'POST',
        body: JSON.stringify({
          name: newRepoName.trim(),
          description: newRepoDesc.trim(),
          isPrivate: newRepoPrivate,
          projectId: project?.id,
          pushNow: newRepoPushNow,
          autoCommit: newRepoAutoCommit,
        }),
      });
      if (res.bundle) {
        onApplyBundle(res.bundle);
      }
      await loadRepos();
      setTargetRepoSlug(res.repo.fullName);
      setSectionTab('push');
      onNotify(
        'ok',
        res.pushResult
          ? `Created ${res.repo.fullName} and pushed ${res.pushResult.filesPushed} files.`
          : `Created repository ${res.repo.fullName}.`,
      );
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to create repository.');
    } finally {
      setCreatingRepo(false);
    }
  };

  const handleLinkRepo = async () => {
    if (!project || !targetRepoSlug.trim()) return;
    setPulling(true);
    try {
      const bundle = await ghApi<ProjectDetailsBundle>(
        `/api/projects/${project.id}/github/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            githubRepo: targetRepoSlug.trim(),
            githubBranch: targetBranch.trim() || 'main',
          }),
        },
      );
      onApplyBundle(bundle);
      onNotify('ok', `Linked project to ${bundle.project.githubRepo}.`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to link repository.');
    } finally {
      setPulling(false);
    }
  };

  const handlePullIntoProject = async () => {
    if (!project || !targetRepoSlug.trim()) return;
    setPulling(true);
    try {
      const res = await ghApi<{
        bundle: ProjectDetailsBundle;
        pullResult: { filesPulled: number; repoFullName: string; branch: string };
      }>(`/api/projects/${project.id}/github/pull`, {
        method: 'POST',
        body: JSON.stringify({
          githubRepo: targetRepoSlug.trim(),
          branch: targetBranch.trim() || undefined,
          mode: pullMode,
        }),
      });
      onApplyBundle(res.bundle);
      onNotify(
        'ok',
        `Pulled ${res.pullResult.filesPulled} files from ${res.pullResult.repoFullName}@${res.pullResult.branch}.`,
      );
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to pull from GitHub.');
    } finally {
      setPulling(false);
    }
  };

  const handleImportAsNewProject = async () => {
    if (!targetRepoSlug.trim()) return;
    setPulling(true);
    try {
      const res = await ghApi<{
        bundle: ProjectDetailsBundle;
        pullMeta: { files: ProjectFile[]; repoFullName: string };
      }>('/api/github/import', {
        method: 'POST',
        body: JSON.stringify({
          repoSlug: targetRepoSlug.trim(),
          branch: targetBranch.trim() || undefined,
        }),
      });
      onApplyBundle(res.bundle, true);
      onNotify(
        'ok',
        `Imported "${res.bundle.project.name}" (${res.pullMeta.files.length} files) into workspace.`,
      );
      onClose();
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Failed to import GitHub repository.');
    } finally {
      setPulling(false);
    }
  };

  const handleExportZip = async () => {
    if (!project) return;
    setExportingZip(true);
    try {
      const summary = await exportProjectAsZip({
        ...project,
        filesJson: draftFiles,
        dbSchemaSql: draftSchemaSql,
      });
      onNotify(
        'ok',
        `Exported ${summary.filename} (${summary.fileCount} files, ${(summary.totalBytes / 1024).toFixed(1)} KB).`,
      );
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'ZIP export failed.');
    } finally {
      setExportingZip(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="GitHub Integration & Source Export"
    >
      <div className="w-full max-w-3xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="h-14 shrink-0 border-b border-slate-200 px-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <FolderGit2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                GitHub Sync &amp; Source Export
              </h2>
              <p className="text-[11px] text-slate-500">
                Push generated code, pull repositories, auto-commit AI updates, or download ZIP.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close GitHub modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* 1. Account Connection Status */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {githubStatus.connected ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        Connected as @{githubStatus.username}
                        {githubStatus.displayName &&
                        githubStatus.displayName !== githubStatus.username
                          ? ` (${githubStatus.displayName})`
                          : ''}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {githubStatus.authMethod === 'oauth' ? 'GitHub OAuth' : 'Encrypted Token'}{' '}
                        · {githubStatus.tokenHint}
                        {githubStatus.scopes.length > 0
                          ? ` · Scopes: ${githubStatus.scopes.join(', ')}`
                          : ''}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4 text-slate-500 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        GitHub Account Disconnected
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Connect via GitHub OAuth or an encrypted Personal Access Token (repo scope).
                      </div>
                    </div>
                  </>
                )}
              </div>

              {githubStatus.connected && (
                <button
                  type="button"
                  disabled={connecting}
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  <span>Disconnect</span>
                </button>
              )}
            </div>

            {!githubStatus.connected && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                  <div className="text-xs font-semibold text-slate-800">Option 1: GitHub OAuth</div>
                  <p className="text-[11px] text-slate-500">
                    {githubStatus.oauthConfigured
                      ? 'Authorize RoxForge AI securely in a GitHub OAuth popup window.'
                      : 'Requires GITHUB_CLIENT_ID & GITHUB_CLIENT_SECRET environment secrets.'}
                  </p>
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={handleConnectOAuth}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-900 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-55"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Connect GitHub OAuth</span>
                  </button>
                </div>

                <form
                  onSubmit={handleConnectToken}
                  className="rounded-xl border border-slate-200 bg-white p-3 space-y-2"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <KeyRound className="h-3.5 w-3.5 text-violet-600" />
                    <span>Option 2: Encrypted Access Token</span>
                  </div>
                  <input
                    type="password"
                    value={patInput}
                    onChange={(e) => setPatInput(e.target.value)}
                    placeholder="ghp_... or github_pat_..."
                    aria-label="GitHub Personal Access Token"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={connecting || !patInput.trim()}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg rox-accent-btn py-1.5 text-xs font-semibold text-white disabled:opacity-55"
                  >
                    {connecting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Encrypt &amp; Connect Token</span>
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* 2. Repository Sync Controls */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setSectionTab('push')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    sectionTab === 'push' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  Push &amp; Sync
                </button>
                <button
                  type="button"
                  onClick={() => setSectionTab('create')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    sectionTab === 'create' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  Create Repository
                </button>
                <button
                  type="button"
                  onClick={() => setSectionTab('pull')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    sectionTab === 'pull' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  Pull / Import Repo
                </button>
              </div>

              {project?.githubRepo && (
                <div className="flex items-center gap-2 text-[11px] font-mono text-slate-600">
                  <GitBranch className="h-3.5 w-3.5 text-violet-600" />
                  <span>
                    {project.githubRepo}@{project.githubBranch}
                  </span>
                  {project.githubLastCommitSha && (
                    <span className="inline-flex items-center gap-1 rounded bg-slate-200/70 px-1.5 py-0.5 text-slate-700">
                      <GitCommitHorizontal className="h-3 w-3" />
                      {project.githubLastCommitSha.slice(0, 7)}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="p-4 space-y-4">
              {sectionTab === 'push' && (
                <>
                  {!project ? (
                    <p className="text-xs text-slate-500">
                      Open or generate a project to push or sync its code to GitHub.
                    </p>
                  ) : (
                    <div className="space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Target Repository (owner/repo)
                          </label>
                          <input
                            type="text"
                            value={targetRepoSlug}
                            onChange={(e) => setTargetRepoSlug(e.target.value)}
                            placeholder="username/my-roxforge-app"
                            className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Branch
                          </label>
                          <input
                            type="text"
                            value={targetBranch}
                            onChange={(e) => setTargetBranch(e.target.value)}
                            placeholder="main"
                            className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Commit Message
                        </label>
                        <input
                          type="text"
                          value={commitMessage}
                          onChange={(e) => setCommitMessage(e.target.value)}
                          placeholder="feat: update application code from RoxForge AI"
                          className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                        <div>
                          <div className="text-xs font-semibold text-slate-900">
                            Automatic Commits on AI Updates
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Automatically commit &amp; push every AI modification to{' '}
                            {project.githubRepo || 'your linked repo'}.
                          </div>
                        </div>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(project.githubAutoCommit)}
                            onChange={(e) => handleToggleAutoCommit(e.target.checked)}
                            aria-label="Enable automatic commits on AI updates"
                            className="h-4 w-4 accent-violet-600"
                          />
                          <span className="text-xs font-medium text-slate-700">
                            {project.githubAutoCommit ? 'On' : 'Off'}
                          </span>
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="text-[11px] text-slate-500">
                          {project.githubLastSyncedAt
                            ? `Last synced ${new Date(project.githubLastSyncedAt).toLocaleString()}`
                            : 'Not pushed to GitHub yet.'}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={syncing || !project.githubRepo}
                            onClick={handleSync}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                            <span>Sync Changes</span>
                          </button>
                          <button
                            type="button"
                            disabled={pushing || !targetRepoSlug.trim()}
                            onClick={handlePush}
                            className="inline-flex items-center gap-1.5 rounded-lg rox-accent-btn px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-55"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <span>{pushing ? 'Pushing...' : 'Push Project Files'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {sectionTab === 'create' && (
                <form onSubmit={handleCreateRepo} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        New Repository Name
                      </label>
                      <input
                        type="text"
                        value={newRepoName}
                        onChange={(e) => setNewRepoName(e.target.value)}
                        placeholder="my-roxforge-app"
                        className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Description
                      </label>
                      <input
                        type="text"
                        value={newRepoDesc}
                        onChange={(e) => setNewRepoDesc(e.target.value)}
                        placeholder="Generated by RoxForge AI"
                        className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={newRepoPrivate}
                        onChange={(e) => setNewRepoPrivate(e.target.checked)}
                        className="h-3.5 w-3.5 accent-violet-600"
                      />
                      <span>Private repository</span>
                    </label>
                    {project && (
                      <>
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={newRepoPushNow}
                            onChange={(e) => setNewRepoPushNow(e.target.checked)}
                            className="h-3.5 w-3.5 accent-violet-600"
                          />
                          <span>Push active project immediately</span>
                        </label>
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={newRepoAutoCommit}
                            onChange={(e) => setNewRepoAutoCommit(e.target.checked)}
                            className="h-3.5 w-3.5 accent-violet-600"
                          />
                          <span>Auto-commit AI updates</span>
                        </label>
                      </>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={creatingRepo || !newRepoName.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg rox-accent-btn px-4 py-2 text-xs font-semibold text-white disabled:opacity-55"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>
                        {creatingRepo
                          ? 'Creating...'
                          : project && newRepoPushNow
                            ? 'Create Repo & Push Files'
                            : 'Create Repository'}
                      </span>
                    </button>
                  </div>
                </form>
              )}

              {sectionTab === 'pull' && (
                <div className="space-y-3.5">
                  {githubStatus.connected && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium text-slate-600">
                          Your GitHub Repositories
                        </span>
                        <button
                          type="button"
                          onClick={loadRepos}
                          className="inline-flex items-center gap-1 text-[11px] text-violet-700 hover:underline"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${loadingRepos ? 'animate-spin' : ''}`}
                          />
                          <span>Refresh</span>
                        </button>
                      </div>
                      <select
                        aria-label="Select GitHub repository"
                        value={
                          repos.some((r) => r.fullName === targetRepoSlug) ? targetRepoSlug : ''
                        }
                        onChange={(e) => {
                          const selected = repos.find((r) => r.fullName === e.target.value);
                          if (selected) {
                            setTargetRepoSlug(selected.fullName);
                            setTargetBranch(selected.defaultBranch || 'main');
                          }
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900"
                      >
                        <option value="">
                          {loadingRepos
                            ? 'Loading repositories...'
                            : repos.length > 0
                              ? 'Choose a repository from your GitHub account...'
                              : 'No repositories found (or enter slug manually below)'}
                        </option>
                        {repos.map((r) => (
                          <option key={r.id} value={r.fullName}>
                            {r.fullName} ({r.private ? 'private' : 'public'} · {r.defaultBranch})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Repository Slug or URL
                      </label>
                      <input
                        type="text"
                        value={targetRepoSlug}
                        onChange={(e) => setTargetRepoSlug(e.target.value)}
                        placeholder="owner/repository or https://github.com/owner/repo"
                        className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Branch
                      </label>
                      <input
                        type="text"
                        value={targetBranch}
                        onChange={(e) => setTargetBranch(e.target.value)}
                        placeholder="main"
                        className="w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900"
                      />
                    </div>
                  </div>

                  {project && (
                    <div className="flex items-center gap-4 text-xs text-slate-600">
                      <span className="font-medium">Pull strategy:</span>
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="radio"
                          name="pullMode"
                          checked={pullMode === 'merge'}
                          onChange={() => setPullMode('merge')}
                          className="accent-violet-600"
                        />
                        <span>Merge with workspace</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="radio"
                          name="pullMode"
                          checked={pullMode === 'replace'}
                          onChange={() => setPullMode('replace')}
                          className="accent-violet-600"
                        />
                        <span>Replace workspace files</span>
                      </label>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    {project && (
                      <>
                        <button
                          type="button"
                          disabled={pulling || !targetRepoSlug.trim()}
                          onClick={handleLinkRepo}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          <span>Link to Project</span>
                        </button>
                        <button
                          type="button"
                          disabled={pulling || !targetRepoSlug.trim()}
                          onClick={handlePullIntoProject}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <GitPullRequest className="h-3.5 w-3.5" />
                          <span>{pulling ? 'Pulling...' : 'Pull into Active Project'}</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={pulling || !targetRepoSlug.trim()}
                      onClick={handleImportAsNewProject}
                      className="inline-flex items-center gap-1.5 rounded-lg rox-accent-btn px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-55"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Import as New Project</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. Complete ZIP Archive Export */}
          {project && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Complete Source Code Archive (ZIP)
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Includes {draftFiles.length} workspace files plus auto-generated{' '}
                  <code className="font-mono">package.json</code>,{' '}
                  <code className="font-mono">.env.example</code>,{' '}
                  <code className="font-mono">db/schema.sql</code>, and{' '}
                  <code className="font-mono">README.md</code>.
                </div>
              </div>
              <button
                type="button"
                disabled={exportingZip}
                onClick={handleExportZip}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-55"
              >
                <Download className="h-3.5 w-3.5 text-violet-600" />
                <span>{exportingZip ? 'Packaging...' : 'Download Complete ZIP'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
