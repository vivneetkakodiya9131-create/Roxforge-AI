import React from 'react';
import {
  FolderKanban,
  KeyRound,
  LayoutTemplate,
  PlusSquare,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';

export type SidebarTab = 'home' | 'workspace' | 'projects' | 'templates' | 'connectors' | 'settings';

interface SidebarNavProps {
  activeTab: SidebarTab;
  onSelectTab: (tab: SidebarTab) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  projectCount: number;
  hasActiveProject: boolean;
}

const NAV_ITEMS: Array<{
  id: Exclude<SidebarTab, 'workspace'>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'New App', icon: PlusSquare },
  { id: 'projects', label: 'My Projects', icon: FolderKanban },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'connectors', label: 'Connectors', icon: KeyRound },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function SidebarNav({
  activeTab,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
  projectCount,
  hasActiveProject,
}: SidebarNavProps) {
  const navContent = (
    <div className="flex flex-col h-full bg-slate-50 border-r border-slate-200 w-56 select-none">
      {/* Brand Header */}
      <div className="h-14 shrink-0 px-4 flex items-center justify-between border-b border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => {
            onSelectTab('home');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-violet-600 to-blue-600 flex items-center justify-center shadow-sm">
            <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4 text-white" aria-hidden="true">
              <path
                d="M6 5h8.5a4 4 0 0 1 0 8H9l6.5 6M6 5v14"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="leading-tight">
            <div className="font-display text-sm font-bold tracking-tight text-slate-900">
              ROXFORGE AI
            </div>
            <div className="text-[11px] text-slate-500">Build Beyond Limits.</div>
          </div>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="md:hidden rounded-lg p-1 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Primary Sidebar" className="flex-1 p-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            activeTab === item.id || (item.id === 'home' && activeTab === 'workspace');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-violet-50 text-violet-800 border border-violet-200/80 shadow-2xs'
                  : 'text-slate-700 hover:bg-slate-200/60 hover:text-slate-900 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`h-4 w-4 ${isActive ? 'text-violet-600' : 'text-slate-500'}`}
                />
                <span>{item.label}</span>
              </span>
              {item.id === 'projects' && projectCount > 0 && (
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {projectCount}
                </span>
              )}
            </button>
          );
        })}

        {hasActiveProject && activeTab !== 'workspace' && (
          <div className="pt-3 mt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                onSelectTab('workspace');
                onCloseMobile();
              }}
              className="w-full flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs font-medium text-blue-800 hover:bg-blue-50 transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              <span>Resume Active Build</span>
            </button>
          </div>
        )}
      </nav>

      {/* Footer Tag */}
      <div className="p-3 border-t border-slate-200 bg-slate-50">
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[11px] text-slate-600">
          <div className="font-semibold text-slate-900">ROXFORGE AI</div>
          <div className="text-slate-500">Single-Owner Workspace</div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Static Sidebar */}
      <aside className="hidden md:flex shrink-0 h-full">{navContent}</aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}
