import React, { useState } from 'react';
import {
  Download,
  ExternalLink,
  FolderOpen,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { ProjectRecord, TemplateItem } from '../../types/roxforge.ts';
import { exportProjectAsZip } from '../../utils/zipExport.ts';

interface MyProjectsViewProps {
  projects: ProjectRecord[];
  searchQuery: string;
  isSignedIn: boolean;
  onSignIn: () => void;
  onOpenInBuilder: (projectId: number) => void;
  onOpenAdmin: (projectId: number) => void;
  onCreateBlank: (payload: {
    name: string;
    description: string;
    appType: string;
    hasAutoAdmin: boolean;
  }) => Promise<void>;
  onDeleteProject: (projectId: number) => Promise<void>;
}

export function MyProjectsView({
  projects,
  searchQuery,
  isSignedIn,
  onSignIn,
  onOpenInBuilder,
  onOpenAdmin,
  onCreateBlank,
  onDeleteProject,
}: MyProjectsViewProps) {
  const [filterType, setFilterType] = useState('all');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [appType, setAppType] = useState('saas');
  const [hasAutoAdmin, setHasAutoAdmin] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filtered = projects.filter((p) => {
    const matchesSearch =
      !searchQuery.trim() ||
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = filterType === 'all' || p.appType === filterType;
    return matchesSearch && matchesType;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Project name is required.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onCreateBlank({ name: name.trim(), description: description.trim(), appType, hasAutoAdmin });
      setName('');
      setDescription('');
      setCreating(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create project.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">My Projects</h1>
          <p className="text-sm text-slate-400">
            Manage your isolated full-stack applications, source exports, and dedicated admin dashboards.
          </p>
        </div>
        {isSignedIn ? (
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl rox-glow-btn px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>New Project</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-2 rounded-xl rox-glow-btn px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0"
          >
            <span>Sign In to Save Projects</span>
          </button>
        )}
      </div>

      {creating && isSignedIn && (
        <form
          onSubmit={handleCreate}
          className="rox-glass rounded-2xl p-5 space-y-4 border border-violet-500/30"
        >
          <h2 className="font-display text-base font-semibold text-white">
            Create Isolated Workspace
          </h2>
          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="new-proj-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                Project Name
              </label>
              <input
                id="new-proj-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. PulseCRM Enterprise"
                className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-proj-type" className="block text-xs font-medium text-slate-300 mb-1.5">
                Application Type
              </label>
              <select
                id="new-proj-type"
                value={appType}
                onChange={(e) => setAppType(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              >
                <option value="saas">SaaS Platform</option>
                <option value="ecommerce">E-Commerce Store</option>
                <option value="dashboard">Admin Dashboard</option>
                <option value="website">Marketing Website</option>
                <option value="ai-app">AI Application</option>
                <option value="portfolio">Portfolio</option>
              </select>
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasAutoAdmin}
                  onChange={(e) => setHasAutoAdmin(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 accent-violet-500"
                />
                <span>Auto-generate isolated Admin Panel</span>
              </label>
            </div>
          </div>
          <div>
            <label htmlFor="new-proj-desc" className="block text-xs font-medium text-slate-300 mb-1.5">
              Description
            </label>
            <input
              id="new-proj-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of your app's core workflows..."
              className="w-full rounded-xl border border-white/15 bg-[#080614] px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl rox-glow-btn px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              {submitting ? 'Creating...' : 'Create Workspace'}
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="rounded-xl border border-white/15 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/5"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Filter Segmented Bar */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white/[0.03] p-1.5 border border-white/10 w-fit">
        {['all', 'saas', 'ecommerce', 'dashboard', 'website', 'ai-app', 'portfolio'].map(
          (cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterType(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                filterType === cat
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ),
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="rox-glass-subtle rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-300">
            {isSignedIn
              ? 'No matching projects found. Create a new project or generate one in AI Builder.'
              : 'Sign in with Google to create, persist, and manage your isolated PostgreSQL projects.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((project) => (
            <article
              key={project.id}
              className="rox-glass-subtle rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="capitalize">
                    {project.appType} · v{project.activeVersion}
                  </span>
                  <span
                    className={`font-semibold capitalize ${
                      project.status === 'live'
                        ? 'text-emerald-400'
                        : project.status === 'error'
                        ? 'text-rose-400'
                        : 'text-cyan-300'
                    }`}
                  >
                    {project.status}
                  </span>
                </div>
                <h2 className="mt-2 font-display text-lg font-semibold text-white">
                  {project.name}
                </h2>
                <p className="mt-1 text-xs text-slate-400 line-clamp-2">
                  {project.description}
                </p>
                <div className="mt-3 text-xs text-slate-400">
                  {project.filesJson.length} files ·{' '}
                  {project.hasAutoAdmin ? 'Auto-Admin Ready' : 'No Admin'}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => onOpenInBuilder(project.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600/25 border border-violet-500/35 px-3 py-1.5 text-xs font-medium text-violet-100 hover:bg-violet-600/40"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Workspace</span>
                </button>
                {project.hasAutoAdmin && (
                  <button
                    type="button"
                    onClick={() => onOpenAdmin(project.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Admin</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Export ${project.name} as ZIP`}
                  onClick={() => exportProjectAsZip(project)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>ZIP</span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${project.name}`}
                  onClick={() => onDeleteProject(project.id)}
                  className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

interface TemplatesMarketplaceViewProps {
  templates: TemplateItem[];
  searchQuery: string;
  onCloneTemplate: (template: TemplateItem) => void;
}

export function TemplatesMarketplaceView({
  templates,
  searchQuery,
  onCloneTemplate,
}: TemplatesMarketplaceViewProps) {
  const [category, setCategory] = useState('all');

  const categories = [
    { id: 'all', label: 'All' },
    { id: 'saas', label: 'SaaS' },
    { id: 'ecommerce', label: 'E-Commerce' },
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'website', label: 'Website' },
    { id: 'ai-app', label: 'AI Apps' },
    { id: 'portfolio', label: 'Portfolio' },
  ];
  const filtered = templates.filter((t) => {
    const matchCat = category === 'all' || t.category === category;
    const matchSearch =
      !searchQuery.trim() ||
      t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCat && matchSearch;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">
          Templates Marketplace
        </h1>
        <p className="text-sm text-slate-400">
          Production-ready full-stack blueprints pre-wired with PostgreSQL schemas and isolated Project Admin consoles.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white/[0.03] p-1.5 border border-white/10 w-fit">
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategory(cat.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              category === cat.id ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filtered.map((tpl) => (
          <article
            key={tpl.id}
            className="rox-glass rounded-2xl p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="text-cyan-300 font-medium capitalize">
                  {tpl.category} · {tpl.stack}
                </span>
                <span className="tabular-nums">{tpl.popularity} clones</span>
              </div>
              <h2 className="mt-2 font-display text-lg font-semibold text-white">
                {tpl.title}
              </h2>
              <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                {tpl.description}
              </p>
              <div className="mt-3 text-xs text-slate-400">
                {tpl.filesJson.length} starter files ·{' '}
                {tpl.includesAdmin ? 'Includes Auto-Admin Panel' : 'Frontend + API'}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onCloneTemplate(tpl)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl rox-glow-btn px-4 py-2.5 text-xs font-semibold text-white transition-all"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Clone into AI Workspace</span>
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
