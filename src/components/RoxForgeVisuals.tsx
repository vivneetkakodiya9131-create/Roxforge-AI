import React from 'react';

export function RoxForgeLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3 shrink-0 select-none">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 via-indigo-600 to-cyan-500 shadow-lg shadow-violet-500/25">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="text-white"
        >
          <path
            d="M5 4.5H13.5C16.5 4.5 18.5 6.3 18.5 9C18.5 11.1 17.2 12.6 15.1 13.2L19 19.5H14.8L11.4 13.7H8.8V19.5H5V4.5ZM8.8 10.6H13C14.1 10.6 14.8 10 14.8 9C14.8 8 14.1 7.4 13 7.4H8.8V10.6Z"
            fill="currentColor"
          />
          <path
            d="M17.5 3.5L19.5 5.5L17.5 7.5"
            stroke="#67e8f9"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      {!compact && (
        <div className="leading-none">
          <div className="font-display text-lg font-bold tracking-tight text-white">
            RoxForge <span className="text-cyan-400">AI</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            Build Smart · Build Fast
          </div>
        </div>
      )}
    </div>
  );
}

export function HolographicForgeScene({
  onLaunchBuilder,
  activeModel = 'Gemini 4 Hydrogen',
}: {
  onLaunchBuilder: () => void;
  activeModel?: string;
}) {
  return (
    <div className="relative flex flex-col items-center justify-center min-h-[290px] w-full overflow-hidden rounded-2xl border border-violet-500/20 bg-[radial-gradient(ellipse_at_50%_40%,rgba(124,58,237,0.24),rgba(10,8,24,0.92)_72%)] p-5">
      {/* Ambient orbital light rings */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-8 bottom-6 h-24 rounded-full bg-gradient-to-r from-violet-600/35 via-cyan-500/30 to-blue-600/35 blur-2xl"
      />

      {/* Orbiting AI Model Nodes */}
      <div className="relative z-10 flex flex-wrap items-center justify-center gap-2.5 mb-5">
        {[
          { name: 'Gemini', color: 'from-blue-500/25 to-cyan-500/25 border-cyan-400/40 text-cyan-200' },
          { name: 'OpenAI', color: 'from-emerald-500/20 to-teal-500/20 border-emerald-400/35 text-emerald-200' },
          { name: 'Claude', color: 'from-amber-500/20 to-orange-500/20 border-amber-400/35 text-amber-200' },
          { name: 'DeepSeek', color: 'from-indigo-500/25 to-violet-500/25 border-indigo-400/40 text-indigo-200' },
          { name: 'Llama', color: 'from-purple-500/25 to-fuchsia-500/25 border-fuchsia-400/35 text-fuchsia-200' },
        ].map((node) => (
          <div
            key={node.name}
            className={`rounded-xl border bg-gradient-to-br px-3 py-1.5 text-xs font-medium shadow-lg backdrop-blur-md transition-transform duration-200 hover:-translate-y-0.5 ${node.color}`}
          >
            {node.name}
          </div>
        ))}
      </div>

      {/* 3D Perspective Laptop + Mobile Companion Stage */}
      <div className="relative z-10 flex items-end justify-center gap-3 w-full [perspective:900px]">
        {/* Primary 3D Laptop Mockup */}
        <button
          type="button"
          onClick={onLaunchBuilder}
          aria-label="Open RoxForge AI Workspace Preview"
          className="group relative flex-1 min-w-0 rounded-xl border border-violet-400/35 bg-[#0c091d]/95 p-3.5 text-left shadow-2xl shadow-violet-900/50 transition-transform duration-300 hover:[transform:rotateX(3deg)_translateY(-3px)] focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2 mb-2.5">
            <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap truncate">
              roxforge-workspace
            </span>
            <span className="font-mono text-[10px] text-cyan-300 whitespace-nowrap shrink-0">
              {activeModel}
            </span>
          </div>
          <div className="grid grid-cols-12 gap-2.5">
            <div className="col-span-4 space-y-1.5 rounded-lg bg-white/[0.03] p-2 border border-white/5">
              <div className="h-1.5 w-full max-w-[44px] rounded bg-violet-400/50" />
              <div className="h-1.5 w-full max-w-[52px] rounded bg-slate-600/60" />
              <div className="h-1.5 w-full max-w-[38px] rounded bg-cyan-400/45" />
              <div className="h-1.5 w-full max-w-[48px] rounded bg-slate-600/60" />
            </div>
            <div className="col-span-8 space-y-2 rounded-lg bg-gradient-to-br from-violet-950/60 to-slate-900/80 p-2.5 border border-violet-500/25">
              <div className="flex items-center justify-between gap-2">
                <div className="h-2 w-16 rounded bg-white/80" />
                <div className="h-3 w-8 rounded bg-cyan-400/35" />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="h-8 rounded bg-white/[0.05] border border-white/10" />
                <div className="h-8 rounded bg-white/[0.05] border border-white/10" />
              </div>
              <div className="text-[11px] font-medium text-violet-200/90 group-hover:text-cyan-300 transition-colors whitespace-nowrap truncate">
                Enter AI Workspace →
              </div>
            </div>
          </div>
        </button>

        {/* Companion Mobile Frame */}
        <div
          aria-hidden="true"
          className="hidden 2xl:flex w-20 shrink-0 flex-col rounded-xl border border-cyan-400/35 bg-[#090717]/95 p-2 shadow-xl shadow-cyan-950/40"
        >
          <div className="mx-auto mb-2 h-1 w-6 rounded-full bg-slate-600" />
          <div className="rounded-lg bg-gradient-to-b from-violet-600/30 to-cyan-500/20 p-1.5 border border-white/10 space-y-1.5">
            <div className="h-1.5 w-10 rounded bg-white/75" />
            <div className="h-6 rounded bg-black/40 border border-white/10" />
            <div className="h-3.5 rounded bg-cyan-400/40" />
          </div>
        </div>
      </div>

      {/* Glowing Cybernetic Pedestal Base */}
      <div
        aria-hidden="true"
        className="mt-4 h-2.5 w-4/5 max-w-sm rounded-full bg-gradient-to-r from-transparent via-cyan-400/65 to-transparent shadow-[0_0_24px_rgba(34,211,238,0.65)]"
      />
    </div>
  );
}
