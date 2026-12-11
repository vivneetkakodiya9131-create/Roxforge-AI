import React, { useState } from 'react';
import {
  Check,
  CopyPlus,
  Download,
  FolderGit2,
  Menu,
  Pencil,
  Play,
  Rocket,
  Save,
  Search,
  Share2,
} from 'lucide-react';
import type { ProjectRecord } from '../../types/roxforge.ts';

interface TopToolbarProps {
  inWorkspace: boolean;
  activeProject: ProjectRecord | null;
  hasUnsavedChanges: boolean;
  githubConnected: boolean;
  onOpenMobileSidebar: () => void;
  onOpenSearchPalette: () => void;
  onRenameProject: (projectId: number, nextName: string) => Promise<void>;
  onSaveProject: () => Promise<void>;
  onRunPreview: () => void;
  onRemixProject: () => Promise<void>;
  onOpenGithub: () => void;
  onOpenShare: () => void;
  onPublishProject: () => Promise<void>;
  onExportZip: () => Promise<void>;
  saving: boolean;
  publishing: boolean;
  remixing: boolean;
}

export function TopToolbar({
  inWorkspace,
  activeProject,
  hasUnsavedChanges,
  githubConnected,
  onOpenMobileSidebar,
  onOpenSearchPalette,
  onRenameProject,
  onSaveProject,
  onRunPreview,
  onRemixProject,
  onOpenGithub,
  onOpenShare,
  onPublishProject,
  onExportZip,
  saving,
  publishing,
  remixing,
}: TopToolbarProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');

  const handleStartRename = () => {
    if (!activeProject) return;
    setDraftName(activeProject.name);
    setEditingName(true);
  };

  const handleCommitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !draftName.trim()) {
      setEditingName(false);
      return;
    }
    await onRenameProject(activeProject.id, draftName.trim());
    setEditingName(false);
  };

  return (
    <header className="h-14 shrink-0 border-b border-slate-200 bg-white px-2.5 sm:px-5 flex items-center justify-between gap-2 overflow-hidden">
      {/* Left: Mobile Menu + Global Search */}
      <div className="flex items-center gap-2 shrink-0 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation sidebar"
          className="md:hidden shrink-0 rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
        >
          <Menu className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onOpenSearchPalette}
          aria-label="Search anything (Ctrl + K)"
          className={`inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 py-1.5 text-xs text-slate-500 hover:border-slate-300 hover:bg-white transition-colors text-left shrink-0 ${
            inWorkspace
              ? 'px-2 sm:px-3 sm:w-52 lg:w-60'
              : 'px-2.5 sm:px-3 sm:w-64'
          }`}
        >
          <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span className={inWorkspace ? 'hidden sm:inline truncate' : 'truncate'}>
            Search anything... (Ctrl + K)
          </span>
        </button>

        {inWorkspace && activeProject && (
          <div className="hidden lg:flex items-center gap-1.5 pl-2 border-l border-slate-200">
            {editingName ? (
              <form onSubmit={handleCommitRename} className="flex items-center gap-1">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  aria-label="Edit project name"
                  className="w-36 rounded-md border border-violet-400 px-2 py-1 text-xs text-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Confirm project name"
                  className="rounded-md p-1 text-emerald-600 hover:bg-emerald-50"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={handleStartRename}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
                title="Rename project"
              >
                <span className="max-w-[160px] truncate">{activeProject.name}</span>
                <Pencil className="h-3 w-3 text-slate-400" />
              </button>
            )}
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              v{activeProject.activeVersion}
            </span>
          </div>
        )}
      </div>

      {/* Right Workspace Actions */}
      {inWorkspace && activeProject ? (
        <div className="min-w-0 flex-1 overflow-x-auto">
          <div className="ml-auto flex w-max items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={onSaveProject}
            disabled={saving}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
              hasUnsavedChanges
                ? 'border-violet-300 bg-violet-50 text-violet-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
            title="Save snapshot"
          >
            <Save className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{saving ? 'Saving...' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={onRunPreview}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            title="Run Preview"
          >
            <Play className="h-3.5 w-3.5 text-emerald-600" />
            <span className="hidden xl:inline">Run Preview</span>
          </button>

          <button
            type="button"
            onClick={onRemixProject}
            disabled={remixing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            title="Remix project"
          >
            <CopyPlus className="h-3.5 w-3.5 text-slate-500" />
            <span className="hidden xl:inline">{remixing ? 'Remixing...' : 'Remix'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenGithub}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            title={
              activeProject.githubRepo
                ? `GitHub: ${activeProject.githubRepo}`
                : 'GitHub Integration & Sync'
            }
          >
            <span
              className={`h-2 w-2 rounded-full ${
                githubConnected ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            />
            <FolderGit2 className="h-3.5 w-3.5 text-slate-700" />
            <span className="hidden lg:inline">GitHub</span>
          </button>

          <button
            type="button"
            onClick={onOpenShare}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            title="Share project"
          >
            <Share2 className="h-3.5 w-3.5 text-slate-500" />
            <span className="hidden xl:inline">Share</span>
          </button>

          <button
            type="button"
            onClick={onExportZip}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            title="Export ZIP"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            <span className="hidden xl:inline">Export ZIP</span>
          </button>

          <button
            type="button"
            onClick={onPublishProject}
            disabled={publishing}
            className="inline-flex items-center gap-1.5 rounded-xl rox-accent-btn px-3 py-1.5 text-xs font-semibold text-white transition-all disabled:opacity-60"
          >
            <Rocket className="h-3.5 w-3.5" />
            <span>{publishing ? 'Publishing...' : 'Publish'}</span>
          </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenGithub}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                githubConnected ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            />
            <FolderGit2 className="h-3.5 w-3.5 text-slate-700" />
            <span className="hidden sm:inline">GitHub</span>
          </button>
          <span className="text-xs text-slate-400 hidden md:block">ROXFORGE AI</span>
        </div>
      )}
    </header>
  );
}

