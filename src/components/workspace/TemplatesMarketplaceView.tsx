import React, { useMemo, useState } from 'react';
import {
  CopyPlus,
  Database,
  Eye,
  FileCode2,
  LayoutTemplate,
  Monitor,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import type { TemplateItem } from '../../types/roxforge.ts';
import {
  buildPreviewHtml,
  extractSqlTableNames,
  filterMarketplaceTemplates,
  normalizeTemplateCategory,
  type MarketplaceCategory,
} from '../../utils/forgeLogic.ts';

interface TemplatesMarketplaceViewProps {
  templates: TemplateItem[];
  onCloneTemplate: (templateId: number, customName?: string) => Promise<void>;
}

const CATEGORY_TABS: Array<{ id: MarketplaceCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'saas', label: 'SaaS' },
  { id: 'ecommerce', label: 'E-commerce' },
  { id: 'landing', label: 'Landing Pages' },
  { id: 'admin', label: 'Admin Dashboards' },
];

const CATEGORY_BADGE_LABELS: Record<Exclude<MarketplaceCategory, 'all'>, string> = {
  saas: 'SaaS',
  ecommerce: 'E-commerce',
  landing: 'Landing Page',
  admin: 'Admin Dashboard',
};

export function TemplatesMarketplaceView({
  templates,
  onCloneTemplate,
}: TemplatesMarketplaceViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<MarketplaceCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cloningId, setCloningId] = useState<number | null>(null);

  // Preview Modal State
  const [previewTemplate, setPreviewTemplate] = useState<TemplateItem | null>(null);
  const [modalTab, setModalTab] = useState<'preview' | 'files' | 'schema'>('preview');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [selectedFilePath, setSelectedFilePath] = useState<string>('index.html');
  const [cloneName, setCloneName] = useState<string>('');

  const categoryCounts = useMemo(() => {
    const counts: Record<MarketplaceCategory, number> = {
      all: templates.length,
      saas: 0,
      ecommerce: 0,
      landing: 0,
      admin: 0,
    };
    for (const tpl of templates) {
      counts[normalizeTemplateCategory(tpl.category)] += 1;
    }
    return counts;
  }, [templates]);

  const filteredTemplates = useMemo(
    () => filterMarketplaceTemplates(templates, categoryFilter, searchQuery),
    [templates, categoryFilter, searchQuery],
  );

  const openPreviewModal = (tpl: TemplateItem) => {
    setPreviewTemplate(tpl);
    setModalTab('preview');
    setViewportMode('desktop');
    setSelectedFilePath(tpl.filesJson[0]?.path ?? 'index.html');
    const suggestedName = tpl.title.split('—')[1]?.trim() || tpl.title;
    setCloneName(suggestedName);
  };

  const handleClone = async (templateId: number, customName?: string) => {
    setCloningId(templateId);
    try {
      await onCloneTemplate(templateId, customName?.trim() || undefined);
      setPreviewTemplate(null);
    } finally {
      setCloningId(null);
    }
  };

  const previewHtml = useMemo(() => {
    if (!previewTemplate) return '';
    return buildPreviewHtml(previewTemplate.filesJson, previewTemplate.title);
  }, [previewTemplate]);

  const activePreviewFile = useMemo(() => {
    if (!previewTemplate) return null;
    return (
      previewTemplate.filesJson.find((f) => f.path === selectedFilePath) ??
      previewTemplate.filesJson[0] ??
      null
    );
  }, [previewTemplate, selectedFilePath]);

  const schemaTables = useMemo(
    () => (previewTemplate ? extractSqlTableNames(previewTemplate.dbSchemaSql) : []),
    [previewTemplate],
  );

  return (
    <div className="flex-1 overflow-y-auto bg-white p-5 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 mb-1">
              <LayoutTemplate className="h-3.5 w-3.5" />
              <span>Templates Marketplace</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              Production Starter Blueprints
            </h1>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl">
              Inspect live interactive previews, source files, and PostgreSQL schemas across SaaS, E-commerce, Landing Pages, and Admin Dashboards, then clone into your workspace.
            </p>
          </div>

          <div className="relative w-full sm:w-72 shrink-0">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search templates, stack, or features..."
              aria-label="Search marketplace templates"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 text-xs text-slate-900 focus:border-violet-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* Category Filters */}
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Template categories">
          {CATEGORY_TABS.map((tab) => {
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategoryFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-violet-600 bg-violet-50 text-violet-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'text-violet-600' : 'text-slate-400'
                  }`}
                >
                  {categoryCounts[tab.id]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Template Grid */}
        {filteredTemplates.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
              No templates match your current filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('all');
                setSearchQuery('');
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredTemplates.map((tpl) => {
              const normCat = normalizeTemplateCategory(tpl.category);
              const tableCount = extractSqlTableNames(tpl.dbSchemaSql).length;
              return (
                <article
                  key={tpl.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4 hover:border-violet-300 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {CATEGORY_BADGE_LABELS[normCat]}
                      </span>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        {tpl.includesAdmin && (
                          <span className="inline-flex items-center gap-1 font-medium text-violet-700">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Auto-Admin</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <h2 className="font-display font-semibold text-sm text-slate-900">
                        {tpl.title}
                      </h2>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-3 leading-relaxed">
                        {tpl.description}
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 space-y-1">
                      <div className="font-mono text-[11px] text-slate-600 truncate">
                        {tpl.stack}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-400 font-mono tabular-nums">
                        <span>{tpl.filesJson.length} files</span>
                        <span>{tableCount} SQL tables</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => openPreviewModal(tpl)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <Eye className="h-3.5 w-3.5 text-slate-500" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      disabled={cloningId === tpl.id}
                      onClick={() => handleClone(tpl.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl rox-accent-btn py-2 text-xs font-semibold text-white disabled:opacity-60"
                    >
                      <CopyPlus className="h-3.5 w-3.5" />
                      <span>{cloningId === tpl.id ? 'Cloning...' : 'Clone to Workspace'}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Template Preview Modal */}
      {previewTemplate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewTemplate.title}`}
        >
          <div className="w-full max-w-5xl h-[88vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="shrink-0 border-b border-slate-200 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
                    {CATEGORY_BADGE_LABELS[normalizeTemplateCategory(previewTemplate.category)]}
                  </span>
                  <h2 className="font-display text-sm font-bold text-slate-900 truncate">
                    {previewTemplate.title}
                  </h2>
                </div>
                <p className="font-mono text-[11px] text-slate-500 mt-0.5 truncate">
                  {previewTemplate.stack}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setModalTab('preview')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                      modalTab === 'preview'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalTab('files')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                      modalTab === 'files'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <FileCode2 className="h-3.5 w-3.5" />
                    <span>Files ({previewTemplate.filesJson.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalTab('schema')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                      modalTab === 'schema'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <Database className="h-3.5 w-3.5" />
                    <span>DB Schema</span>
                  </button>
                </div>

                {modalTab === 'preview' && (
                  <div className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      aria-label="Desktop preview width"
                      onClick={() => setViewportMode('desktop')}
                      className={`rounded-md p-1.5 ${
                        viewportMode === 'desktop'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500'
                      }`}
                    >
                      <Monitor className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Mobile preview width"
                      onClick={() => setViewportMode('mobile')}
                      className={`rounded-md p-1.5 ${
                        viewportMode === 'mobile'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500'
                      }`}
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  aria-label="Close template preview"
                  onClick={() => setPreviewTemplate(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="flex-1 min-h-0 overflow-hidden bg-slate-50">
              {modalTab === 'preview' && (
                <div className="h-full w-full p-3 sm:p-5 flex items-center justify-center overflow-auto">
                  <iframe
                    title={`Live preview of ${previewTemplate.title}`}
                    srcDoc={previewHtml}
                    sandbox="allow-scripts"
                    className={`bg-white border border-slate-200 rounded-xl shadow-xs transition-all ${
                      viewportMode === 'mobile' ? 'w-[390px] h-full' : 'w-full h-full'
                    }`}
                  />
                </div>
              )}

              {modalTab === 'files' && (
                <div className="h-full flex flex-col sm:flex-row bg-white">
                  <div className="sm:w-64 shrink-0 border-b sm:border-b-0 sm:border-r border-slate-200 overflow-y-auto p-3 space-y-1">
                    {previewTemplate.filesJson.map((file) => (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedFilePath(file.path)}
                        className={`w-full text-left rounded-lg px-2.5 py-1.5 font-mono text-xs truncate ${
                          activePreviewFile?.path === file.path
                            ? 'bg-violet-50 text-violet-800 font-semibold'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {file.path}
                      </button>
                    ))}
                  </div>
                  <div className="flex-1 min-w-0 overflow-auto p-4 bg-slate-50/50">
                    {activePreviewFile && (
                      <pre className="font-mono text-xs text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                        {activePreviewFile.content}
                      </pre>
                    )}
                  </div>
                </div>
              )}

              {modalTab === 'schema' && (
                <div className="h-full overflow-y-auto bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-700">Detected Tables:</span>
                    {schemaTables.map((table) => (
                      <span
                        key={table}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs text-slate-700"
                      >
                        {table}
                      </span>
                    ))}
                  </div>
                  <pre className="rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800 leading-relaxed overflow-x-auto">
                    {previewTemplate.dbSchemaSql}
                  </pre>
                </div>
              )}
            </div>

            {/* Modal Footer: Custom Clone Name + Clone Action */}
            <div className="shrink-0 border-t border-slate-200 bg-white px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-1 max-w-md">
                <label
                  htmlFor="clone-project-name"
                  className="text-xs font-medium text-slate-600 shrink-0"
                >
                  Workspace Name
                </label>
                <input
                  id="clone-project-name"
                  type="text"
                  value={cloneName}
                  onChange={(e) => setCloneName(e.target.value)}
                  placeholder="Enter new project name..."
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-violet-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={cloningId === previewTemplate.id}
                  onClick={() => handleClone(previewTemplate.id, cloneName)}
                  className="inline-flex items-center gap-1.5 rounded-xl rox-accent-btn px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {cloningId === previewTemplate.id ? 'Cloning...' : 'Clone to Workspace'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
