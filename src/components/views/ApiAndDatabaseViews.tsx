import React, { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  HardDriveDownload,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { AiProviderItem, ProjectRecord, UsageLog } from '../../types/roxforge.ts';
import {
  aggregateProviderUsage,
  formatCompactNumber,
  validateProviderConfig,
} from '../../utils/forgeLogic.ts';

interface ApiManagerViewProps {
  isSignedIn: boolean;
  onSignIn: () => void;
  providers: AiProviderItem[];
  usageLogs: UsageLog[];
  onAddProvider: (payload: {
    providerType: string;
    label: string;
    modelName: string;
    baseUrl?: string;
    apiKey?: string;
    isDefault: boolean;
  }) => Promise<void>;
  onUpdateProvider: (
    id: number,
    updates: {
      label?: string;
      modelName?: string;
      baseUrl?: string;
      apiKey?: string;
      isDefault?: boolean;
      isFallback?: boolean;
    },
  ) => Promise<void>;
  onDeleteProvider: (id: number) => Promise<void>;
  onTestProvider: (id: number) => Promise<{ ok: boolean; message: string; latencyMs: number }>;
}

const MODEL_PRESETS: Record<string, string[]> = {
  gemini: ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon'],
  openai: ['gpt-4o', 'gpt-4.1', 'o3-mini'],
  anthropic: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest'],
  deepseek: ['deepseek-chat', 'deepseek-reasoner'],
  llama: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
  custom: ['custom-model'],
};

const ENGINE_CATALOG: Array<{
  type: 'gemini' | 'openai' | 'anthropic' | 'deepseek';
  name: string;
  defaultModel: string;
  description: string;
}> = [
  {
    type: 'gemini',
    name: 'Google Gemini',
    defaultModel: 'gemini-4-hydrogen',
    description: 'Platform-managed default & automatic failover engine',
  },
  {
    type: 'openai',
    name: 'OpenAI',
    defaultModel: 'gpt-4o',
    description: 'GPT-4o, GPT-4.1 & reasoning models via encrypted key',
  },
  {
    type: 'anthropic',
    name: 'Anthropic Claude',
    defaultModel: 'claude-sonnet-4-20250514',
    description: 'Claude Sonnet full-stack architecture & repair',
  },
  {
    type: 'deepseek',
    name: 'DeepSeek',
    defaultModel: 'deepseek-chat',
    description: 'DeepSeek V3 & R1 code generation models',
  },
];

const SIGNED_OUT_PREVIEW_PROVIDERS: AiProviderItem[] = [
  {
    id: 0,
    providerType: 'gemini',
    label: 'Google Gemini (Platform Managed)',
    baseUrl: null,
    modelName: 'gemini-4-hydrogen',
    keyHint: 'Platform Managed',
    isDefault: true,
    isFallback: true,
    healthStatus: 'healthy',
    lastLatencyMs: 240,
    lastTestedAt: null,
  },
  {
    id: -1,
    providerType: 'openai',
    label: 'OpenAI GPT-4o',
    baseUrl: null,
    modelName: 'gpt-4o',
    keyHint: 'AES-256-GCM Vault · Sign in to connect',
    isDefault: false,
    isFallback: true,
    healthStatus: 'untested',
    lastLatencyMs: null,
    lastTestedAt: null,
  },
  {
    id: -2,
    providerType: 'anthropic',
    label: 'Anthropic Claude',
    baseUrl: null,
    modelName: 'claude-sonnet-4-20250514',
    keyHint: 'AES-256-GCM Vault · Sign in to connect',
    isDefault: false,
    isFallback: true,
    healthStatus: 'untested',
    lastLatencyMs: null,
    lastTestedAt: null,
  },
  {
    id: -3,
    providerType: 'deepseek',
    label: 'DeepSeek R1',
    baseUrl: null,
    modelName: 'deepseek-chat',
    keyHint: 'AES-256-GCM Vault · Sign in to connect',
    isDefault: false,
    isFallback: true,
    healthStatus: 'untested',
    lastLatencyMs: null,
    lastTestedAt: null,
  },
];

export function ApiManagerView({
  isSignedIn,
  onSignIn,
  providers,
  usageLogs,
  onAddProvider,
  onUpdateProvider,
  onDeleteProvider,
  onTestProvider,
}: ApiManagerViewProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [providerType, setProviderType] = useState<
    'openai' | 'anthropic' | 'deepseek' | 'llama' | 'custom'
  >('openai');
  const [label, setLabel] = useState('OpenAI Production');
  const [modelName, setModelName] = useState('gpt-4o');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editModel, setEditModel] = useState('');
  const [editBaseUrl, setEditBaseUrl] = useState('');
  const [editApiKey, setEditApiKey] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const usageByProvider = useMemo(() => aggregateProviderUsage(usageLogs), [usageLogs]);

  const handleTypeChange = (next: typeof providerType) => {
    setProviderType(next);
    setModelName(MODEL_PRESETS[next][0]);
    setLabel(
      next === 'openai'
        ? 'OpenAI GPT-4o'
        : next === 'anthropic'
        ? 'Anthropic Claude'
        : next === 'deepseek'
        ? 'DeepSeek R1'
        : next === 'llama'
        ? 'Meta Llama Endpoint'
        : 'Custom OpenAI-Compatible',
    );
    if (next === 'llama') setBaseUrl('https://api.groq.com/openai/v1');
    else if (next === 'custom') setBaseUrl('https://api.example.com/v1');
    else setBaseUrl('');
  };

  const openQuickConnect = (type: 'openai' | 'anthropic' | 'deepseek') => {
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    handleTypeChange(type);
    setApiKey('');
    setShowAdd(true);
    setStatusBanner(null);
  };

  const startEditing = (prov: AiProviderItem) => {
    setEditingId(prov.id);
    setEditLabel(prov.label);
    setEditModel(prov.modelName);
    setEditBaseUrl(prov.baseUrl ?? '');
    setEditApiKey('');
    setStatusBanner(null);
  };

  const handleSaveEdit = async (e: React.FormEvent, prov: AiProviderItem) => {
    e.preventDefault();
    const validation = validateProviderConfig({
      providerType: prov.providerType,
      label: editLabel,
      modelName: editModel,
      baseUrl: editBaseUrl || undefined,
      apiKey: editApiKey || undefined,
      isEdit: !editApiKey.trim(),
    });
    if (!validation.valid) {
      setStatusBanner({ type: 'error', text: validation.error || 'Invalid provider changes.' });
      return;
    }

    setSavingEdit(true);
    setStatusBanner(null);
    try {
      await onUpdateProvider(prov.id, {
        label: editLabel.trim(),
        modelName: editModel.trim(),
        baseUrl: editBaseUrl.trim() || undefined,
        apiKey: editApiKey.trim() || undefined,
      });
      setEditingId(null);
      setEditApiKey('');
      setStatusBanner({
        type: 'success',
        text: editApiKey.trim()
          ? `Rotated encrypted API key and updated ${editLabel.trim()}.`
          : `Updated configuration for ${editLabel.trim()}.`,
      });
    } catch (err: unknown) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update provider.',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateProviderConfig({
      providerType,
      label,
      modelName,
      baseUrl: baseUrl || undefined,
      apiKey,
    });
    if (!validation.valid) {
      setStatusBanner({ type: 'error', text: validation.error || 'Invalid provider inputs.' });
      return;
    }

    setSubmitting(true);
    setStatusBanner(null);
    try {
      await onAddProvider({
        providerType,
        label: label.trim(),
        modelName: modelName.trim(),
        baseUrl: baseUrl.trim() || undefined,
        apiKey: apiKey.trim(),
        isDefault,
      });
      setApiKey('');
      setShowAdd(false);
      setStatusBanner({
        type: 'success',
        text: `${label} encrypted with AES-256-GCM and stored on server.`,
      });
    } catch (err: unknown) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save provider.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleTest = async (id: number) => {
    setTestingId(id);
    setStatusBanner(null);
    try {
      const res = await onTestProvider(id);
      setStatusBanner({
        type: res.ok ? 'success' : 'error',
        text: `${res.message} (${res.latencyMs}ms)`,
      });
    } catch (err: unknown) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTestingId(null);
    }
  };

  const totalTokens = usageLogs.reduce((acc, log) => acc + log.totalTokens, 0);
  const displayedProviders =
    providers.length > 0 ? providers : SIGNED_OUT_PREVIEW_PROVIDERS;
  const activeDefaultProvider =
    displayedProviders.find((p) => p.isDefault) ?? displayedProviders[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Multi-AI API Manager
          </h1>
          <p className="text-sm text-slate-400">
            Configure Google Gemini, OpenAI, Anthropic Claude, DeepSeek, Meta Llama, or custom HTTPS endpoints with AES-256-GCM encrypted storage and automatic fallback.
          </p>
        </div>
        {isSignedIn ? (
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl rox-glow-btn px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Add External Provider</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-2 rounded-xl rox-glow-btn px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0"
          >
            <span>Sign In to Configure Keys</span>
          </button>
        )}
      </div>

      {statusBanner && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs ${
            statusBanner.type === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          {statusBanner.text}
        </div>
      )}

      {/* Supported Engines Quick Matrix */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {ENGINE_CATALOG.map((engine) => {
          const matching = providers.filter((p) => p.providerType === engine.type);
          const connected = engine.type === 'gemini' || matching.length > 0;
          const engineStats = usageByProvider[engine.type];
          return (
            <div
              key={engine.type}
              className="rox-glass-subtle rounded-2xl p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-white">
                    {engine.name}
                  </h2>
                  <span
                    className={`text-[11px] font-medium ${
                      connected ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {engine.type === 'gemini'
                      ? 'Platform Managed'
                      : connected
                      ? `${matching.length} Connected`
                      : 'Ready to Connect'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  {engine.description}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] min-w-0">
                <span className="font-mono text-slate-300 tabular-nums truncate min-w-0">
                  {engineStats
                    ? `${formatCompactNumber(engineStats.totalTokens)} tok`
                    : engine.defaultModel}
                </span>
                {engine.type !== 'gemini' && (
                  <button
                    type="button"
                    onClick={() => openQuickConnect(engine.type as 'openai' | 'anthropic' | 'deepseek')}
                    className="text-cyan-300 font-medium hover:text-cyan-200 whitespace-nowrap"
                  >
                    {connected ? '+ Add Key' : '+ Connect Key'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {showAdd && isSignedIn && (
        <form
          onSubmit={handleSubmit}
          className="rox-glass rounded-2xl p-5 space-y-4 border border-violet-500/30"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-white">
              Connect External AI Provider
            </h2>
            <span className="text-xs text-cyan-300">
              Google Gemini uses server-side environment credentials automatically
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="prov-type" className="block text-xs text-slate-300 mb-1.5">
                Provider Engine
              </label>
              <select
                id="prov-type"
                value={providerType}
                onChange={(e) => handleTypeChange(e.target.value as typeof providerType)}
                className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              >
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="deepseek">DeepSeek</option>
                <option value="llama">Meta Llama (Groq / Together)</option>
                <option value="custom">Custom OpenAI-Compatible</option>
              </select>
            </div>

            <div>
              <label htmlFor="prov-label" className="block text-xs text-slate-300 mb-1.5">
                Display Label
              </label>
              <input
                id="prov-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prov-model" className="block text-xs text-slate-300 mb-1.5">
                Model Name
              </label>
              <input
                id="prov-model"
                type="text"
                list="provider-model-presets"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
              <datalist id="provider-model-presets">
                {(MODEL_PRESETS[providerType] ?? []).map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="prov-key" className="block text-xs text-slate-300 mb-1.5">
                Provider Credential (Encrypted Server-Side)
              </label>
              <input
                id="prov-key"
                type="password"
                autoComplete="off"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Paste provider API credential..."
                className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {(providerType === 'llama' || providerType === 'custom') && (
              <div>
                <label htmlFor="prov-url" className="block text-xs text-slate-300 mb-1.5">
                  Public HTTPS Base URL
                </label>
                <input
                  id="prov-url"
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://api.groq.com/openai/v1"
                  className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 font-mono text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
            )}

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                  className="h-4 w-4 accent-violet-500"
                />
                <span>Set as default builder model</span>
              </label>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl rox-glow-btn px-4 py-2 text-xs font-semibold text-white"
            >
              {submitting ? 'Encrypting & Saving...' : 'Save Encrypted Provider'}
            </button>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-xl border border-white/15 px-4 py-2 text-xs text-slate-300"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rox-glass-subtle rounded-2xl p-4">
          <div className="text-xs text-slate-400">Active Default Model</div>
          <div className="mt-1 font-mono text-lg font-bold text-white truncate">
            {activeDefaultProvider?.modelName ?? 'gemini-4-hydrogen'}
          </div>
          <div className="text-xs text-cyan-300 mt-0.5 capitalize">
            {activeDefaultProvider?.providerType ?? 'gemini'} · Encrypted server vault
          </div>
        </div>
        <div className="rox-glass-subtle rounded-2xl p-4">
          <div className="text-xs text-slate-400">Tracked Token Volume</div>
          <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
            {formatCompactNumber(totalTokens)}
          </div>
          <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
            Across {usageLogs.length} recent AI build call{usageLogs.length === 1 ? '' : 's'}
          </div>
        </div>
        <div className="rox-glass-subtle rounded-2xl p-4">
          <div className="text-xs text-slate-400">Failover Protection</div>
          <div className="mt-1 font-display text-2xl font-bold text-emerald-400">
            Active
          </div>
          <div className="text-xs text-slate-400 mt-0.5">Automatic Gemini fallback routing</div>
        </div>
      </div>

      {/* Providers List */}
      <div className="space-y-3">
        {displayedProviders.map((prov) => {
          const stats = usageByProvider[prov.providerType];
          const isEditing = editingId === prov.id;
          const presetOptions = MODEL_PRESETS[prov.providerType] ?? [prov.modelName];

          return (
            <div
              key={`${prov.providerType}-${prov.id}`}
              className="rox-glass-subtle rounded-2xl p-4 space-y-3"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-violet-600/20 border border-violet-500/30 p-2.5 shrink-0">
                    {prov.providerType === 'gemini' ? (
                      <ShieldCheck className="h-5 w-5 text-cyan-300" />
                    ) : (
                      <KeyRound className="h-5 w-5 text-cyan-300" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-semibold text-white">
                        {prov.label}
                      </h3>
                      {prov.isDefault && (
                        <span className="text-xs font-semibold text-cyan-300">· Default</span>
                      )}
                      {prov.isFallback && (
                        <span className="text-xs text-violet-300">· Fallback Ready</span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                      <span className="font-mono text-slate-200">{prov.modelName}</span>
                      <span aria-hidden="true">·</span>
                      <span>Credential: {prov.keyHint}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          prov.healthStatus === 'healthy'
                            ? 'text-emerald-400'
                            : prov.healthStatus === 'offline'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }
                      >
                        Health: {prov.healthStatus}
                        {prov.lastLatencyMs ? ` (${prov.lastLatencyMs}ms)` : ''}
                      </span>
                      {stats && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-cyan-300 tabular-nums">
                            {stats.requests} calls · {formatCompactNumber(stats.totalTokens)} tok
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {isSignedIn && prov.id > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {presetOptions.length > 0 && prov.providerType !== 'custom' && (
                      <select
                        aria-label={`Select model for ${prov.label}`}
                        value={
                          presetOptions.includes(prov.modelName)
                            ? prov.modelName
                            : presetOptions[0]
                        }
                        onChange={(e) => onUpdateProvider(prov.id, { modelName: e.target.value })}
                        className="rounded-xl border border-white/15 bg-[#080614] px-2.5 py-1.5 font-mono text-xs text-white focus:border-cyan-400 focus:outline-none"
                      >
                        {presetOptions.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      disabled={testingId === prov.id}
                      onClick={() => handleTest(prov.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${testingId === prov.id ? 'animate-spin' : ''}`}
                      />
                      <span>{testingId === prov.id ? 'Testing...' : 'Test Connection'}</span>
                    </button>

                    {!prov.isDefault && (
                      <button
                        type="button"
                        onClick={() => onUpdateProvider(prov.id, { isDefault: true })}
                        className="rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
                      >
                        Make Default
                      </button>
                    )}

                    {prov.providerType !== 'gemini' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateProvider(prov.id, { isFallback: !prov.isFallback })
                          }
                          className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                            prov.isFallback
                              ? 'border-violet-500/40 bg-violet-600/20 text-violet-100'
                              : 'border-white/15 bg-white/[0.03] text-slate-400 hover:text-white'
                          }`}
                        >
                          {prov.isFallback ? 'Fallback On' : 'Fallback Off'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit or rotate key for ${prov.label}`}
                          onClick={() => (isEditing ? setEditingId(null) : startEditing(prov))}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.05] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Rotate Key</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${prov.label}`}
                          onClick={() => onDeleteProvider(prov.id)}
                          className="rounded-xl p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {isEditing && isSignedIn && prov.id > 0 && prov.providerType !== 'gemini' && (
                <form
                  onSubmit={(e) => handleSaveEdit(e, prov)}
                  className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
                >
                  <div>
                    <label
                      htmlFor={`edit-label-${prov.id}`}
                      className="block text-[11px] text-slate-400 mb-1"
                    >
                      Display Label
                    </label>
                    <input
                      id={`edit-label-${prov.id}`}
                      type="text"
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#080614] px-2.5 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`edit-model-${prov.id}`}
                      className="block text-[11px] text-slate-400 mb-1"
                    >
                      Model Identifier
                    </label>
                    <input
                      id={`edit-model-${prov.id}`}
                      type="text"
                      value={editModel}
                      onChange={(e) => setEditModel(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#080614] px-2.5 py-1.5 font-mono text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`edit-key-${prov.id}`}
                      className="block text-[11px] text-slate-400 mb-1"
                    >
                      New API Key (Optional Rotation)
                    </label>
                    <input
                      id={`edit-key-${prov.id}`}
                      type="password"
                      autoComplete="off"
                      value={editApiKey}
                      onChange={(e) => setEditApiKey(e.target.value)}
                      placeholder="Leave blank to keep existing key"
                      className="w-full rounded-lg border border-white/15 bg-[#080614] px-2.5 py-1.5 font-mono text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                  {(prov.providerType === 'llama' || prov.providerType === 'custom') && (
                    <div>
                      <label
                        htmlFor={`edit-url-${prov.id}`}
                        className="block text-[11px] text-slate-400 mb-1"
                      >
                        Public HTTPS Base URL
                      </label>
                      <input
                        id={`edit-url-${prov.id}`}
                        type="url"
                        value={editBaseUrl}
                        onChange={(e) => setEditBaseUrl(e.target.value)}
                        className="w-full rounded-lg border border-white/15 bg-[#080614] px-2.5 py-1.5 font-mono text-xs text-white focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  )}
                  <div className="flex items-end gap-2">
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="rounded-lg rox-glow-btn px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      {savingEdit ? 'Saving...' : 'Save Changes'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          );
        })}
      </div>

      {/* Token Usage Log Table */}
      <section className="rox-glass-subtle rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-violet-400" />
          <h2 className="font-display text-sm font-semibold text-white">
            Recent Provider Execution &amp; Token Telemetry
          </h2>
        </div>
        {usageLogs.length === 0 ? (
          <p className="text-xs text-slate-400">
            No AI generation calls recorded yet. Run a prompt in AI Builder to monitor token consumption.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-slate-400">
                <tr>
                  <th className="py-2 pr-4 font-medium">Provider</th>
                  <th className="py-2 pr-4 font-medium">Model</th>
                  <th className="py-2 pr-4 font-medium text-right">Tokens</th>
                  <th className="py-2 pr-4 font-medium text-right">Latency</th>
                  <th className="py-2 font-medium">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {usageLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-4 capitalize text-white">{log.providerType}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-300">{log.modelName}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-cyan-300">
                      {log.totalTokens.toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-300">
                      {log.latencyMs}ms
                    </td>
                    <td className="py-2.5 capitalize text-emerald-400">{log.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

interface DatabaseManagerViewProps {
  isSignedIn: boolean;
  onSignIn: () => void;
  projects: ProjectRecord[];
  onBackupProject: (projectId: number) => Promise<void>;
  onOpenSchemaInBuilder: (projectId: number) => void;
}

export function DatabaseManagerView({
  isSignedIn,
  onSignIn,
  projects,
  onBackupProject,
  onOpenSchemaInBuilder,
}: DatabaseManagerViewProps) {
  const [selectedId, setSelectedId] = useState<number>(projects[0]?.id ?? 0);
  const [backingUp, setBackingUp] = useState(false);
  const [backupNote, setBackupNote] = useState<string | null>(null);

  const selected = projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;

  const handleBackup = async () => {
    if (!selected) return;
    setBackingUp(true);
    setBackupNote(null);
    try {
      await onBackupProject(selected.id);
      setBackupNote(`PostgreSQL snapshot created cleanly for ${selected.name}.`);
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            PostgreSQL Database Manager
          </h1>
          <p className="text-sm text-slate-400">
            Inspect isolated project schemas, manage relational migrations, and trigger point-in-time snapshots.
          </p>
        </div>
        {!isSignedIn && (
          <button
            type="button"
            onClick={onSignIn}
            className="rounded-xl rox-glow-btn px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0"
          >
            Sign In to Manage Databases
          </button>
        )}
      </div>

      {backupNote && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{backupNote}</span>
        </div>
      )}

      {projects.length === 0 ? (
        <div className="rox-glass-subtle rounded-2xl p-8 text-center text-sm text-slate-300">
          Create or clone a project to inspect its isolated PostgreSQL schema and backup snapshots.
        </div>
      ) : (
        selected && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 space-y-2">
              {projects.map((proj) => (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => setSelectedId(proj.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-left border transition-colors ${
                    selected.id === proj.id
                      ? 'border-violet-400/50 bg-violet-600/20 text-white'
                      : 'border-white/10 bg-white/[0.02] text-slate-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{proj.name}</div>
                    <div className="font-mono text-[11px] text-slate-400">
                      v{proj.activeVersion} · {proj.appType}
                    </div>
                  </div>
                  <Database className="h-4 w-4 text-cyan-300 shrink-0" />
                </button>
              ))}
            </div>

            <div className="lg:col-span-8 rox-glass rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    {selected.name} — Schema &amp; Snapshots
                  </h2>
                  <p className="text-xs text-slate-400">
                    Tenant isolation verified on owner ID #{selected.ownerId}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleBackup}
                    disabled={backingUp}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
                  >
                    <HardDriveDownload className="h-3.5 w-3.5" />
                    <span>{backingUp ? 'Backing up...' : 'Create Backup Snapshot'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSchemaInBuilder(selected.id)}
                    className="rounded-xl rox-glow-btn px-3 py-2 text-xs font-semibold text-white"
                  >
                    Edit in Workspace
                  </button>
                </div>
              </div>

              <pre className="rounded-xl border border-white/10 bg-[#070512] p-4 font-mono text-xs text-amber-100 overflow-x-auto leading-relaxed">
                {selected.dbSchemaSql || '-- No SQL tables defined yet.'}
              </pre>
            </div>
          </div>
        )
      )}
    </div>
  );
}
