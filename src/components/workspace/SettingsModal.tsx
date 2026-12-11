import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Globe,
  KeyRound,
  Lock,
  Plus,
  Rocket,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AiProviderItem,
  AuditLogRecord,
  ProjectDetailsBundle,
  UsageLog,
} from '../../types/roxforge.ts';
import { aggregateProviderUsage } from '../../utils/forgeLogic.ts';
import { exportProjectAsZip } from '../../utils/zipExport.ts';

interface SettingsModalProps {
  open: boolean;
  initialTab: 'api' | 'project' | 'super-admin';
  onClose: () => void;
  providers: AiProviderItem[];
  usageLogs: UsageLog[];
  usageTotalTokens: number;
  monthlyTokenLimit: number;
  activeBundle: ProjectDetailsBundle | null;
  onAddProvider: (payload: {
    providerType: string;
    label: string;
    modelName: string;
    baseUrl?: string;
    apiKey?: string;
    isDefault: boolean;
  }) => Promise<void>;
  onUpdateProvider: (
    providerId: number,
    payload: {
      label?: string;
      modelName?: string;
      baseUrl?: string;
      apiKey?: string;
      isDefault?: boolean;
      isFallback?: boolean;
    },
  ) => Promise<void>;
  onDeleteProvider: (providerId: number) => Promise<void>;
  onTestProvider: (providerId: number) => Promise<void>;
  onSaveProjectConfig: (payload: {
    customDomain?: string;
    newEnvKey?: string;
    newEnvValue?: string;
    scope?: 'production' | 'preview' | 'all';
  }) => Promise<void>;
  onConnectGithub: (repo: string, branch: string) => Promise<void>;
  superAdminToken: string | null;
  onSetSuperAdminToken: (token: string | null) => void;
}

const DEFAULT_MODELS: Record<string, string> = {
  openai: 'gpt-4o',
  anthropic: 'claude-sonnet-4-20250514',
  deepseek: 'deepseek-chat',
  llama: 'llama-3.3-70b-versatile',
  custom: 'custom-model',
};

export function SettingsModal({
  open,
  initialTab,
  onClose,
  providers,
  usageLogs,
  usageTotalTokens,
  monthlyTokenLimit,
  activeBundle,
  onAddProvider,
  onUpdateProvider,
  onDeleteProvider,
  onTestProvider,
  onSaveProjectConfig,
  onConnectGithub,
  superAdminToken,
  onSetSuperAdminToken,
}: SettingsModalProps) {
  const [tab, setTab] = useState<'api' | 'project' | 'super-admin'>(initialTab);
  const [busyProviderId, setBusyProviderId] = useState<number | null>(null);
  const [editingProviderId, setEditingProviderId] = useState<number | null>(null);
  const [editModel, setEditModel] = useState('');
  const [editKey, setEditKey] = useState('');

  // Add Provider State (never exposes Gemini key input)
  const [newType, setNewType] = useState<'openai' | 'anthropic' | 'deepseek' | 'llama' | 'custom'>(
    'openai',
  );
  const [newLabel, setNewLabel] = useState('');
  const [newModel, setNewModel] = useState(DEFAULT_MODELS['openai']);
  const [newBaseUrl, setNewBaseUrl] = useState('');
  const [newApiKey, setNewApiKey] = useState('');
  const [newIsDefault, setNewIsDefault] = useState(false);

  // Project Config State
  const [customDomain, setCustomDomain] = useState(activeBundle?.project.customDomain ?? '');
  const [envKey, setEnvKey] = useState('');
  const [envValue, setEnvValue] = useState('');
  const [githubRepo, setGithubRepo] = useState(activeBundle?.project.githubRepo ?? '');
  const [githubBranch, setGithubBranch] = useState(
    activeBundle?.project.githubBranch ?? 'main',
  );

  // Super Admin Vault State
  const [saConfigured, setSaConfigured] = useState<boolean | null>(null);
  const [saPasscode, setSaPasscode] = useState('');
  const [saConfirmPasscode, setSaConfirmPasscode] = useState('');
  const [saError, setSaError] = useState<string | null>(null);
  const [saLoading, setSaLoading] = useState(false);
  const [saOverview, setSaOverview] = useState<{
    metrics: { totalProjects: number; liveProjects: number; totalTokensUsed: number };
    systemLogs: AuditLogRecord[];
    platformConfig: Record<string, unknown>;
  } | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    setCustomDomain(activeBundle?.project.customDomain ?? '');
    setGithubRepo(activeBundle?.project.githubRepo ?? '');
    setGithubBranch(activeBundle?.project.githubBranch ?? 'main');
  }, [activeBundle?.project]);

  useEffect(() => {
    if (!open || tab !== 'super-admin') return;
    let cancelled = false;

    const loadVault = async () => {
      setSaError(null);
      try {
        const statusResp = await fetch('/api/super-admin/status');
        const statusJson = (await statusResp.json()) as { configured?: boolean };
        if (!cancelled) {
          setSaConfigured(Boolean(statusJson.configured));
        }

        if (superAdminToken) {
          setSaLoading(true);
          const ovResp = await fetch('/api/super-admin/overview', {
            headers: { Authorization: `Bearer ${superAdminToken}` },
          });
          if (ovResp.status === 401) {
            onSetSuperAdminToken(null);
            return;
          }
          if (!ovResp.ok) throw new Error('Failed to load Super Admin overview.');
          const ovJson = await ovResp.json();
          if (!cancelled) setSaOverview(ovJson);
        }
      } catch (err) {
        if (!cancelled) {
          setSaError(err instanceof Error ? err.message : 'Unable to reach Super Admin vault.');
        }
      } finally {
        if (!cancelled) setSaLoading(false);
      }
    };

    void loadVault();
    return () => {
      cancelled = true;
    };
  }, [open, tab, superAdminToken, onSetSuperAdminToken]);

  const usageByProvider = useMemo(() => aggregateProviderUsage(usageLogs), [usageLogs]);

  if (!open) return null;

  const handleCreateProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim() || !newModel.trim() || !newApiKey.trim()) return;
    await onAddProvider({
      providerType: newType,
      label: newLabel.trim(),
      modelName: newModel.trim(),
      baseUrl: newBaseUrl.trim() || undefined,
      apiKey: newApiKey.trim(),
      isDefault: newIsDefault,
    });
    setNewLabel('');
    setNewApiKey('');
    setNewBaseUrl('');
  };

  const handleSaveProviderEdit = async (providerId: number) => {
    await onUpdateProvider(providerId, {
      modelName: editModel.trim() || undefined,
      apiKey: editKey.trim() || undefined,
    });
    setEditingProviderId(null);
    setEditKey('');
  };

  const handleClaimOrUnlockSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaError(null);
    if (!saConfigured && saPasscode !== saConfirmPasscode) {
      setSaError('Passcodes do not match.');
      return;
    }
    setSaLoading(true);
    try {
      const endpoint = saConfigured ? '/api/super-admin/unlock' : '/api/super-admin/claim';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: saPasscode }),
      });
      const json = (await resp.json()) as { token?: string; error?: string };
      if (!resp.ok || !json.token) {
        setSaError(json.error || 'Authentication failed.');
        return;
      }
      setSaPasscode('');
      setSaConfirmPasscode('');
      setSaConfigured(true);
      onSetSuperAdminToken(json.token);
    } catch {
      setSaError('Network error while contacting Super Admin vault.');
    } finally {
      setSaLoading(false);
    }
  };

  const handleTogglePlatformSetting = async (key: string, value: boolean) => {
    if (!superAdminToken || !saOverview) return;
    const nextConfig = { ...saOverview.platformConfig, [key]: value };
    const resp = await fetch('/api/super-admin/settings', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({ platformConfig: nextConfig }),
    });
    if (resp.ok) {
      setSaOverview({ ...saOverview, platformConfig: nextConfig });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Settings"
    >
      <div className="w-full max-w-3xl max-h-[88vh] bg-white rounded-2xl border border-slate-200 shadow-xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="h-14 shrink-0 border-b border-slate-200 px-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Workspace Settings
            </h2>
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setTab('api')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  tab === 'api' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                API Manager
              </button>
              <button
                type="button"
                onClick={() => setTab('project')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  tab === 'project' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Project & Publish
              </button>
              <button
                type="button"
                onClick={() => setTab('super-admin')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                  tab === 'super-admin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                <Lock className="h-3 w-3 text-violet-600" />
                <span>Super Admin</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {tab === 'api' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                <div>
                  <span className="font-semibold text-slate-900">Encrypted Multi-AI Router</span>
                  <p className="text-slate-500">
                    External keys are encrypted server-side with AES-256-GCM. Gemini is managed by the server environment.
                  </p>
                </div>
                <div className="font-mono text-slate-700 tabular-nums">
                  {usageTotalTokens.toLocaleString()} / {monthlyTokenLimit.toLocaleString()} tokens
                </div>
              </div>

              {/* Configured Providers */}
              <div className="space-y-2.5">
                {providers.map((p) => {
                  const stats = usageByProvider[p.providerType.toLowerCase()];
                  const isEditing = editingProviderId === p.id;
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-xs text-slate-900">{p.label}</span>
                            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                              {p.providerType}
                            </span>
                            {p.isDefault && (
                              <span className="rounded bg-violet-50 border border-violet-200 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                                Default
                              </span>
                            )}
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                p.healthStatus === 'healthy'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : p.healthStatus === 'offline'
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {p.healthStatus}
                              {p.lastLatencyMs ? ` (${p.lastLatencyMs}ms)` : ''}
                            </span>
                          </div>
                          <div className="mt-1 font-mono text-[11px] text-slate-500">
                            Model: {p.modelName} · Key: {p.keyHint}
                            {stats && ` · ${stats.requests} calls · ${stats.totalTokens.toLocaleString()} tok`}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyProviderId === p.id}
                            onClick={async () => {
                              setBusyProviderId(p.id);
                              await onTestProvider(p.id);
                              setBusyProviderId(null);
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {busyProviderId === p.id ? 'Testing...' : 'Test'}
                          </button>

                          {!p.isDefault && (
                            <button
                              type="button"
                              onClick={() => onUpdateProvider(p.id, { isDefault: true })}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Set Default
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setEditingProviderId(isEditing ? null : p.id);
                              setEditModel(p.modelName);
                              setEditKey('');
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {p.providerType === 'gemini' ? 'Model' : 'Rotate / Edit'}
                          </button>

                          {p.providerType !== 'gemini' && (
                            <button
                              type="button"
                              aria-label={`Remove ${p.label}`}
                              onClick={() => onDeleteProvider(p.id)}
                              className="rounded-lg border border-slate-200 p-1 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditing && (
                        <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={editModel}
                            onChange={(e) => setEditModel(e.target.value)}
                            placeholder="Model identifier"
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                          />
                          {p.providerType !== 'gemini' && (
                            <input
                              type="password"
                              value={editKey}
                              onChange={(e) => setEditKey(e.target.value)}
                              placeholder="New API key (optional)"
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => handleSaveProviderEdit(p.id)}
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                          >
                            Save Changes
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Add External AI Provider */}
              <form
                onSubmit={handleCreateProvider}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <KeyRound className="h-3.5 w-3.5 text-violet-600" />
                  <span>Add External AI Provider (OpenAI, Claude, DeepSeek, Custom)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    aria-label="Provider type"
                    value={newType}
                    onChange={(e) => {
                      const next = e.target.value as typeof newType;
                      setNewType(next);
                      setNewModel(DEFAULT_MODELS[next] || '');
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  >
                    <option value="openai">OpenAI</option>
                    <option value="anthropic">Anthropic Claude</option>
                    <option value="deepseek">DeepSeek</option>
                    <option value="llama">Meta Llama (Groq/Endpoint)</option>
                    <option value="custom">Custom OpenAI-Compatible HTTPS</option>
                  </select>
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Display label (e.g. OpenAI Production)"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  />
                  <input
                    type="text"
                    value={newModel}
                    onChange={(e) => setNewModel(e.target.value)}
                    placeholder="Model ID (e.g. gpt-4o)"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                  />
                  <input
                    type="password"
                    value={newApiKey}
                    onChange={(e) => setNewApiKey(e.target.value)}
                    placeholder="sk-..."
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                  />
                </div>
                {(newType === 'custom' || newType === 'llama') && (
                  <input
                    type="url"
                    value={newBaseUrl}
                    onChange={(e) => setNewBaseUrl(e.target.value)}
                    placeholder="https://api.example.com/v1"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                  />
                )}
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={newIsDefault}
                      onChange={(e) => setNewIsDefault(e.target.checked)}
                      className="h-3.5 w-3.5 accent-violet-600"
                    />
                    <span>Set as default workspace model</span>
                  </label>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg rox-accent-btn px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Encrypt & Add Provider</span>
                  </button>
                </div>
              </form>
            </>
          )}

          {tab === 'project' && activeBundle && (
            <div className="space-y-5">
              {/* Custom Domain & Encrypted Env Vars */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Globe className="h-3.5 w-3.5 text-blue-600" />
                  <span>Custom Domain & Encrypted Environment Variables</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={customDomain}
                    onChange={(e) => setCustomDomain(e.target.value)}
                    placeholder="app.yourdomain.com"
                    className="sm:col-span-2 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => onSaveProjectConfig({ customDomain })}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    Save Domain
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                  <input
                    type="text"
                    value={envKey}
                    onChange={(e) => setEnvKey(e.target.value)}
                    placeholder="STRIPE_SECRET_KEY"
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                  />
                  <input
                    type="password"
                    value={envValue}
                    onChange={(e) => setEnvValue(e.target.value)}
                    placeholder="Secret value"
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!envKey.trim() || !envValue.trim()) return;
                      await onSaveProjectConfig({
                        newEnvKey: envKey.trim(),
                        newEnvValue: envValue.trim(),
                        scope: 'production',
                      });
                      setEnvKey('');
                      setEnvValue('');
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
                  >
                    Encrypt Env Var
                  </button>
                </div>

                {activeBundle.project.envVarsJson.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {activeBundle.project.envVarsJson.map((ev) => (
                      <span
                        key={ev.key}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700"
                      >
                        {ev.key}={ev.maskedValue}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* GitHub Integration */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-900">GitHub Repository Sync</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={githubRepo}
                    onChange={(e) => setGithubRepo(e.target.value)}
                    placeholder="org/repository"
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                  />
                  <input
                    type="text"
                    value={githubBranch}
                    onChange={(e) => setGithubBranch(e.target.value)}
                    placeholder="main"
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => onConnectGithub(githubRepo.trim(), githubBranch.trim() || 'main')}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
                  >
                    Connect Repo
                  </button>
                </div>
              </div>

              {/* Recent Deployments */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                <div className="text-xs font-semibold text-slate-900">Recent Publish History</div>
                {activeBundle.deployments.length === 0 ? (
                  <p className="text-xs text-slate-500">No deployments published yet.</p>
                ) : (
                  <div className="space-y-2">
                    {activeBundle.deployments.slice(0, 5).map((dep) => (
                      <div
                        key={dep.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="font-semibold text-slate-800">
                            v{dep.versionNumber} · {dep.status}
                          </span>
                          <span className="text-slate-500">{dep.deployUrl || 'Aborted'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'super-admin' && (
            <div className="space-y-4">
              {!superAdminToken ? (
                <form
                  onSubmit={handleClaimOrUnlockSuperAdmin}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-5 max-w-md mx-auto space-y-3"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <ShieldAlert className="h-4 w-4 text-violet-600" />
                    <span>
                      {saConfigured === false
                        ? 'Initialize Private Super Admin Passcode'
                        : 'Unlock Private Super Admin Vault'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {saConfigured === false
                      ? 'Set a private owner passcode (minimum 8 characters) to lock platform-wide controls.'
                      : 'Enter your private Super Admin passcode to inspect platform configuration and logs.'}
                  </p>
                  {saError && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      {saError}
                    </div>
                  )}
                  <input
                    type="password"
                    value={saPasscode}
                    onChange={(e) => setSaPasscode(e.target.value)}
                    placeholder="Super Admin Passcode"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                  {saConfigured === false && (
                    <input
                      type="password"
                      value={saConfirmPasscode}
                      onChange={(e) => setSaConfirmPasscode(e.target.value)}
                      placeholder="Confirm Passcode"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                    />
                  )}
                  <button
                    type="submit"
                    disabled={saLoading || saPasscode.length < 4}
                    className="w-full rounded-lg rox-accent-btn py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {saLoading
                      ? 'Verifying...'
                      : saConfigured === false
                        ? 'Claim & Unlock Vault'
                        : 'Unlock Super Admin'}
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-700">
                      Super Admin Session Active (In-Memory Token)
                    </span>
                    <button
                      type="button"
                      onClick={() => onSetSuperAdminToken(null)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Lock Vault
                    </button>
                  </div>

                  {saOverview && (
                    <>
                      <div className="grid grid-cols-3 gap-3 text-xs">
                        <div className="rounded-xl border border-slate-200 p-3">
                          <div className="text-slate-500">Total Projects</div>
                          <div className="font-display text-lg font-semibold text-slate-900 tabular-nums">
                            {saOverview.metrics.totalProjects}
                          </div>
                        </div>
                        <div className="rounded-xl border border-slate-200 p-3">
                          <div className="text-slate-500">Live Deployments</div>
                          <div className="font-display text-lg font-semibold text-slate-900 tabular-nums">
                            {saOverview.metrics.liveProjects}
                          </div>
                        </div>
                        <div className="rounded-xl border border-slate-200 p-3">
                          <div className="text-slate-500">Total Tokens Used</div>
                          <div className="font-display text-lg font-semibold text-slate-900 tabular-nums">
                            {saOverview.metrics.totalTokensUsed.toLocaleString()}
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 text-xs">
                        <div className="font-semibold text-slate-900">
                          Global Platform Policy
                        </div>
                        {[
                          { key: 'enableGeminiFallback', label: 'Enable Automatic Gemini Fallback' },
                          { key: 'autoAdminByDefault', label: 'Enable Auto-Admin by Default' },
                          { key: 'maintenanceMode', label: 'Platform Maintenance Mode' },
                        ].map((item) => (
                          <label
                            key={item.key}
                            className="flex items-center justify-between text-slate-700"
                          >
                            <span>{item.label}</span>
                            <input
                              type="checkbox"
                              checked={Boolean(saOverview.platformConfig[item.key])}
                              onChange={(e) =>
                                handleTogglePlatformSetting(item.key, e.target.checked)
                              }
                              className="h-4 w-4 accent-violet-600"
                            />
                          </label>
                        ))}
                      </div>

                      <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                        <div className="text-xs font-semibold text-slate-900">
                          Platform Security & Audit Logs
                        </div>
                        <div className="max-h-40 overflow-y-auto space-y-1.5 text-[11px]">
                          {saOverview.systemLogs.slice(0, 12).map((log) => (
                            <div
                              key={log.id}
                              className="rounded border border-slate-100 bg-slate-50 px-2.5 py-1.5"
                            >
                              <span className="font-mono font-semibold text-slate-800 mr-2">
                                {log.action}
                              </span>
                              <span className="text-slate-600">{log.details}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface ShareModalProps {
  open: boolean;
  bundle: ProjectDetailsBundle | null;
  onClose: () => void;
  onPublishProject: () => Promise<void>;
  publishing: boolean;
}

export function ShareModal({
  open,
  bundle,
  onClose,
  onPublishProject,
  publishing,
}: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  if (!open || !bundle) return null;

  const project = bundle.project;
  const latestDeploy = bundle.deployments[0];
  const shareUrl =
    latestDeploy?.deployUrl ||
    (project.customDomain
      ? `https://${project.customDomain}`
      : `https://${project.slug}.roxforge.app`);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Share Project"
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Share {project.name}
            </h2>
            <p className="text-xs text-slate-500">Version v{project.activeVersion}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={shareUrl}
            aria-label="Shareable project URL"
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => exportProjectAsZip(project)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download ZIP</span>
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={onPublishProject}
            className="inline-flex items-center gap-1.5 rounded-lg rox-accent-btn px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-60"
          >
            <Rocket className="h-3.5 w-3.5" />
            <span>{publishing ? 'Publishing...' : 'Publish Live'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
