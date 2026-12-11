import React, { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Code2,
  Database,
  FolderPlus,
  GitBranch,
  Globe,
  Layers,
  Rocket,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type {
  AiProviderItem,
  NavSection,
  ProjectRecord,
  TemplateItem,
  UserProfile,
} from '../../types/roxforge.ts';
import { HolographicForgeScene } from '../RoxForgeVisuals.tsx';
import { formatCompactNumber } from '../../utils/forgeLogic.ts';

interface DashboardViewProps {
  user: UserProfile | null;
  projects: ProjectRecord[];
  templates: TemplateItem[];
  providers: AiProviderItem[];
  publicStats: {
    totalProjects: number;
    totalUsers: number;
    totalDeployments: number;
  };
  tokensUsed: number;
  onNavigate: (section: NavSection) => void;
  onQuickPromptBuild: (prompt: string) => void;
  onOpenProject: (projectId: number) => void;
  onCloneTemplate: (template: TemplateItem) => void;
}

export function DashboardView({
  user,
  projects,
  templates,
  providers,
  publicStats,
  tokensUsed,
  onNavigate,
  onQuickPromptBuild,
  onOpenProject,
  onCloneTemplate,
}: DashboardViewProps) {
  const [quickPrompt, setQuickPrompt] = useState('');

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (quickPrompt.trim()) {
      onQuickPromptBuild(quickPrompt.trim());
    } else {
      onNavigate('ai-builder');
    }
  };

  const activeProviderList =
    providers.length > 0
      ? providers
      : [
          {
            id: 1,
            providerType: 'gemini' as const,
            label: 'Google Gemini',
            modelName: 'gemini-4-hydrogen',
            healthStatus: 'healthy' as const,
          },
          {
            id: 2,
            providerType: 'openai' as const,
            label: 'OpenAI GPT-4o',
            modelName: 'gpt-4o',
            healthStatus: 'untested' as const,
          },
          {
            id: 3,
            providerType: 'anthropic' as const,
            label: 'Anthropic Claude',
            modelName: 'claude-sonnet-4',
            healthStatus: 'untested' as const,
          },
          {
            id: 4,
            providerType: 'deepseek' as const,
            label: 'DeepSeek R1',
            modelName: 'deepseek-reasoner',
            healthStatus: 'untested' as const,
          },
          {
            id: 5,
            providerType: 'llama' as const,
            label: 'Meta Llama',
            modelName: 'llama-3.3-70b',
            healthStatus: 'untested' as const,
          },
        ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Main Left 9 Columns */}
      <div className="xl:col-span-9 space-y-6">
        {/* Hero Section */}
        <section className="rox-glass rounded-3xl p-6 sm:p-8 relative overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-4">
              <p className="text-xs font-semibold text-cyan-300 tracking-wide">
                Build Smart · Build Fast · Build Beyond Limits
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-white leading-[1.12] [text-wrap:balance]">
                AI App &amp; Website Builder
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                Describe your product idea and generate a complete frontend, Express backend,
                PostgreSQL database schema, and isolated Admin Dashboard in one workspace.
              </p>

              <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <Bot className="h-3.5 w-3.5 text-violet-400" />
                  Multi-AI Engine
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
                  Auto Admin Panel
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Rocket className="h-3.5 w-3.5 text-blue-400" />
                  Verified Deployments
                </span>
              </div>

              <form onSubmit={handleHeroSubmit} className="pt-2 space-y-2.5">
                <input
                  type="text"
                  value={quickPrompt}
                  onChange={(e) => setQuickPrompt(e.target.value)}
                  placeholder="Describe your app (e.g. SaaS invoicing platform with RBAC admin)..."
                  aria-label="Describe the app you want to generate"
                  className="w-full rounded-xl border border-violet-500/30 bg-[#080614]/90 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-2 rounded-xl rox-glow-btn px-5 py-2.5 text-sm font-semibold text-white transition-all whitespace-nowrap shrink-0"
                  >
                    <Zap className="h-4 w-4" />
                    <span>Start Building Now</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('templates')}
                    className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
                  >
                    Browse Templates
                  </button>
                </div>
              </form>
            </div>

            <div className="lg:col-span-5">
              <HolographicForgeScene
                onLaunchBuilder={() => onNavigate('ai-builder')}
                activeModel={
                  providers.find((p) => p.isDefault)?.modelName || 'gemini-4-hydrogen'
                }
              />
            </div>
          </div>
        </section>

        {/* 4-Column KPI Strip */}
        <section aria-label="Platform metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rox-glass-subtle rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>{user ? 'Your Projects' : 'Platform Projects'}</span>
              <Layers className="h-4 w-4 text-violet-400" />
            </div>
            <div className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
              {user ? projects.length : publicStats.totalProjects}
            </div>
            <div className="mt-1 text-xs text-slate-400 tabular-nums">
              {user ? `Limit ${user.projectLimit} workspaces` : 'PostgreSQL isolated'}
            </div>
          </div>

          <div className="rox-glass-subtle rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Active Builders</span>
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
              {publicStats.totalUsers}
            </div>
            <div className="mt-1 text-xs text-emerald-400">
              RBAC &amp; Firebase Auth
            </div>
          </div>

          <div className="rox-glass-subtle rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Verified Deploys</span>
              <Rocket className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
              {publicStats.totalDeployments}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              Build check gated
            </div>
          </div>

          <div className="rox-glass-subtle rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>AI Token Usage</span>
              <Zap className="h-4 w-4 text-cyan-400" />
            </div>
            <div className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
              {formatCompactNumber(tokensUsed)}
            </div>
            <div className="mt-1 text-xs text-cyan-300 tabular-nums">
              {user ? `of ${formatCompactNumber(user.monthlyTokenLimit)}` : 'Multi-AI metered'}
            </div>
          </div>
        </section>

        {/* Quick Start 4-Card Strip */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-white">Quick Start</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() => onNavigate('ai-builder')}
              className="group rounded-2xl border border-violet-500/30 bg-gradient-to-br from-violet-700/35 to-fuchsia-900/35 p-4 text-left hover:border-violet-400/60 transition-all"
            >
              <Bot className="h-6 w-6 text-violet-300 mb-3" />
              <div className="font-semibold text-sm text-white">Build with AI</div>
              <div className="mt-1 text-xs text-slate-300">Describe any app or SaaS</div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('templates')}
              className="group rounded-2xl border border-blue-500/30 bg-gradient-to-br from-blue-700/30 to-indigo-950/40 p-4 text-left hover:border-blue-400/60 transition-all"
            >
              <Code2 className="h-6 w-6 text-blue-300 mb-3" />
              <div className="font-semibold text-sm text-white">Start from Template</div>
              <div className="mt-1 text-xs text-slate-300">Clone production stacks</div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="group rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-700/25 to-teal-950/35 p-4 text-left hover:border-emerald-400/60 transition-all"
            >
              <FolderPlus className="h-6 w-6 text-emerald-300 mb-3" />
              <div className="font-semibold text-sm text-white">Manage Projects</div>
              <div className="mt-1 text-xs text-slate-300">Open isolated workspaces</div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('github')}
              className="group rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-700/25 to-orange-950/35 p-4 text-left hover:border-amber-400/60 transition-all"
            >
              <GitBranch className="h-6 w-6 text-amber-300 mb-3" />
              <div className="font-semibold text-sm text-white">Connect GitHub</div>
              <div className="mt-1 text-xs text-slate-300">Sync repo &amp; branches</div>
            </button>
          </div>
        </section>

        {/* Popular Templates */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-white">
              Popular Templates
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('templates')}
              className="text-xs font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
            >
              View All →
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {templates.slice(0, 4).map((tpl) => (
              <article
                key={tpl.id}
                className="rox-glass-subtle rounded-2xl p-4 flex flex-col justify-between gap-3 hover:border-violet-400/40 transition-colors"
              >
                <div>
                  <div className="text-xs text-cyan-300 font-medium capitalize">
                    {tpl.category} · {tpl.includesAdmin ? 'Auto-Admin' : 'Standard'}
                  </div>
                  <h3 className="mt-1.5 font-display text-sm font-semibold text-white">
                    {tpl.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-400 line-clamp-2">
                    {tpl.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onCloneTemplate(tpl)}
                  className="w-full rounded-xl border border-violet-500/30 bg-violet-600/15 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-600/30 transition-colors whitespace-nowrap"
                >
                  Use Template
                </button>
              </article>
            ))}
          </div>
        </section>

        {/* Recent Projects */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-white">
              Your Recent Projects
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
            >
              View All →
            </button>
          </div>

          {projects.length === 0 ? (
            <div className="rox-glass-subtle rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-semibold text-sm text-white">
                  {user ? 'No cloud projects created yet' : 'Explore the AI Builder or Sign In'}
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  {user
                    ? 'Generate your first full-stack app with AI or clone a template above.'
                    : 'Sign in with Google to persist projects, isolated admin panels, and deployments to PostgreSQL.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('ai-builder')}
                className="rounded-xl rox-glow-btn px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                Open AI Workspace
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {projects.slice(0, 3).map((proj) => (
                <article
                  key={proj.id}
                  className="rox-glass-subtle rounded-2xl p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-400 capitalize">{proj.appType}</span>
                      <span
                        className={`font-medium capitalize ${
                          proj.status === 'live'
                            ? 'text-emerald-400'
                            : proj.status === 'error'
                            ? 'text-rose-400'
                            : 'text-cyan-300'
                        }`}
                      >
                        {proj.status}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-base font-semibold text-white truncate">
                      {proj.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-400 line-clamp-2">
                      {proj.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/10">
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      v{proj.activeVersion} · {proj.filesJson.length} files
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj.id)}
                      className="rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-600/35 transition-colors whitespace-nowrap"
                    >
                      Manage →
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Right Rail (3 Columns) */}
      <aside className="xl:col-span-3 space-y-5">
        <div className="rox-glass rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">AI Providers</h2>
            <button
              type="button"
              onClick={() => onNavigate('api-manager')}
              className="text-xs text-cyan-300 hover:text-cyan-200"
            >
              Manage →
            </button>
          </div>
          <div className="space-y-2.5">
            {activeProviderList.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] px-3 py-2 border border-white/5"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white truncate">{p.label}</div>
                  <div className="font-mono text-[11px] text-slate-400 truncate">
                    {p.modelName}
                  </div>
                </div>
                <span
                  className={`text-[11px] font-medium capitalize shrink-0 ${
                    p.healthStatus === 'healthy'
                      ? 'text-emerald-400'
                      : p.healthStatus === 'offline'
                      ? 'text-rose-400'
                      : 'text-slate-400'
                  }`}
                >
                  {p.healthStatus === 'healthy' ? 'Active' : p.healthStatus}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rox-glass rounded-2xl p-5 space-y-3">
          <h2 className="font-display text-sm font-semibold text-white">Project Tools</h2>
          <div className="space-y-1.5">
            {[
              { label: 'Build App with AI', icon: Bot, target: 'ai-builder' as NavSection },
              { label: 'Auto-Admin Console', icon: ShieldCheck, target: 'admin-panel' as NavSection },
              { label: 'Manage PostgreSQL', icon: Database, target: 'database' as NavSection },
              { label: 'Deploy Production', icon: Rocket, target: 'deployments' as NavSection },
              { label: 'Custom Domain & Env', icon: Globe, target: 'deployments' as NavSection },
            ].map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.label}
                  type="button"
                  onClick={() => onNavigate(tool.target)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/[0.05] hover:text-white transition-colors"
                >
                  <Icon className="h-4 w-4 text-violet-400 shrink-0" />
                  <span>{tool.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
