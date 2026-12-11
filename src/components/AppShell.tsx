import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  CreditCard,
  Database,
  FolderKanban,
  GitBranch,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  LayoutTemplate,
  LogIn,
  LogOut,
  Menu,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { NavSection, UserProfile } from '../types/roxforge.ts';
import { RoxForgeLogo } from './RoxForgeVisuals.tsx';

export const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Build' | 'Infrastructure' | 'Platform';
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Build' },
  { id: 'ai-builder', label: 'AI Builder', icon: Bot, group: 'Build' },
  { id: 'projects', label: 'My Projects', icon: FolderKanban, group: 'Build' },
  { id: 'templates', label: 'Templates Marketplace', icon: LayoutTemplate, group: 'Build' },
  { id: 'api-manager', label: 'API Manager', icon: KeyRound, group: 'Infrastructure' },
  { id: 'database', label: 'Database Manager', icon: Database, group: 'Infrastructure' },
  { id: 'admin-panel', label: 'Admin Panel', icon: ShieldCheck, group: 'Infrastructure' },
  { id: 'github', label: 'GitHub Integration', icon: GitBranch, group: 'Infrastructure' },
  { id: 'deployments', label: 'Deployments', icon: Rocket, group: 'Infrastructure' },
  { id: 'analytics', label: 'Analytics', icon: Activity, group: 'Platform' },
  { id: 'billing', label: 'Billing & Plans', icon: CreditCard, group: 'Platform' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'Platform' },
  { id: 'help', label: 'Help & Support', icon: HelpCircle, group: 'Platform' },
];

interface AppShellProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  user: UserProfile | null;
  authLoading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  children: React.ReactNode;
}

export function AppShell({
  activeSection,
  onSelectSection,
  user,
  authLoading,
  onSignIn,
  onSignOut,
  searchQuery,
  onSearchChange,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const input = document.getElementById('roxforge-global-search');
        input?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleNavClick = (section: NavSection) => {
    onSelectSection(section);
    setMobileMenuOpen(false);
  };

  const groups: Array<'Build' | 'Infrastructure' | 'Platform'> = [
    'Build',
    'Infrastructure',
    'Platform',
  ];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-5 overflow-y-auto pr-1">
        <div className="flex items-center justify-between px-1">
          <RoxForgeLogo />
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Primary platform navigation" className="space-y-4">
          {groups.map((group) => (
            <div key={group} className="space-y-1">
              <div className="px-3 text-[11px] font-medium text-slate-500">
                {group}
              </div>
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-150 whitespace-nowrap ${
                      active
                        ? 'bg-gradient-to-r from-violet-600/35 via-indigo-600/25 to-cyan-500/15 text-white border border-violet-400/35 shadow-sm shadow-violet-900/40'
                        : 'text-slate-300 hover:bg-white/[0.04] hover:text-white border border-transparent'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-cyan-300' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom Plan Summary */}
      <div className="mt-4 rounded-2xl border border-violet-500/25 bg-gradient-to-b from-violet-950/60 to-[#0a071a] p-4">
        <div className="flex items-center justify-between text-xs text-slate-300">
          <span className="font-medium text-white capitalize">
            {user?.planId || 'Pro'} Plan
          </span>
          <span className="tabular-nums text-cyan-300">
            {user ? `${user.projectLimit} max` : 'Preview'}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          {user?.role === 'super_admin'
            ? 'Super Admin privileges active'
            : 'Isolated PostgreSQL & Auto-Admin'}
        </p>
        <button
          type="button"
          onClick={() => handleNavClick('billing')}
          className="mt-3 w-full rounded-xl rox-glow-btn px-3 py-2 text-xs font-semibold text-white transition-all whitespace-nowrap"
        >
          Manage Subscription
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#06050e] text-slate-100 flex">
      {/* Ambient midnight purple radial lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_15%_10%,rgba(124,58,237,0.16),transparent_40%),radial-gradient(circle_at_85%_20%,rgba(6,182,212,0.12),transparent_38%)]"
      />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-violet-500/15 bg-[#090616]/90 backdrop-blur-xl sticky top-0 h-screen z-20">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0a0718] border-r border-violet-500/25 h-full z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-violet-500/15 bg-[#070512]/85 px-4 sm:px-6 py-3 backdrop-blur-xl">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-200 hover:bg-white/10"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="roxforge-global-search"
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search workspace..."
                aria-label="Search projects, templates, or tools"
                className="w-full rounded-xl border border-violet-500/20 bg-[#0e0a22]/90 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <div className="flex items-center gap-3">
                <div className="hidden sm:block text-right leading-tight">
                  <div className="text-sm font-semibold text-white truncate max-w-[160px]">
                    {user.displayName || user.email}
                  </div>
                  <div className="text-xs text-cyan-300">
                    {user.role === 'super_admin' ? 'Super Admin' : 'Project Admin'} ·{' '}
                    <span className="capitalize">{user.planId}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={onSignIn}
                className="inline-flex items-center gap-2 rounded-xl rox-glow-btn px-3.5 sm:px-4 py-2 text-xs font-semibold text-white transition-all whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>
                  {authLoading ? 'Connecting...' : 'Sign In'}
                  <span className="hidden sm:inline"> with Google</span>
                </span>
              </button>
            )}
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
