import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  FileUp,
  FolderOpen,
  Layers,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { AiProviderItem, ProjectFile, ProjectRecord } from '../../types/roxforge.ts';
import {
  createSpeechRecognizer,
  parseUploadedCodeFiles,
  type SpeechRecognitionLike,
  type UploadedImageContext,
} from '../../utils/uploadParser.ts';

interface HomeScreenProps {
  providers: AiProviderItem[];
  projects: ProjectRecord[];
  busyAi: boolean;
  onGenerateApp: (params: {
    prompt: string;
    providerId?: number;
    uploadedFiles?: ProjectFile[];
    imageAttachment?: { mimeType: string; dataBase64: string };
  }) => Promise<void>;
  onOpenProject: (projectId: number) => Promise<void>;
  onViewAllProjects: () => void;
}

const SUGGESTED_PROMPTS = [
  {
    title: 'E-Commerce Store + Admin',
    prompt:
      'Build a complete modern e-commerce store with product catalog, cart, checkout flow, PostgreSQL tables, and an isolated Admin Panel for inventory & orders.',
  },
  {
    title: 'SaaS Platform with Billing',
    prompt:
      'Create a B2B SaaS analytics platform with subscription tiers, PostgreSQL schema, API routes, user role management, and an Auto-Admin console.',
  },
  {
    title: 'Business CRM & Dashboard',
    prompt:
      'Build a responsive business CRM application with customer pipeline, team permissions, analytics dashboard, and PostgreSQL database schema.',
  },
  {
    title: 'Android-Ready Mobile Web App',
    prompt:
      'Build a mobile-first responsive task and expense manager web app optimized for Android viewports with offline-friendly UI, API routes, and Admin settings.',
  },
];

export function HomeScreen({
  providers,
  projects,
  busyAi,
  onGenerateApp,
  onOpenProject,
  onViewAllProjects,
}: HomeScreenProps) {
  const [prompt, setPrompt] = useState('');
  const [selectedProviderId, setSelectedProviderId] = useState<number | undefined>(
    providers.find((p) => p.isDefault)?.id ?? providers[0]?.id,
  );
  const [uploadedFiles, setUploadedFiles] = useState<ProjectFile[]>([]);
  const [uploadedImage, setUploadedImage] = useState<UploadedImageContext | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognizerRef = useRef<SpeechRecognitionLike | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);

    const parsed = await parseUploadedCodeFiles(fileList);
    if (parsed.error) {
      setUploadError(parsed.error);
    } else {
      if (parsed.files.length > 0) {
        setUploadedFiles((prev) => [...prev, ...parsed.files].slice(0, 20));
      }
      if (parsed.image) {
        setUploadedImage(parsed.image);
      }
    }
    e.target.value = '';
  };

  const handleToggleMic = () => {
    if (listening && recognizerRef.current) {
      recognizerRef.current.stop();
      setListening(false);
      return;
    }

    const recognizer = createSpeechRecognizer();
    if (!recognizer) {
      setUploadError('Voice dictation is not supported in this browser.');
      return;
    }
    setUploadError(null);
    recognizerRef.current = recognizer;
    recognizer.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setPrompt((prev) => (prev ? `${prev.trim()} ${transcript}` : transcript));
      }
    };
    recognizer.onerror = () => setListening(false);
    recognizer.onend = () => setListening(false);
    setListening(true);
    recognizer.start();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || busyAi) return;
    const text = prompt.trim();
    const filesToSend = uploadedFiles.length > 0 ? uploadedFiles : undefined;
    const imageToSend = uploadedImage
      ? { mimeType: uploadedImage.mimeType, dataBase64: uploadedImage.dataBase64 }
      : undefined;

    await onGenerateApp({
      prompt: text,
      providerId: selectedProviderId ?? providers[0]?.id,
      uploadedFiles: filesToSend,
      imageAttachment: imageToSend,
    });
  };

  const recentProjects = projects.slice(0, 6);

  return (
    <div className="flex-1 overflow-y-auto bg-white">
      <div className="max-w-4xl mx-auto px-4 sm:px-8 py-10 sm:py-14 space-y-10">
        {/* Hero Heading */}
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200/80 bg-violet-50/70 px-3 py-1 text-xs font-medium text-violet-700">
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI App &amp; Website Builder</span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-slate-900">
            Build your ideas with RoxForge AI
          </h1>
          <p className="text-sm text-slate-500 max-w-xl mx-auto">
            Describe a website, SaaS product, e-commerce store, or mobile-ready web app with automatic database schemas and isolated admin panels.
          </p>
        </div>

        {/* Main Prompt Composer Card */}
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 bg-white shadow-sm focus-within:border-violet-400 focus-within:ring-4 focus-within:ring-violet-50 transition-all overflow-hidden"
        >
          <textarea
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
            placeholder="Describe what you want to build... e.g. 'Build an online inventory & order management SaaS with PostgreSQL and an Admin Dashboard'"
            aria-label="Prompt input to generate application"
            className="w-full resize-none border-0 bg-white px-5 pt-5 pb-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />

          {/* Attachments Preview Strip */}
          {(uploadedFiles.length > 0 || uploadedImage || uploadError) && (
            <div className="px-5 pb-3 space-y-2">
              {uploadError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
                  {uploadError}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {uploadedFiles.map((f) => (
                  <span
                    key={f.path}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-700"
                  >
                    <Paperclip className="h-3 w-3 text-slate-400" />
                    <span className="max-w-[160px] truncate">{f.path}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${f.path}`}
                      onClick={() =>
                        setUploadedFiles((prev) => prev.filter((item) => item.path !== f.path))
                      }
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                {uploadedImage && (
                  <span className="inline-flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50/50 px-2.5 py-1 text-[11px] text-slate-700">
                    <img
                      src={uploadedImage.previewUrl}
                      alt={uploadedImage.name}
                      className="h-5 w-5 rounded object-cover"
                    />
                    <span className="max-w-[140px] truncate">{uploadedImage.name}</span>
                    <button
                      type="button"
                      aria-label="Remove image"
                      onClick={() => setUploadedImage(null)}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Composer Action Bar */}
          <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".zip,.html,.css,.js,.ts,.tsx,.jsx,.json,.sql,.md,.txt,image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <FileUp className="h-3.5 w-3.5 text-slate-500" />
                <span>Upload Files</span>
              </button>

              {providers.length > 0 && (
                <select
                  aria-label="Home AI model selector"
                  value={selectedProviderId ?? providers[0]?.id}
                  onChange={(e) => setSelectedProviderId(Number(e.target.value))}
                  className="max-w-[200px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-700 focus:border-violet-500 focus:outline-none"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.modelName}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={handleToggleMic}
                aria-label={listening ? 'Stop voice dictation' : 'Voice prompt dictation'}
                className={`inline-flex items-center justify-center rounded-xl border p-2 transition-colors ${
                  listening
                    ? 'border-rose-300 bg-rose-50 text-rose-600'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
                title={listening ? 'Listening... click to stop' : 'Voice input'}
              >
                {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              </button>
            </div>

            <button
              type="submit"
              disabled={busyAi || !prompt.trim()}
              className="inline-flex items-center gap-2 rounded-xl rox-accent-btn px-5 py-2 text-xs font-semibold text-white transition-all disabled:opacity-55"
            >
              {busyAi ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Generating...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Generate</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Suggested Project Prompts */}
        <section aria-label="Suggested project prompts" className="space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Suggested Prompts
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {SUGGESTED_PROMPTS.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => setPrompt(item.prompt)}
                className="group rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-left hover:border-violet-300 hover:bg-violet-50/30 transition-colors flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-800 group-hover:text-violet-800">
                    {item.title}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 line-clamp-2">{item.prompt}</div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-violet-600 shrink-0 mt-0.5" />
              </button>
            ))}
          </div>
        </section>

        {/* Recent Projects */}
        <section aria-label="Recent projects" className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Recent Projects
            </div>
            {projects.length > 0 && (
              <button
                type="button"
                onClick={onViewAllProjects}
                className="text-xs font-medium text-violet-700 hover:text-violet-900"
              >
                View all ({projects.length})
              </button>
            )}
          </div>

          {recentProjects.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-500">
              No projects created yet. Enter a prompt above to build your first application.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {recentProjects.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => onOpenProject(project.id)}
                  className="rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-violet-300 hover:shadow-xs transition-all space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 truncate">
                      <FolderOpen className="h-3.5 w-3.5 text-violet-600 shrink-0" />
                      <span className="truncate">{project.name}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      v{project.activeVersion}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 line-clamp-2">{project.description}</p>
                  <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Layers className="h-3 w-3" />
                      {project.appType}
                    </span>
                    {project.hasAutoAdmin && (
                      <span className="inline-flex items-center gap-1 text-violet-700 font-medium">
                        <ShieldCheck className="h-3 w-3" />
                        Auto Admin
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {project.status}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
