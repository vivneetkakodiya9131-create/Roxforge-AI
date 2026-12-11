import React, { useEffect, useState } from 'react';
import {
  Activity,
  Download,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AuditLogRecord,
  ProjectDetailsBundle,
  ProjectRecord,
  SubscriptionPlan,
  UserProfile,
} from '../../types/roxforge.ts';
import { formatCompactNumber, formatCurrencyCents } from '../../utils/forgeLogic.ts';

interface SuperAdminOverviewData {
  metrics: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    totalProjects: number;
    totalTokensUsed: number;
    mrrCents: number;
    totalInvoicedCents: number;
  };
  users: UserProfile[];
  plans: SubscriptionPlan[];
  systemLogs: AuditLogRecord[];
  platformConfig: Record<string, boolean | string>;
}

interface AdminViewsProps {
  user: UserProfile | null;
  onSignIn: () => void;
  projects: ProjectRecord[];
  activeBundle: ProjectDetailsBundle | null;
  onSelectProject: (projectId: number) => void;
  onAddProjectAdminUser: (
    projectId: number,
    payload: { name: string; email: string; role: string },
  ) => Promise<void>;
  onUpdateProjectAdminUser: (
    projectId: number,
    adminUserId: number,
    updates: { role?: string; status?: string },
  ) => Promise<void>;
  onAddProjectRecord: (
    projectId: number,
    payload: { collectionName: string; title: string; status: string },
  ) => Promise<void>;
  onDeleteProjectRecord: (projectId: number, recordId: number) => Promise<void>;
  onUpdateProjectAdminSettings: (
    projectId: number,
    securityPolicy: {
      require2fa: boolean;
      sessionTimeoutMinutes: number;
      auditTrailEnabled: boolean;
      ipAllowlistOnly: boolean;
    },
  ) => Promise<void>;
  loadSuperAdminOverview: () => Promise<SuperAdminOverviewData>;
  onSuperAdminUpdateUser: (
    userId: number,
    updates: { status?: 'active' | 'suspended'; planId?: string },
  ) => Promise<void>;
  onSuperAdminUpdatePlan: (
    planId: string,
    updates: { monthlyPriceCents?: number; projectLimit?: number; monthlyTokenLimit?: number },
  ) => Promise<void>;
  onSuperAdminUpdateSettings: (config: Record<string, boolean | string>) => Promise<void>;
}

export function AdminPanelView({
  user,
  onSignIn,
  projects,
  activeBundle,
  onSelectProject,
  onAddProjectAdminUser,
  onUpdateProjectAdminUser,
  onAddProjectRecord,
  onDeleteProjectRecord,
  onUpdateProjectAdminSettings,
  loadSuperAdminOverview,
  onSuperAdminUpdateUser,
  onSuperAdminUpdatePlan,
  onSuperAdminUpdateSettings,
}: AdminViewsProps) {
  const [adminLevel, setAdminLevel] = useState<'project' | 'super'>(
    user?.role === 'super_admin' ? 'project' : 'project',
  );
  const [projectSubTab, setProjectSubTab] = useState<
    'users' | 'content' | 'security' | 'logs'
  >('users');

  // Project Admin forms
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminRole, setNewAdminRole] = useState('Editor');
  const [newRecordCol, setNewRecordCol] = useState('Pages & Content');
  const [newRecordTitle, setNewRecordTitle] = useState('');

  // Super Admin state
  const [superData, setSuperData] = useState<SuperAdminOverviewData | null>(null);
  const [superLoading, setSuperLoading] = useState(false);
  const [superError, setSuperError] = useState<string | null>(null);

  useEffect(() => {
    if (adminLevel === 'super' && user?.role === 'super_admin') {
      setSuperLoading(true);
      setSuperError(null);
      loadSuperAdminOverview()
        .then(setSuperData)
        .catch((err) =>
          setSuperError(err instanceof Error ? err.message : 'Failed to load Super Admin data.'),
        )
        .finally(() => setSuperLoading(false));
    }
  }, [adminLevel, user?.role, loadSuperAdminOverview]);

  const exportProjectReportCsv = () => {
    if (!activeBundle) return;
    const rows = [
      ['Type', 'Label', 'Detail', 'Timestamp'].join(','),
      ...activeBundle.auditLogs.map((l) =>
        [
          'Audit',
          JSON.stringify(l.action),
          JSON.stringify(l.details),
          JSON.stringify(l.createdAt),
        ].join(','),
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeBundle.project.slug}-admin-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Two-Level Administration Architecture
          </h1>
          <p className="text-sm text-slate-400">
            Manage strictly isolated per-project Admin Dashboards, or access Platform Super Admin controls if authorized.
          </p>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl bg-white/[0.04] p-1 border border-white/10 w-fit">
          <button
            type="button"
            onClick={() => setAdminLevel('project')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              adminLevel === 'project'
                ? 'bg-violet-600 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Project Admin Console
          </button>
          <button
            type="button"
            onClick={() => setAdminLevel('super')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              adminLevel === 'super'
                ? 'bg-cyan-600 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Platform Super Admin
          </button>
        </div>
      </div>

      {!user ? (
        <div className="rox-glass rounded-2xl p-8 text-center space-y-4">
          <Lock className="h-8 w-8 text-cyan-300 mx-auto" />
          <h2 className="font-display text-lg font-semibold text-white">
            Authentication Required for Admin Controls
          </h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Sign in with Google to administer your isolated project dashboards, RBAC permissions, and database records.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="rounded-xl rox-glow-btn px-5 py-2.5 text-sm font-semibold text-white"
          >
            Sign In with Google
          </button>
        </div>
      ) : adminLevel === 'project' ? (
        projects.length === 0 ? (
          <div className="rox-glass-subtle rounded-2xl p-8 text-center text-sm text-slate-300">
            Create or clone a project first to manage its auto-generated isolated Admin Dashboard.
          </div>
        ) : (
          <div className="space-y-5">
            {/* Project Selector & Export */}
            <div className="rox-glass rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <label htmlFor="admin-proj-select" className="text-xs text-slate-400">
                  Target Project:
                </label>
                <select
                  id="admin-proj-select"
                  value={activeBundle?.project.id ?? projects[0].id}
                  onChange={(e) => onSelectProject(Number(e.target.value))}
                  className="rounded-xl border border-violet-500/35 bg-[#080614] px-3 py-2 text-sm font-semibold text-white"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-emerald-400">
                  Tenant Isolated (Owner #{user.id})
                </span>
              </div>

              <button
                type="button"
                onClick={exportProjectReportCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5 text-cyan-300" />
                <span>Export CSV Report</span>
              </button>
            </div>

            {activeBundle && (
              <>
                {/* Analytics Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div className="rox-glass-subtle rounded-2xl p-4">
                    <div className="text-xs text-slate-400">Project Admin Users</div>
                    <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                      {activeBundle.adminUsers.length}
                    </div>
                  </div>
                  <div className="rox-glass-subtle rounded-2xl p-4">
                    <div className="text-xs text-slate-400">Managed CMS Records</div>
                    <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                      {activeBundle.adminRecords.length}
                    </div>
                  </div>
                  <div className="rox-glass-subtle rounded-2xl p-4">
                    <div className="text-xs text-slate-400">Daily Active Users</div>
                    <div className="mt-1 font-display text-2xl font-bold text-cyan-300 tabular-nums">
                      {activeBundle.project.adminConfigJson.analyticsSummary.dailyActiveUsers}
                    </div>
                  </div>
                  <div className="rox-glass-subtle rounded-2xl p-4">
                    <div className="text-xs text-slate-400">Audit Events</div>
                    <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                      {activeBundle.auditLogs.length}
                    </div>
                  </div>
                </div>

                {/* Sub-tabs */}
                <div className="flex flex-wrap gap-1.5 rounded-xl bg-white/[0.03] p-1.5 border border-white/10 w-fit">
                  {[
                    { id: 'users', label: 'Users & RBAC' },
                    { id: 'content', label: 'Database & Content' },
                    { id: 'security', label: 'Security Settings' },
                    { id: 'logs', label: 'Activity Logs' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setProjectSubTab(tab.id as typeof projectSubTab)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        projectSubTab === tab.id
                          ? 'bg-violet-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {projectSubTab === 'users' && (
                  <div className="rox-glass-subtle rounded-2xl p-5 space-y-4">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!newAdminName.trim() || !newAdminEmail.includes('@')) return;
                        await onAddProjectAdminUser(activeBundle.project.id, {
                          name: newAdminName.trim(),
                          email: newAdminEmail.trim(),
                          role: newAdminRole,
                        });
                        setNewAdminName('');
                        setNewAdminEmail('');
                      }}
                      className="grid grid-cols-1 sm:grid-cols-4 gap-3 pb-4 border-b border-white/10"
                    >
                      <input
                        type="text"
                        value={newAdminName}
                        onChange={(e) => setNewAdminName(e.target.value)}
                        placeholder="Team member name"
                        aria-label="New project admin user name"
                        className="rounded-xl border border-white/15 bg-[#080614] px-3 py-2 text-xs text-white"
                      />
                      <input
                        type="email"
                        value={newAdminEmail}
                        onChange={(e) => setNewAdminEmail(e.target.value)}
                        placeholder="email@company.com"
                        aria-label="New project admin user email"
                        className="rounded-xl border border-white/15 bg-[#080614] px-3 py-2 text-xs text-white"
                      />
                      <select
                        value={newAdminRole}
                        onChange={(e) => setNewAdminRole(e.target.value)}
                        aria-label="New project admin user role"
                        className="rounded-xl border border-white/15 bg-[#080614] px-3 py-2 text-xs text-white"
                      >
                        <option value="Admin">Admin</option>
                        <option value="Editor">Editor</option>
                        <option value="Analyst">Analyst</option>
                        <option value="Viewer">Viewer</option>
                      </select>
                      <button
                        type="submit"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl rox-glow-btn px-3 py-2 text-xs font-semibold text-white"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add Member</span>
                      </button>
                    </form>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/10 text-slate-400">
                          <tr>
                            <th className="py-2 pr-4">Name</th>
                            <th className="py-2 pr-4">Email</th>
                            <th className="py-2 pr-4">Role</th>
                            <th className="py-2 pr-4">Status</th>
                            <th className="py-2">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {activeBundle.adminUsers.map((au) => (
                            <tr key={au.id}>
                              <td className="py-2.5 pr-4 font-medium text-white">{au.name}</td>
                              <td className="py-2.5 pr-4 text-slate-300">{au.email}</td>
                              <td className="py-2.5 pr-4">
                                <select
                                  aria-label={`Change role for ${au.email}`}
                                  value={au.role}
                                  onChange={(e) =>
                                    onUpdateProjectAdminUser(activeBundle.project.id, au.id, {
                                      role: e.target.value,
                                    })
                                  }
                                  className="rounded-lg border border-white/15 bg-[#080614] px-2 py-1 text-xs text-white"
                                >
                                  <option value="Admin">Admin</option>
                                  <option value="Editor">Editor</option>
                                  <option value="Analyst">Analyst</option>
                                  <option value="Viewer">Viewer</option>
                                </select>
                              </td>
                              <td className="py-2.5 pr-4 capitalize text-emerald-400">
                                {au.status}
                              </td>
                              <td className="py-2.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateProjectAdminUser(activeBundle.project.id, au.id, {
                                      status: au.status === 'active' ? 'suspended' : 'active',
                                    })
                                  }
                                  className="text-xs text-cyan-300 hover:underline"
                                >
                                  {au.status === 'active' ? 'Suspend' : 'Activate'}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {projectSubTab === 'content' && (
                  <div className="rox-glass-subtle rounded-2xl p-5 space-y-4">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!newRecordTitle.trim()) return;
                        await onAddProjectRecord(activeBundle.project.id, {
                          collectionName: newRecordCol.trim() || 'Content',
                          title: newRecordTitle.trim(),
                          status: 'published',
                        });
                        setNewRecordTitle('');
                      }}
                      className="grid grid-cols-1 sm:grid-cols-3 gap-3 pb-4 border-b border-white/10"
                    >
                      <input
                        type="text"
                        value={newRecordCol}
                        onChange={(e) => setNewRecordCol(e.target.value)}
                        placeholder="Collection name"
                        className="rounded-xl border border-white/15 bg-[#080614] px-3 py-2 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={newRecordTitle}
                        onChange={(e) => setNewRecordTitle(e.target.value)}
                        placeholder="New record title..."
                        className="rounded-xl border border-white/15 bg-[#080614] px-3 py-2 text-xs text-white"
                      />
                      <button
                        type="submit"
                        className="rounded-xl rox-glow-btn px-3 py-2 text-xs font-semibold text-white"
                      >
                        Insert Record
                      </button>
                    </form>

                    <div className="space-y-2">
                      {activeBundle.adminRecords.map((rec) => (
                        <div
                          key={rec.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-2.5"
                        >
                          <div>
                            <div className="text-sm font-medium text-white">{rec.title}</div>
                            <div className="text-xs text-slate-400">
                              {rec.collectionName} · {rec.status}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Delete record ${rec.title}`}
                            onClick={() => onDeleteProjectRecord(activeBundle.project.id, rec.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-300"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {projectSubTab === 'security' && (
                  <div className="rox-glass-subtle rounded-2xl p-5 space-y-4">
                    <h3 className="font-display text-sm font-semibold text-white">
                      Isolated Project Admin Security Policy
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {[
                        {
                          key: 'require2fa' as const,
                          label: 'Require Multi-Factor Authentication for Project Admins',
                        },
                        {
                          key: 'auditTrailEnabled' as const,
                          label: 'Log All Admin Mutations to Immutable Audit Trail',
                        },
                        {
                          key: 'ipAllowlistOnly' as const,
                          label: 'Restrict Admin Route to Approved IP Ranges',
                        },
                      ].map((item) => {
                        const policy = activeBundle.project.adminConfigJson.securityPolicy;
                        const enabled = policy[item.key];
                        return (
                          <label
                            key={item.key}
                            className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5 cursor-pointer"
                          >
                            <span className="text-xs text-slate-200">{item.label}</span>
                            <input
                              type="checkbox"
                              checked={enabled}
                              onChange={(e) =>
                                onUpdateProjectAdminSettings(activeBundle.project.id, {
                                  ...policy,
                                  [item.key]: e.target.checked,
                                })
                              }
                              className="h-4 w-4 accent-violet-500"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {projectSubTab === 'logs' && (
                  <div className="rox-glass-subtle rounded-2xl p-5 space-y-2">
                    {activeBundle.auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-white/5 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono text-cyan-300">{log.action}</span>{' '}
                          <span className="text-slate-300">— {log.details}</span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400">
                          {log.actorEmail}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )
      ) : user.role !== 'super_admin' ? (
        <div className="rox-glass rounded-2xl p-8 text-center space-y-3 border border-rose-500/30">
          <ShieldAlert className="h-8 w-8 text-rose-400 mx-auto" />
          <h2 className="font-display text-lg font-semibold text-white">
            Super Admin Access Restricted
          </h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Your account ({user.email}) holds Project Admin privileges. Platform-wide Super Admin telemetry and user governance are restricted to the RoxForge owner.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {superLoading && (
            <div className="rox-glass-subtle rounded-2xl p-6 text-xs text-slate-300">
              Loading Platform Super Admin telemetry...
            </div>
          )}
          {superError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
              {superError}
            </div>
          )}
          {superData && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rox-glass-subtle rounded-2xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Registered Users</span>
                    <Users className="h-4 w-4 text-violet-400" />
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                    {superData.metrics.totalUsers}
                  </div>
                  <div className="text-xs text-emerald-400 mt-0.5 tabular-nums">
                    {superData.metrics.activeUsers} active · {superData.metrics.suspendedUsers} suspended
                  </div>
                </div>

                <div className="rox-glass-subtle rounded-2xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Total Projects</span>
                    <ShieldCheck className="h-4 w-4 text-cyan-400" />
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                    {superData.metrics.totalProjects}
                  </div>
                </div>

                <div className="rox-glass-subtle rounded-2xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Platform MRR</span>
                    <Activity className="h-4 w-4 text-emerald-400" />
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold text-emerald-400 tabular-nums">
                    {formatCurrencyCents(superData.metrics.mrrCents)}
                  </div>
                </div>

                <div className="rox-glass-subtle rounded-2xl p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>AI Token Throughput</span>
                    <UserCheck className="h-4 w-4 text-amber-400" />
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                    {formatCompactNumber(superData.metrics.totalTokensUsed)}
                  </div>
                </div>
              </div>

              {/* User Governance */}
              <section className="rox-glass-subtle rounded-2xl p-5 space-y-3">
                <h2 className="font-display text-base font-semibold text-white">
                  User &amp; Account Governance
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 text-slate-400">
                      <tr>
                        <th className="py-2 pr-4">Email</th>
                        <th className="py-2 pr-4">Role</th>
                        <th className="py-2 pr-4">Plan</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {superData.users.map((u) => (
                        <tr key={u.id}>
                          <td className="py-2.5 pr-4 text-white">{u.email}</td>
                          <td className="py-2.5 pr-4 font-mono text-cyan-300">{u.role}</td>
                          <td className="py-2.5 pr-4 capitalize">{u.planId}</td>
                          <td className="py-2.5 pr-4 capitalize">{u.status}</td>
                          <td className="py-2.5">
                            {u.id !== user.id && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await onSuperAdminUpdateUser(u.id, {
                                    status: u.status === 'active' ? 'suspended' : 'active',
                                  });
                                  const refreshed = await loadSuperAdminOverview();
                                  setSuperData(refreshed);
                                }}
                                className="text-xs text-amber-300 hover:underline"
                              >
                                {u.status === 'active' ? 'Suspend User' : 'Reactivate'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Subscription Limit Editor + Platform Configuration */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <section className="rox-glass-subtle rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-base font-semibold text-white">
                    Configurable Subscription Limits
                  </h2>
                  <div className="space-y-2.5">
                    {superData.plans.map((plan) => (
                      <div
                        key={plan.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-white">
                            {plan.name} ({formatCurrencyCents(plan.monthlyPriceCents)}/mo)
                          </div>
                          <div className="text-slate-400 tabular-nums">
                            {plan.projectLimit} projects ·{' '}
                            {formatCompactNumber(plan.monthlyTokenLimit)} tokens
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await onSuperAdminUpdatePlan(plan.id, {
                              projectLimit: plan.projectLimit + 5,
                            });
                            const refreshed = await loadSuperAdminOverview();
                            setSuperData(refreshed);
                          }}
                          className="rounded-lg border border-violet-500/35 bg-violet-600/20 px-2.5 py-1 text-xs text-violet-200 hover:bg-violet-600/35"
                        >
                          +5 Project Quota
                        </button>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rox-glass-subtle rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-base font-semibold text-white">
                    Platform Configuration &amp; Feature Flags
                  </h2>
                  <div className="space-y-2">
                    {[
                      { key: 'allowNewRegistrations', label: 'Allow New User Signups' },
                      { key: 'autoGenerateAdminPanels', label: 'Auto-Generate Project Admin Panels' },
                      { key: 'enableGeminiFallback', label: 'Automatic Gemini API Failure Fallback' },
                      { key: 'enforceProjectIsolation', label: 'Strict Project Owner Isolation' },
                    ].map((flag) => (
                      <label
                        key={flag.key}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-3.5 py-2.5 text-xs cursor-pointer"
                      >
                        <span className="text-slate-200">{flag.label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(superData.platformConfig[flag.key])}
                          onChange={async (e) => {
                            const next = {
                              ...superData.platformConfig,
                              [flag.key]: e.target.checked,
                            };
                            await onSuperAdminUpdateSettings(next);
                            setSuperData({ ...superData, platformConfig: next });
                          }}
                          className="h-4 w-4 accent-cyan-400"
                        />
                      </label>
                    ))}
                  </div>
                </section>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
