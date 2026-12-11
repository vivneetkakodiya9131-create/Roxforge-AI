import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CopyPlus,
  Database,
  Download,
  FolderGit2,
  FolderOpen,
  Globe,
  KeyRound,
  LayoutTemplate,
  Lock,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AiProviderItem,
  AuditLogRecord,
  GithubConnectionStatus,
  ProjectDetailsBundle,
  ProjectRecord,
  TemplateItem,
  UsageLog,
} from '../../types/roxforge.ts';
import { aggregateProviderUsage } from '../../utils/forgeLogic.ts';
import { exportProjectAsZip } from '../../utils/zipExport.ts';

/* -------------------------------------------------------------------------- */
/* My Projects View                                                           */
/* -------------------------------------------------------------------------- */

interface ProjectsLibraryViewProps {
  projects: ProjectRecord[];
  onOpenProject: (projectId: number) => Promise<void>;
  onCreateNewProject: (name: string) => Promise<void>;
  onRemixProject: (projectId: number) => Promise<void>;
  onDeleteProject: (projectId: number) => Promise<void>;
}

export function ProjectsLibraryView({
  projects,
  onOpenProject,
  onCreateNewProject,
  onRemixProject,
  onDeleteProject,
}: ProjectsLibraryViewProps) {
  const [query, setQuery] = useState('');
  const [newName, setNewName] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.appType.toLowerCase().includes(q),
    );
  }, [projects, query]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await onCreateNewProject(newName.trim());
    setNewName('');
  };

  return (
    <div className="flex-1 overflow-y-auto bg-white p-5 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">My Projects</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Open any generated application in the two-panel workspace, remix it, or export source ZIP.
            </p>
          </div>
          <form onSubmit={handleCreate} className="flex items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New blank project name..."
              className="w-48 rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl rox-accent-btn px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create</span>
            </button>
          </form>
        </div>

        <div className="relative max-w-sm">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter projects..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 text-xs text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
            No matching projects found.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((project) => (
              <div
                key={project.id}
                className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-4 hover:border-violet-300 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900 truncate">
                      {project.name}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      v{project.activeVersion}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 line-clamp-2">{project.description}</p>
                  <div className="flex items-center gap-2 pt-1 text-[11px] text-slate-500">
                    <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono">
                      {project.appType}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-medium ${
                        project.status === 'live'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {project.status}
                    </span>
                    {project.hasAutoAdmin && (
                      <span className="inline-flex items-center gap-1 text-violet-700 font-medium">
                        <ShieldCheck className="h-3 w-3" />
                        Admin
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>Open</span>
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onRemixProject(project.id)}
                      aria-label={`Remix ${project.name}`}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                      title="Remix"
                    >
                      <CopyPlus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => exportProjectAsZip(project)}
                      aria-label={`Export ${project.name} ZIP`}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                      title="Export ZIP"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(project.id)}
                      aria-label={`Delete ${project.name}`}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Templates View                                                             */
/* -------------------------------------------------------------------------- */

interface TemplatesLibraryViewProps {
  templates: TemplateItem[];
  onUseTemplate: (templateId: number) => Promise<void>;
}

export function TemplatesLibraryView({
  templates,
  onUseTemplate,
}: TemplatesLibraryViewProps) {
  const [busyId, setBusyId] = useState<number | null>(null);

  return (
    <div className="flex-1 overflow-y-auto bg-white p-5 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">Starter Templates</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Launch a full-stack application starter with PostgreSQL schema and isolated Auto Admin console.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-4 hover:border-violet-300 transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700">
                    <LayoutTemplate className="h-3.5 w-3.5" />
                    <span>{tpl.category.toUpperCase()}</span>
                  </span>
                  {tpl.includesAdmin && (
                    <span className="text-[11px] text-slate-500 font-medium">Auto Admin</span>
                  )}
                </div>
                <h2 className="font-semibold text-sm text-slate-900">{tpl.title}</h2>
                <p className="text-xs text-slate-500 line-clamp-3">{tpl.description}</p>
                <div className="font-mono text-[11px] text-slate-400">{tpl.stack}</div>
              </div>

              <button
                type="button"
                disabled={busyId === tpl.id}
                onClick={async () => {
                  setBusyId(tpl.id);
                  await onUseTemplate(tpl.id);
                  setBusyId(null);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl rox-accent-btn py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{busyId === tpl.id ? 'Creating...' : 'Use Template'}</span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Unified Connector Marketplace View                                         */
/* -------------------------------------------------------------------------- */

interface CatalogProviderDefinition {
  type: string;
  label: string;
  description: string;
  defaultModel: string;
  models: string[];
  supportsOAuth: boolean;
  logoBg: string;
  badgeText: string;
}

const CATALOG_PROVIDERS: CatalogProviderDefinition[] = [
  {
    type: 'gemini',
    label: 'Google Gemini',
    description: 'Multimodal AI platform powered by Google DeepMind with high context windows.',
    defaultModel: 'gemini-4-hydrogen',
    models: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-2.5-pro'],
    supportsOAuth: false,
    logoBg: 'bg-blue-600 text-white',
    badgeText: 'Google',
  },
  {
    type: 'openai',
    label: 'OpenAI',
    description: 'Industry-leading language models including GPT-4o and advanced reasoning agents.',
    defaultModel: 'gpt-4o',
    models: ['gpt-4o', 'gpt-4o-mini', 'o1-preview', 'o3-mini'],
    supportsOAuth: false,
    logoBg: 'bg-emerald-600 text-white',
    badgeText: 'OpenAI',
  },
  {
    type: 'anthropic',
    label: 'Anthropic Claude',
    description: 'Advanced safe AI assistant optimized for complex coding, synthesis, and writing.',
    defaultModel: 'claude-sonnet-4-20250514',
    models: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-20241022'],
    supportsOAuth: false,
    logoBg: 'bg-amber-600 text-white',
    badgeText: 'Anthropic',
  },
  {
    type: 'deepseek',
    label: 'DeepSeek',
    description: 'High-performance reasoning and open-weight model family with extreme cost efficiency.',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    supportsOAuth: false,
    logoBg: 'bg-indigo-600 text-white',
    badgeText: 'DeepSeek',
  },
  {
    type: 'llama',
    label: 'Groq / Meta Llama',
    description: 'Ultra-low latency LPU inference engine powering Llama 3.3 models at lightning speed.',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    supportsOAuth: false,
    logoBg: 'bg-purple-600 text-white',
    badgeText: 'Groq',
  },
  {
    type: 'mistral',
    label: 'Mistral AI',
    description: 'Open-weight and commercial language models designed in France with high efficiency.',
    defaultModel: 'mistral-large-latest',
    models: ['mistral-large-latest', 'mistral-medium-latest', 'codestral-latest'],
    supportsOAuth: false,
    logoBg: 'bg-orange-600 text-white',
    badgeText: 'Mistral',
  },
  {
    type: 'qwen',
    label: 'Qwen (Alibaba Cloud)',
    description: 'State-of-the-art multilingual and coding models trained by Alibaba Cloud.',
    defaultModel: 'qwen-max',
    models: ['qwen-max', 'qwen-coder-plus'],
    supportsOAuth: false,
    logoBg: 'bg-cyan-600 text-white',
    badgeText: 'Alibaba',
  },
  {
    type: 'glm',
    label: 'GLM / Z.AI',
    description: 'Bilingual chat and dual-objective pre-trained model architecture.',
    defaultModel: 'glm-4',
    models: ['glm-4', 'glm-4-flash'],
    supportsOAuth: false,
    logoBg: 'bg-violet-600 text-white',
    badgeText: 'Z.AI',
  },
  {
    type: 'custom',
    label: 'Custom OpenAI-Compatible',
    description: 'Connect any self-hosted model (Ollama, vLLM, LocalAI) supporting OpenAI REST specs.',
    defaultModel: 'custom-model',
    models: ['custom-model'],
    supportsOAuth: false,
    logoBg: 'bg-slate-800 text-white',
    badgeText: 'Custom',
  },
];

interface ConnectorsMarketplaceViewProps {
  providers: AiProviderItem[];
  usageLogs: UsageLog[];
  usageTotalTokens: number;
  monthlyTokenLimit: number;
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
}

export function ConnectorsMarketplaceView({
  providers,
  usageLogs,
  usageTotalTokens,
  monthlyTokenLimit,
  onAddProvider,
  onUpdateProvider,
  onDeleteProvider,
  onTestProvider,
}: ConnectorsMarketplaceViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCatalog, setSelectedCatalog] = useState<CatalogProviderDefinition | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [baseUrlInput, setBaseUrlInput] = useState('');
  const [modelIdInput, setModelIdInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [isDefaultConnect, setIsDefaultConnect] = useState(false);
  const [testingConnect, setTestingConnect] = useState(false);
  const [testResultMsg, setTestResultMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const usageByProvider = useMemo(() => aggregateProviderUsage(usageLogs), [usageLogs]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return CATALOG_PROVIDERS;
    return CATALOG_PROVIDERS.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.type.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const handleOpenConnectModal = (catalog: CatalogProviderDefinition) => {
    setSelectedCatalog(catalog);
    setApiKeyInput('');
    setBaseUrlInput(catalog.type === 'custom' ? 'https://api.example.com/v1' : '');
    setModelIdInput(catalog.defaultModel);
    setShowKey(false);
    setIsDefaultConnect(providers.length === 0);
    setTestResultMsg(null);
  };

  const handleTestKeyConnection = async () => {
    if (!selectedCatalog || !apiKeyInput.trim()) return;
    setTestingConnect(true);
    setTestResultMsg(null);
    try {
      const tempType = selectedCatalog.type;
      const resp = await fetch('/api/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerType: tempType === 'llama' || tempType === 'mistral' || tempType === 'qwen' || tempType === 'glm' ? 'openai' : tempType,
          label: `${selectedCatalog.label} (Test)`,
          modelName: modelIdInput.trim() || selectedCatalog.defaultModel,
          baseUrl: baseUrlInput.trim() || undefined,
          apiKey: apiKeyInput.trim(),
          isDefault: false,
        }),
      });
      const data = (await resp.json()) as { provider?: { id?: number }; error?: string };
      if (!resp.ok || !data.provider?.id) {
        throw new Error(data.error || 'Authentication failed. Check your API key.');
      }
      const testResp = await fetch(`/api/providers/${data.provider.id}/test`, { method: 'POST' });
      const testData = (await testResp.json()) as { ok: boolean; message: string };
      await fetch(`/api/providers/${data.provider.id}`, { method: 'DELETE' });

      setTestResultMsg({
        ok: testData.ok,
        text: testData.message || (testData.ok ? 'Connection verified successfully!' : 'Connection test failed.'),
      });
    } catch (err) {
      setTestResultMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTestingConnect(false);
    }
  };

  const handleFinalConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCatalog) return;
    const type = selectedCatalog.type;
    const resolvedType =
      type === 'llama' || type === 'mistral' || type === 'qwen' || type === 'glm' ? 'openai' : type;

    await onAddProvider({
      providerType: resolvedType,
      label: selectedCatalog.label,
      modelName: modelIdInput.trim() || selectedCatalog.defaultModel,
      baseUrl: baseUrlInput.trim() || undefined,
      apiKey: apiKeyInput.trim(),
      isDefault: isDefaultConnect,
    });
    setSelectedCatalog(null);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-white p-5 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">Unified Connector Marketplace</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Connect official AI providers, rotate encrypted API credentials, and configure fallback models for RoxForge AI.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700 tabular-nums">
            {usageTotalTokens.toLocaleString()} / {monthlyTokenLimit.toLocaleString()} tokens
          </div>
        </div>

        {/* Search & Filter */}
        <div className="relative max-w-sm">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search AI connectors (OpenAI, Gemini, Claude...)"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 text-xs text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
          />
        </div>

        {/* Connected Providers Summary */}
        <div className="space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Active Connectors ({providers.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {providers.map((p) => {
              const stats = usageByProvider[p.providerType.toLowerCase()];
              return (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3 shadow-2xs hover:border-violet-300 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900 truncate">{p.label}</span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                          p.healthStatus === 'healthy'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {p.healthStatus}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 truncate">
                      Model: {p.modelName}
                    </div>
                    <div className="font-mono text-[11px] text-slate-400">
                      Key Hint: {p.keyHint} {stats ? `· ${stats.requests} calls` : ''}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={async () => {
                        setBusyId(p.id);
                        await onTestProvider(p.id);
                        setBusyId(null);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {busyId === p.id ? 'Testing...' : 'Test'}
                    </button>
                    {!p.isDefault && (
                      <button
                        type="button"
                        onClick={() => onUpdateProvider(p.id, { isDefault: true })}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Default
                      </button>
                    )}
                    {p.providerType !== 'gemini' && (
                      <button
                        type="button"
                        onClick={() => onDeleteProvider(p.id)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                      >
                        Disconnect
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Catalog Marketplace Grid */}
        <div className="space-y-3 pt-4 border-t border-slate-200">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Available AI Connectors Marketplace
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCatalog.map((catalog) => {
              const isConnected = providers.some(
                (p) => p.providerType.toLowerCase() === catalog.type.toLowerCase() || (catalog.type === 'llama' && p.providerType === 'openai'),
              );
              return (
                <div
                  key={catalog.type}
                  className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4 shadow-2xs hover:border-violet-300 transition-all"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className={`h-10 w-10 rounded-xl ${catalog.logoBg} flex items-center justify-center font-bold text-xs shadow-xs`}>
                        {catalog.badgeText}
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          isConnected
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isConnected ? 'Connected' : 'Available'}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h2 className="font-display font-semibold text-sm text-slate-900">{catalog.label}</h2>
                      <p className="text-xs text-slate-500 leading-relaxed">{catalog.description}</p>
                    </div>

                    <div className="font-mono text-[11px] text-violet-700 bg-violet-50/70 rounded-lg px-2.5 py-1">
                      Default: {catalog.defaultModel}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenConnectModal(catalog)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-900 hover:text-white transition-colors"
                  >
                    {isConnected ? 'Configure / Rotate Key' : 'Connect Provider'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Smart Connect Modal */}
        {selectedCatalog && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Connect Provider Modal"
          >
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div className="flex items-center gap-2.5">
                  <div className={`h-8 w-8 rounded-lg ${selectedCatalog.logoBg} flex items-center justify-center text-xs font-bold`}>
                    {selectedCatalog.badgeText}
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-sm text-slate-900">
                      Connect {selectedCatalog.label}
                    </h3>
                    <p className="text-[11px] text-slate-500">Secure AES-256-GCM server storage</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCatalog(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleFinalConnect} className="p-5 space-y-4">
                {selectedCatalog.type === 'custom' && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700">API Base URL (HTTPS)</label>
                    <input
                      type="url"
                      value={baseUrlInput}
                      onChange={(e) => setBaseUrlInput(e.target.value)}
                      placeholder="https://api.example.com/v1"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:outline-none"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700">Model Identifier</label>
                  <input
                    type="text"
                    value={modelIdInput}
                    onChange={(e) => setModelIdInput(e.target.value)}
                    placeholder={selectedCatalog.defaultModel}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700">API Key</label>
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="text-[11px] text-violet-700 hover:underline"
                    >
                      {showKey ? 'Hide' : 'Show'} Key
                    </button>
                  </div>
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="sk-..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:outline-none"
                  />
                </div>

                {testResultMsg && (
                  <div
                    className={`rounded-xl px-3 py-2 text-xs ${
                      testResultMsg.ok
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border border-rose-200 text-rose-800'
                    }`}
                  >
                    {testResultMsg.text}
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={isDefaultConnect}
                      onChange={(e) => setIsDefaultConnect(e.target.checked)}
                      className="h-3.5 w-3.5 accent-violet-600"
                    />
                    <span>Set as default workspace provider</span>
                  </label>
                  <button
                    type="button"
                    disabled={testingConnect || !apiKeyInput.trim()}
                    onClick={handleTestKeyConnection}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {testingConnect ? 'Testing...' : 'Test Connection'}
                  </button>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setSelectedCatalog(null)}
                    className="rounded-xl px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!apiKeyInput.trim()}
                    className="rounded-xl rox-accent-btn px-5 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    Connect &amp; Save
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Settings & Private Platform Super Admin View                               */
/* -------------------------------------------------------------------------- */

interface SuperAdminOverviewData {
  metrics: {
    totalProjects: number;
    liveProjects: number;
    totalTokensUsed: number;
    totalRequests: number;
  };
  systemHealth: {
    dbStatus: string;
    dbLatencyMs: number;
    geminiConfigured: boolean;
    uptimeSeconds: number;
  };
  projects: Array<{
    id: number;
    name: string;
    slug: string;
    appType: string;
    status: string;
    activeVersion: number;
    hasAutoAdmin: boolean;
  }>;
  providers: AiProviderItem[];
  systemLogs: AuditLogRecord[];
  platformConfig: Record<string, unknown>;
}

interface WorkspaceSettingsViewProps {
  activeBundle: ProjectDetailsBundle | null;
  githubStatus: GithubConnectionStatus;
  onOpenGithubModal: () => void;
  onSaveProjectConfig: (payload: {
    customDomain?: string;
    newEnvKey?: string;
    newEnvValue?: string;
    scope?: 'production' | 'preview' | 'all';
  }) => Promise<void>;
  onConnectGithub: (repo: string, branch: string) => Promise<void>;
  onUpdateProvider: (
    providerId: number,
    payload: { modelName?: string; isDefault?: boolean },
  ) => Promise<void>;
  onOpenProject: (projectId: number) => Promise<void>;
  onRefreshBootstrap: () => Promise<void>;
  superAdminToken: string | null;
  onSetSuperAdminToken: (token: string | null) => void;
}

export function WorkspaceSettingsView({
  activeBundle,
  githubStatus,
  onOpenGithubModal,
  onSaveProjectConfig,
  onConnectGithub,
  onUpdateProvider,
  onOpenProject,
  onRefreshBootstrap,
  superAdminToken,
  onSetSuperAdminToken,
}: WorkspaceSettingsViewProps) {
  const [subTab, setSubTab] = useState<'project' | 'super-admin'>('project');
  const [customDomain, setCustomDomain] = useState(activeBundle?.project.customDomain ?? '');
  const [envKey, setEnvKey] = useState('');
  const [envValue, setEnvValue] = useState('');
  const [githubRepo, setGithubRepo] = useState(activeBundle?.project.githubRepo ?? '');
  const [githubBranch, setGithubBranch] = useState(
    activeBundle?.project.githubBranch ?? 'main',
  );

  // Super Admin Vault
  const [saConfigured, setSaConfigured] = useState<boolean | null>(null);
  const [saPasscode, setSaPasscode] = useState('');
  const [saConfirm, setSaConfirm] = useState('');
  const [saError, setSaError] = useState<string | null>(null);
  const [saLoading, setSaLoading] = useState(false);
  const [saOverview, setSaOverview] = useState<SuperAdminOverviewData | null>(null);

  useEffect(() => {
    setCustomDomain(activeBundle?.project.customDomain ?? '');
    setGithubRepo(activeBundle?.project.githubRepo ?? '');
    setGithubBranch(activeBundle?.project.githubBranch ?? 'main');
  }, [activeBundle?.project]);

  const fetchSuperAdminOverview = async (token: string) => {
    setSaLoading(true);
    try {
      const resp = await fetch('/api/super-admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 401) {
        onSetSuperAdminToken(null);
        return;
      }
      if (!resp.ok) throw new Error('Failed to load Super Admin console.');
      const json = (await resp.json()) as SuperAdminOverviewData;
      setSaOverview(json);
    } catch (err) {
      setSaError(err instanceof Error ? err.message : 'Unable to load Super Admin console.');
    } finally {
      setSaLoading(false);
    }
  };

  useEffect(() => {
    if (subTab !== 'super-admin') return;
    let cancelled = false;
    const init = async () => {
      setSaError(null);
      try {
        const res = await fetch('/api/super-admin/status');
        const json = (await res.json()) as { configured?: boolean };
        if (!cancelled) setSaConfigured(Boolean(json.configured));
        if (superAdminToken && !cancelled) {
          await fetchSuperAdminOverview(superAdminToken);
        }
      } catch {
        if (!cancelled) setSaError('Unable to reach Super Admin endpoint.');
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [subTab, superAdminToken]);

  const handleClaimOrUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaError(null);
    if (saConfigured === false && saPasscode !== saConfirm) {
      setSaError('Passcodes do not match.');
      return;
    }
    setSaLoading(true);
    try {
      const url = saConfigured ? '/api/super-admin/unlock' : '/api/super-admin/claim';
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: saPasscode }),
      });
      const json = (await resp.json()) as { token?: string; error?: string };
      if (!resp.ok || !json.token) {
        setSaError(json.error || 'Verification failed.');
        return;
      }
      setSaPasscode('');
      setSaConfirm('');
      setSaConfigured(true);
      onSetSuperAdminToken(json.token);
    } catch {
      setSaError('Network error while authenticating.');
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

  const handleSuperAdminDeleteProject = async (projectId: number) => {
    if (!superAdminToken) return;
    const resp = await fetch(`/api/super-admin/projects/${projectId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    if (resp.ok) {
      await Promise.all([fetchSuperAdminOverview(superAdminToken), onRefreshBootstrap()]);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-white p-5 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">Workspace Settings</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure deployment domains, encrypted environment secrets, and private owner-only Super Admin controls.
            </p>
          </div>
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setSubTab('project')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                subTab === 'project' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Project &amp; Deploy
            </button>
            <button
              type="button"
              onClick={() => setSubTab('super-admin')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                subTab === 'super-admin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Lock className="h-3.5 w-3.5 text-violet-600" />
              <span>Platform Super Admin</span>
            </button>
          </div>
        </div>

        {subTab === 'project' && (
          <div className="space-y-5">
            {!activeBundle ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-xs text-slate-500">
                Select or generate a project to configure its custom domain, environment variables, and GitHub sync.
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Globe className="h-4 w-4 text-blue-600" />
                    <span>
                      Custom Domain &amp; Encrypted Environment Secrets ({activeBundle.project.name})
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      value={customDomain}
                      onChange={(e) => setCustomDomain(e.target.value)}
                      placeholder="app.yourdomain.com"
                      className="sm:col-span-2 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => onSaveProjectConfig({ customDomain })}
                      className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      Save Domain
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-slate-100">
                    <input
                      type="text"
                      value={envKey}
                      onChange={(e) => setEnvKey(e.target.value)}
                      placeholder="STRIPE_SECRET_KEY"
                      className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900"
                    />
                    <input
                      type="password"
                      value={envValue}
                      onChange={(e) => setEnvValue(e.target.value)}
                      placeholder="Secret value"
                      className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900"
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
                      className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
                    >
                      Encrypt &amp; Add Variable
                    </button>
                  </div>

                  {activeBundle.project.envVarsJson.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {activeBundle.project.envVarsJson.map((ev) => (
                        <span
                          key={ev.key}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-700"
                        >
                          {ev.key}={ev.maskedValue}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FolderGit2 className="h-4 w-4 text-slate-700" />
                      <span className="text-xs font-semibold text-slate-900">
                        GitHub Integration &amp; Auto-Commit
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          githubStatus.connected
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {githubStatus.connected
                          ? `Connected (@${githubStatus.username})`
                          : 'Disconnected'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenGithubModal}
                      className="rounded-xl rox-accent-btn px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      Open GitHub Sync &amp; Push
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      value={githubRepo}
                      onChange={(e) => setGithubRepo(e.target.value)}
                      placeholder="org/repository"
                      className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900"
                    />
                    <input
                      type="text"
                      value={githubBranch}
                      onChange={(e) => setGithubBranch(e.target.value)}
                      placeholder="main"
                      className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onConnectGithub(githubRepo.trim(), githubBranch.trim() || 'main')
                      }
                      className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
                    >
                      Link Repository
                    </button>
                  </div>
                  {activeBundle.project.githubRepo && (
                    <div className="text-[11px] font-mono text-slate-500">
                      Active target: {activeBundle.project.githubRepo}@{activeBundle.project.githubBranch} · Auto-commit:{' '}
                      {activeBundle.project.githubAutoCommit ? 'Enabled' : 'Disabled'}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {subTab === 'super-admin' && (
          <div className="space-y-5">
            {!superAdminToken ? (
              <form
                onSubmit={handleClaimOrUnlock}
                className="rounded-2xl border border-slate-200 bg-slate-50 p-6 max-w-md mx-auto space-y-3.5"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <ShieldAlert className="h-4 w-4 text-violet-600" />
                  <span>
                    {saConfigured === false
                      ? 'Initialize Owner Super Admin Passcode'
                      : 'Unlock Private Super Admin Panel'}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  {saConfigured === false
                    ? 'Set an owner-only passcode (minimum 8 characters) to authorize Platform Super Admin controls.'
                    : 'Enter your private owner passcode to manage AI models, projects, system health, and security logs.'}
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
                  placeholder="Owner Passcode"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                />
                {saConfigured === false && (
                  <input
                    type="password"
                    value={saConfirm}
                    onChange={(e) => setSaConfirm(e.target.value)}
                    placeholder="Confirm Passcode"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                )}
                <button
                  type="submit"
                  disabled={saLoading || saPasscode.length < 4}
                  className="w-full rounded-xl rox-accent-btn py-2.5 text-xs font-semibold text-white disabled:opacity-55"
                >
                  {saLoading
                    ? 'Authorizing...'
                    : saConfigured === false
                      ? 'Claim & Open Super Admin'
                      : 'Unlock Super Admin'}
                </button>
              </form>
            ) : (
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <ShieldCheck className="h-4 w-4" />
                    Owner Session Verified (Server HMAC Bearer)
                  </span>
                  <button
                    type="button"
                    onClick={() => onSetSuperAdminToken(null)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Lock Super Admin
                  </button>
                </div>

                {saOverview && (
                  <>
                    {/* Usage & System Health */}
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                      <div className="rounded-xl border border-slate-200 p-4">
                        <div className="text-slate-500">System Health</div>
                        <div className="mt-1 flex items-center gap-1.5 font-semibold text-emerald-700">
                          <Activity className="h-3.5 w-3.5" />
                          <span>
                            {saOverview.systemHealth.dbStatus.toUpperCase()} (
                            {saOverview.systemHealth.dbLatencyMs}ms DB)
                          </span>
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-200 p-4">
                        <div className="text-slate-500">Projects / Live</div>
                        <div className="mt-1 font-display text-lg font-semibold text-slate-900 tabular-nums">
                          {saOverview.metrics.totalProjects} / {saOverview.metrics.liveProjects}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-200 p-4">
                        <div className="text-slate-500">AI Requests / Tokens</div>
                        <div className="mt-1 font-display text-lg font-semibold text-slate-900 tabular-nums">
                          {saOverview.metrics.totalRequests} ·{' '}
                          {saOverview.metrics.totalTokensUsed.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-200 p-4">
                        <div className="text-slate-500">Server Runtime</div>
                        <div className="mt-1 font-mono text-xs text-slate-800">
                          Uptime {saOverview.systemHealth.uptimeSeconds}s · Gemini{' '}
                          {saOverview.systemHealth.geminiConfigured ? 'Ready' : 'Missing Key'}
                        </div>
                      </div>
                    </div>

                    {/* Provider & Model Config + Platform Settings */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 text-xs">
                        <div className="font-semibold text-slate-900">
                          AI Provider &amp; Model Configuration
                        </div>
                        <div className="space-y-2">
                          {saOverview.providers.map((prov) => (
                            <div
                              key={prov.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900 truncate">
                                  {prov.label}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500">
                                  {prov.modelName} ({prov.healthStatus})
                                </div>
                              </div>
                              {!prov.isDefault && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onUpdateProvider(prov.id, { isDefault: true });
                                    await fetchSuperAdminOverview(superAdminToken);
                                  }}
                                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                >
                                  Make Default
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
                        <div className="font-semibold text-slate-900">Platform Settings</div>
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
                    </div>

                    {/* Project Management */}
                    <div className="rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-slate-900">
                        <Database className="h-3.5 w-3.5 text-blue-600" />
                        <span>Project Management ({saOverview.projects.length})</span>
                      </div>
                      <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
                        {saOverview.projects.map((p) => (
                          <div
                            key={p.id}
                            className="py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-slate-900">{p.name}</span>
                              <span className="ml-2 font-mono text-[11px] text-slate-500">
                                {p.appType} · v{p.activeVersion} · {p.status}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => onOpenProject(p.id)}
                                className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                              >
                                Inspect
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSuperAdminDeleteProject(p.id)}
                                className="rounded border border-slate-200 px-2 py-1 text-[11px] text-rose-600 hover:bg-rose-50"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Security & Audit Logs */}
                    <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                      <div className="text-xs font-semibold text-slate-900">
                        Security &amp; Audit Logs
                      </div>
                      <div className="max-h-48 overflow-y-auto space-y-1.5 text-[11px]">
                        {saOverview.systemLogs.map((log) => (
                          <div
                            key={log.id}
                            className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5"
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
  );
}
