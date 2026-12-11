import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BookOpen,
  CheckCircle2,
  CreditCard,
  GitBranch,
  Globe,
  KeyRound,
  Rocket,
  Settings,
  Trash2,
} from 'lucide-react';
import type {
  BillingInvoice,
  ProjectDetailsBundle,
  ProjectRecord,
  SubscriptionPlan,
  UserProfile,
} from '../../types/roxforge.ts';
import { formatCompactNumber, formatCurrencyCents } from '../../utils/forgeLogic.ts';

export function GitHubIntegrationView({
  isSignedIn,
  onSignIn,
  projects,
  onConnectGitHub,
}: {
  isSignedIn: boolean;
  onSignIn: () => void;
  projects: ProjectRecord[];
  onConnectGitHub: (projectId: number, repo: string, branch: string) => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<number>(projects[0]?.id ?? 0);
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState('main');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const selected = projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setMessage(null);
    try {
      await onConnectGitHub(selected.id, repo.trim(), branch.trim() || 'main');
      setMessage({ type: 'success', text: `Connected ${repo.trim()} (${branch || 'main'}).` });
      setRepo('');
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to connect GitHub repository.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">GitHub Integration</h1>
        <p className="text-sm text-slate-400">
          Bind generated workspaces to GitHub repositories and track branch synchronization.
        </p>
      </div>

      {!isSignedIn ? (
        <div className="rox-glass-subtle rounded-2xl p-6 flex items-center justify-between gap-4">
          <p className="text-sm text-slate-300">
            Sign in with Google to link your generated projects to GitHub repositories.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="rounded-xl rox-glow-btn px-4 py-2 text-xs font-semibold text-white shrink-0"
          >
            Sign In
          </button>
        </div>
      ) : projects.length === 0 ? (
        <div className="rox-glass-subtle rounded-2xl p-6 text-sm text-slate-300">
          Create a project first to connect a GitHub repository.
        </div>
      ) : (
        <div className="rox-glass rounded-2xl p-6 space-y-5 max-w-2xl">
          {message && (
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs ${
                message.type === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              }`}
            >
              {message.text}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="gh-project" className="block text-xs text-slate-300 mb-1.5">
                Project Workspace
              </label>
              <select
                id="gh-project"
                value={selected?.id}
                onChange={(e) => setSelectedId(Number(e.target.value))}
                className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 text-sm text-white"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.githubRepo ? `(${p.githubRepo})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="gh-repo" className="block text-xs text-slate-300 mb-1.5">
                  Repository (owner/repo)
                </label>
                <input
                  id="gh-repo"
                  type="text"
                  value={repo}
                  onChange={(e) => setRepo(e.target.value)}
                  placeholder="acme-org/nexuspay-app"
                  className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 font-mono text-sm text-white"
                />
              </div>
              <div>
                <label htmlFor="gh-branch" className="block text-xs text-slate-300 mb-1.5">
                  Branch
                </label>
                <input
                  id="gh-branch"
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 font-mono text-sm text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl rox-glow-btn px-4 py-2.5 text-xs font-semibold text-white"
            >
              <GitBranch className="h-4 w-4" />
              <span>Connect Repository</span>
            </button>
          </form>

          {selected?.githubRepo && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
              Active Link: <span className="font-mono">{selected.githubRepo}</span> on branch{' '}
              <span className="font-mono">{selected.githubBranch}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function DeploymentsView({
  isSignedIn,
  onSignIn,
  projects,
  activeBundle,
  onSelectProject,
  onDeployProject,
  onSaveDomainEnv,
}: {
  isSignedIn: boolean;
  onSignIn: () => void;
  projects: ProjectRecord[];
  activeBundle: ProjectDetailsBundle | null;
  onSelectProject: (id: number) => void;
  onDeployProject: () => Promise<void>;
  onSaveDomainEnv: (
    projectId: number,
    payload: { customDomain?: string; newEnvKey?: string; newEnvValue?: string },
  ) => Promise<void>;
}) {
  const [domainInput, setDomainInput] = useState(activeBundle?.project.customDomain ?? '');
  const [envKey, setEnvKey] = useState('');
  const [envVal, setEnvVal] = useState('');
  const [deploying, setDeploying] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setDomainInput(activeBundle?.project.customDomain ?? '');
  }, [activeBundle?.project.id, activeBundle?.project.customDomain]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Deployments, Domains &amp; Environment Variables
          </h1>
          <p className="text-sm text-slate-400">
            Verify builds before going live, bind custom domains, and store encrypted environment variables.
          </p>
        </div>
        {isSignedIn && activeBundle && (
          <button
            type="button"
            disabled={deploying}
            onClick={async () => {
              setDeploying(true);
              setNotice(null);
              try {
                await onDeployProject();
                setNotice({
                  type: 'success',
                  text: 'Build verification passed and deployment published.',
                });
              } catch (err: unknown) {
                setNotice({
                  type: 'error',
                  text: err instanceof Error ? err.message : 'Deployment verification failed.',
                });
              } finally {
                setDeploying(false);
              }
            }}
            className="inline-flex items-center gap-2 rounded-xl rox-glow-btn px-4 py-2.5 text-sm font-semibold text-white shrink-0"
          >
            <Rocket className="h-4 w-4" />
            <span>{deploying ? 'Running Build Verification...' : 'Run Verified Deployment'}</span>
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            notice.type === 'error'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {!isSignedIn ? (
        <div className="rox-glass-subtle rounded-2xl p-6 flex items-center justify-between">
          <span className="text-sm text-slate-300">
            Sign in with Google to trigger verified builds and manage custom domains.
          </span>
          <button
            type="button"
            onClick={onSignIn}
            className="rounded-xl rox-glow-btn px-4 py-2 text-xs font-semibold text-white"
          >
            Sign In
          </button>
        </div>
      ) : projects.length === 0 ? (
        <div className="rox-glass-subtle rounded-2xl p-6 text-sm text-slate-300">
          No projects found yet.
        </div>
      ) : (
        activeBundle && (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <label htmlFor="dep-proj" className="text-xs text-slate-400">
                Project:
              </label>
              <select
                id="dep-proj"
                value={activeBundle.project.id}
                onChange={(e) => onSelectProject(Number(e.target.value))}
                className="rounded-xl border border-violet-500/35 bg-[#080614] px-3 py-2 text-sm font-semibold text-white"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Custom Domain & Env Vars */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await onSaveDomainEnv(activeBundle.project.id, {
                    customDomain: domainInput,
                    newEnvKey: envKey || undefined,
                    newEnvValue: envVal || undefined,
                  });
                  setEnvKey('');
                  setEnvVal('');
                  setNotice({ type: 'success', text: 'Domain and encrypted variables saved.' });
                }}
                className="rox-glass-subtle rounded-2xl p-5 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-cyan-300" />
                  <h2 className="font-display text-sm font-semibold text-white">
                    Custom Domain &amp; Encrypted Environment Variables
                  </h2>
                </div>

                <div>
                  <label htmlFor="custom-domain" className="block text-xs text-slate-300 mb-1">
                    Custom Domain
                  </label>
                  <input
                    id="custom-domain"
                    type="text"
                    value={domainInput}
                    onChange={(e) => setDomainInput(e.target.value)}
                    placeholder="app.yourdomain.com"
                    className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 font-mono text-xs text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={envKey}
                    onChange={(e) => setEnvKey(e.target.value)}
                    placeholder="ENV_KEY_NAME"
                    className="rounded-xl border border-white/15 bg-[#080614] px-3 py-2 font-mono text-xs text-white"
                  />
                  <input
                    type="password"
                    value={envVal}
                    onChange={(e) => setEnvVal(e.target.value)}
                    placeholder="Secret value"
                    className="rounded-xl border border-white/15 bg-[#080614] px-3 py-2 font-mono text-xs text-white"
                  />
                </div>

                <button
                  type="submit"
                  className="rounded-xl border border-violet-500/35 bg-violet-600/25 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-600/40"
                >
                  Save Deployment Config
                </button>

                {activeBundle.project.envVarsJson.length > 0 && (
                  <div className="pt-2 space-y-1">
                    {activeBundle.project.envVarsJson.map((ev) => (
                      <div
                        key={ev.key}
                        className="flex justify-between font-mono text-[11px] text-slate-300 bg-white/[0.03] px-3 py-1.5 rounded-lg"
                      >
                        <span>{ev.key}</span>
                        <span className="text-slate-400">{ev.maskedValue}</span>
                      </div>
                    ))}
                  </div>
                )}
              </form>

              {/* Deployment History */}
              <div className="rox-glass-subtle rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-sm font-semibold text-white">
                  Deployment History &amp; Build Verification Logs
                </h2>
                {activeBundle.deployments.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No deployments executed yet for this project.
                  </p>
                ) : (
                  <div className="space-y-3 max-h-80 overflow-y-auto">
                    {activeBundle.deployments.map((dep) => (
                      <div
                        key={dep.id}
                        className="rounded-xl border border-white/10 bg-[#080614] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono text-white">
                            v{dep.versionNumber} · {dep.environment}
                          </span>
                          <span
                            className={`font-semibold capitalize ${
                              dep.status === 'verified' ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {dep.status}
                          </span>
                        </div>
                        {dep.deployUrl && (
                          <div className="font-mono text-[11px] text-cyan-300">{dep.deployUrl}</div>
                        )}
                        <pre className="text-[11px] font-mono text-slate-400 whitespace-pre-wrap">
                          {dep.buildLogs}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
}

export function AnalyticsView({
  isSignedIn,
  onSignIn,
  loadAnalytics,
}: {
  isSignedIn: boolean;
  onSignIn: () => void;
  loadAnalytics: () => Promise<{
    totalProjects: number;
    liveProjects: number;
    totalDeployments: number;
    verifiedDeployments: number;
    totalTokens: number;
    avgLatencyMs: number;
    byProvider: Record<string, { calls: number; tokens: number; fallbacks: number }>;
  }>;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadAnalytics>> | null>(null);

  useEffect(() => {
    if (isSignedIn) {
      loadAnalytics().then(setData).catch(console.error);
    }
  }, [isSignedIn, loadAnalytics]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Workspace Analytics</h1>
        <p className="text-sm text-slate-400">
          Real-time telemetry across project deployments, AI model latencies, and token consumption.
        </p>
      </div>

      {!isSignedIn ? (
        <div className="rox-glass-subtle rounded-2xl p-6 flex items-center justify-between">
          <span className="text-sm text-slate-300">
            Sign in with Google to inspect your workspace analytics.
          </span>
          <button
            type="button"
            onClick={onSignIn}
            className="rounded-xl rox-glow-btn px-4 py-2 text-xs font-semibold text-white"
          >
            Sign In
          </button>
        </div>
      ) : !data ? (
        <div className="rox-glass-subtle rounded-2xl p-6 text-xs text-slate-300">
          Loading PostgreSQL analytics...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rox-glass-subtle rounded-2xl p-4">
              <div className="text-xs text-slate-400">Live Projects</div>
              <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                {data.liveProjects} / {data.totalProjects}
              </div>
            </div>
            <div className="rox-glass-subtle rounded-2xl p-4">
              <div className="text-xs text-slate-400">Verified Deployments</div>
              <div className="mt-1 font-display text-2xl font-bold text-emerald-400 tabular-nums">
                {data.verifiedDeployments} / {data.totalDeployments}
              </div>
            </div>
            <div className="rox-glass-subtle rounded-2xl p-4">
              <div className="text-xs text-slate-400">Total Tokens Consumed</div>
              <div className="mt-1 font-display text-2xl font-bold text-cyan-300 tabular-nums">
                {formatCompactNumber(data.totalTokens)}
              </div>
            </div>
            <div className="rox-glass-subtle rounded-2xl p-4">
              <div className="text-xs text-slate-400">Avg AI Latency</div>
              <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                {data.avgLatencyMs}ms
              </div>
            </div>
          </div>

          <div className="rox-glass-subtle rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-cyan-300" />
              <h2 className="font-display text-sm font-semibold text-white">
                Provider Breakdown
              </h2>
            </div>
            {Object.keys(data.byProvider).length === 0 ? (
              <p className="text-xs text-slate-400">No AI invocations recorded yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {Object.entries(data.byProvider).map(([prov, stats]) => (
                  <div
                    key={prov}
                    className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs"
                  >
                    <div className="font-semibold capitalize text-white">{prov}</div>
                    <div className="mt-1 font-mono text-slate-300 tabular-nums">
                      {stats.calls} calls · {stats.tokens.toLocaleString()} tokens
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function BillingView({
  user,
  plans,
  invoices,
  onSignIn,
  onSubscribe,
}: {
  user: UserProfile | null;
  plans: SubscriptionPlan[];
  invoices: BillingInvoice[];
  onSignIn: () => void;
  onSubscribe: (planId: string) => Promise<void>;
}) {
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Billing &amp; Plans</h1>
        <p className="text-sm text-slate-400">
          Plan limits are dynamically enforced and configurable from Platform Super Admin.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {plans.map((plan) => {
          const isCurrent = user?.planId === plan.id;
          return (
            <article
              key={plan.id}
              className={`rox-glass rounded-2xl p-6 flex flex-col justify-between gap-5 ${
                isCurrent ? 'border-cyan-400/60' : ''
              }`}
            >
              <div>
                <div className="text-xs text-cyan-300 font-medium">{plan.targetAudience}</div>
                <h2 className="mt-1 font-display text-xl font-bold text-white">{plan.name}</h2>
                <div className="mt-2 font-display text-3xl font-bold text-white tabular-nums">
                  {formatCurrencyCents(plan.monthlyPriceCents)}
                  <span className="text-xs font-normal text-slate-400"> / month</span>
                </div>
                <ul className="mt-4 space-y-2 text-xs text-slate-300">
                  {plan.featuresJson.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent || submittingId === plan.id}
                onClick={async () => {
                  if (!user) {
                    onSignIn();
                    return;
                  }
                  setSubmittingId(plan.id);
                  try {
                    await onSubscribe(plan.id);
                  } finally {
                    setSubmittingId(null);
                  }
                }}
                className={`w-full rounded-xl py-2.5 text-xs font-semibold transition-all ${
                  isCurrent
                    ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-200 cursor-default'
                    : 'rox-glow-btn text-white'
                }`}
              >
                {isCurrent
                  ? 'Current Active Plan'
                  : submittingId === plan.id
                  ? 'Updating Plan...'
                  : `Switch to ${plan.name}`}
              </button>
            </article>
          );
        })}
      </div>

      {user && (
        <section className="rox-glass-subtle rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-violet-400" />
            <h2 className="font-display text-sm font-semibold text-white">Billing History</h2>
          </div>
          {invoices.length === 0 ? (
            <p className="text-xs text-slate-400">No invoices recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="py-2 pr-4">Period</th>
                    <th className="py-2 pr-4">Plan</th>
                    <th className="py-2 pr-4 text-right">Amount</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-2.5 pr-4 text-white">{inv.periodLabel}</td>
                      <td className="py-2.5 pr-4 capitalize text-slate-300">{inv.planId}</td>
                      <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-white">
                        {formatCurrencyCents(inv.amountCents)}
                      </td>
                      <td className="py-2.5 capitalize text-emerald-400">{inv.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export function SettingsView({
  user,
  onSignIn,
  onUpdateProfile,
  onDeleteAccount,
}: {
  user: UserProfile | null;
  onSignIn: () => void;
  onUpdateProfile: (displayName: string) => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(user?.displayName ?? '');
  }, [user?.displayName]);

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Workspace Settings</h1>
        <p className="text-sm text-slate-400">
          Manage your profile identity, session security, and account lifecycle.
        </p>
      </div>

      {!user ? (
        <div className="rox-glass-subtle rounded-2xl p-6 flex items-center justify-between">
          <span className="text-sm text-slate-300">Sign in to manage workspace settings.</span>
          <button
            type="button"
            onClick={onSignIn}
            className="rounded-xl rox-glow-btn px-4 py-2 text-xs font-semibold text-white"
          >
            Sign In
          </button>
        </div>
      ) : (
        <>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onUpdateProfile(displayName);
              setSavedMsg('Workspace profile updated.');
            }}
            className="rox-glass rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-cyan-300" />
              <h2 className="font-display text-base font-semibold text-white">User Profile</h2>
            </div>

            {savedMsg && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                {savedMsg}
              </div>
            )}

            <div>
              <label htmlFor="prof-email" className="block text-xs text-slate-400 mb-1">
                Authenticated Email
              </label>
              <input
                id="prof-email"
                type="text"
                disabled
                value={user.email}
                className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-slate-400"
              />
            </div>

            <div>
              <label htmlFor="prof-name" className="block text-xs text-slate-300 mb-1">
                Display Name
              </label>
              <input
                id="prof-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 text-sm text-white"
              />
            </div>

            <button
              type="submit"
              className="rounded-xl rox-glow-btn px-4 py-2 text-xs font-semibold text-white"
            >
              Save Changes
            </button>
          </form>

          <div className="rox-glass-subtle rounded-2xl p-6 border border-rose-500/30 space-y-3">
            <div className="flex items-center gap-2 text-rose-300">
              <AlertCircle className="h-4 w-4" />
              <h2 className="font-display text-sm font-semibold">Delete Account</h2>
            </div>
            <p className="text-xs text-slate-400">
              Permanently deletes your user record, isolated projects, encrypted AI credentials, and deployment history from PostgreSQL.
            </p>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Request Account Deletion</span>
              </button>
            ) : (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onDeleteAccount}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  Confirm Permanent Deletion
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-xl border border-white/15 px-4 py-2 text-xs text-slate-300"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function HelpSupportView() {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">
          Setup Guide &amp; Documentation
        </h1>
        <p className="text-sm text-slate-400">
          Environment variables, Multi-AI orchestration, PostgreSQL isolation, and Auto-Admin architecture reference.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rox-glass rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-cyan-300" />
            <h2 className="font-display text-base font-semibold text-white">
              Environment Variables
            </h2>
          </div>
          <ul className="space-y-2 text-xs text-slate-300 font-mono">
            <li>GEMINI_API_KEY — Server-side Gemini SDK secret</li>
            <li>SQL_HOST / SQL_USER / SQL_PASSWORD / SQL_DB_NAME — Cloud SQL PostgreSQL</li>
            <li>CREDENTIAL_ENCRYPTION_KEY — 64-hex AES-256-GCM key for 3P provider secrets</li>
            <li>SUPER_ADMIN_EMAIL — Platform owner email for Super Admin access</li>
          </ul>
        </div>

        <div className="rox-glass rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-violet-400" />
            <h2 className="font-display text-base font-semibold text-white">
              Architecture Highlights
            </h2>
          </div>
          <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
            <li>• Automatic Admin Panel Generator provisions isolated RBAC, CMS, and audit logs per project.</li>
            <li>• Strict project ownership checks prevent cross-tenant access across API routes.</li>
            <li>• Multi-AI failure fallback automatically routes failed external calls to platform Gemini.</li>
            <li>• Ctrl + K focuses the global workspace search bar from any view.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
