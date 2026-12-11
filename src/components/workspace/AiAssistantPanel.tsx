import React, { useEffect, useRef, useState } from 'react';
import {
  FileUp,
  History,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AiProviderItem,
  ProjectDetailsBundle,
  ProjectFile,
} from '../../types/roxforge.ts';
import {
  createSpeechRecognizer,
  parseUploadedCodeFiles,
  type SpeechRecognitionLike,
  type UploadedImageContext,
} from '../../utils/uploadParser.ts';

interface AiAssistantPanelProps {
  bundle: ProjectDetailsBundle | null;
  providers: AiProviderItem[];
  busyAi: boolean;
  onExecuteAiBuild: (params: {
    prompt: string;
    mode: 'create' | 'modify' | 'repair';
    providerId?: number;
    forceNew?: boolean;
    uploadedFiles?: ProjectFile[];
    imageAttachment?: { mimeType: string; dataBase64: string };
  }) => Promise<void>;
  onRollbackVersion: (versionId: number) => Promise<void>;
  onOpenApiSettings: () => void;
}

const PROMPT_SUGGESTIONS = [
  'Add user & admin login',
  'Enhance the Auto-Admin dashboard',
  'Add PostgreSQL tables & REST API',
  'Refine responsive mobile layout',
];

export function AiAssistantPanel({
  bundle,
  providers,
  busyAi,
  onExecuteAiBuild,
  onRollbackVersion,
  onOpenApiSettings,
}: AiAssistantPanelProps) {
  const [panelTab, setPanelTab] = useState<'chat' | 'history'>('chat');
  const [prompt, setPrompt] = useState('');
  const [buildTarget, setBuildTarget] = useState<'modify' | 'create'>('modify');
  const [selectedProviderId, setSelectedProviderId] = useState<number | undefined>(
    providers.find((p) => p.isDefault)?.id ?? providers[0]?.id,
  );
  const [uploadedFiles, setUploadedFiles] = useState<ProjectFile[]>([]);
  const [uploadedImage, setUploadedImage] = useState<UploadedImageContext | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const recognizerRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    if (providers.length === 0) {
      setSelectedProviderId(undefined);
      return;
    }
    const defaultProvider = providers.find((p) => p.isDefault) ?? providers[0];
    setSelectedProviderId((prev) => {
      if (prev && providers.some((p) => p.id === prev)) return prev;
      return defaultProvider.id;
    });
  }, [providers]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [bundle?.messages.length, busyAi]);

  const handleFileOrZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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

    setPrompt('');
    setUploadedFiles([]);
    setUploadedImage(null);
    setUploadError(null);
    setPanelTab('chat');

    await onExecuteAiBuild({
      prompt: text,
      mode: buildTarget === 'create' || !bundle ? 'create' : 'modify',
      providerId: selectedProviderId,
      forceNew: buildTarget === 'create',
      uploadedFiles: filesToSend,
      imageAttachment: imageToSend,
    });
  };

  const messages = bundle?.messages ?? [];
  const versions = bundle?.versions ?? [];

  return (
    <section
      aria-label="AI Assistant Panel"
      className="flex flex-col h-full bg-white border-r border-slate-200 min-h-0"
    >
      {/* Assistant / Action History Tabs matching reference screenshot */}
      <div className="h-11 shrink-0 border-b border-slate-200 px-3 flex items-center justify-between gap-2 bg-white">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPanelTab('chat')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              panelTab === 'chat'
                ? 'border-b-2 border-violet-600 text-violet-700 rounded-b-none'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI Assistant</span>
          </button>
          <button
            type="button"
            onClick={() => setPanelTab('history')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              panelTab === 'history'
                ? 'border-b-2 border-violet-600 text-violet-700 rounded-b-none'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>Action History ({versions.length})</span>
          </button>
        </div>

        <span
          className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
            busyAi
              ? 'bg-violet-50 text-violet-700 border border-violet-200'
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          {busyAi ? 'Building...' : 'Ready'}
        </span>
      </div>

      {panelTab === 'history' ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-2 bg-white min-h-0">
          {versions.length === 0 ? (
            <p className="text-xs text-slate-500">No version snapshots saved yet.</p>
          ) : (
            versions.map((ver) => (
              <div
                key={ver.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-mono font-semibold text-violet-700">
                    v{ver.versionNumber}
                  </div>
                  <div className="text-slate-700 truncate">{ver.summary}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await onRollbackVersion(ver.id);
                    setPanelTab('chat');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 shrink-0"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restore</span>
                </button>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-white min-h-0">
          {messages.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-xs text-slate-600 leading-relaxed">
              Ask me to update UI sections, add backend routes, generate PostgreSQL tables, or extend the Auto Admin panel. Existing project files are preserved automatically.
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'ml-6 bg-violet-50 border border-violet-200/80 text-slate-900'
                    : 'mr-3 bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                <div className="whitespace-pre-wrap">{msg.content}</div>
                {msg.modelUsed && (
                  <div className="mt-1.5 flex items-center gap-2 font-mono text-[10px] text-slate-500 tabular-nums">
                    <span>{msg.modelUsed}</span>
                    {msg.tokensUsed > 0 && <span>· {msg.tokensUsed.toLocaleString()} tok</span>}
                  </div>
                )}
              </div>
            ))
          )}

          {busyAi && (
            <div className="mr-3 rounded-xl border border-violet-200 bg-violet-50/70 p-3.5 space-y-2 text-xs text-violet-900 shadow-xs">
              <div className="flex items-center gap-2 font-semibold">
                <Loader2 className="h-4 w-4 animate-spin text-violet-600 shrink-0" />
                <span>Autonomous Coding Engine Active</span>
              </div>
              <div className="space-y-1 font-mono text-[11px] text-violet-800/90 bg-white/80 rounded-lg p-2 border border-violet-100">
                <div>[RUNNING] Analyzing requirements & choosing stack</div>
                <div>[RUNNING] Generating frontend & backend files</div>
                <div>[RUNNING] Compiling & verifying bundle with esbuild</div>
                <div>[RUNNING] Auto-repairing build diagnostics if required</div>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>
      )}

      {/* Bottom Prompt Composer */}
      <div className="shrink-0 border-t border-slate-200 bg-slate-50/60 p-3 space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {PROMPT_SUGGESTIONS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setPrompt(item)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-violet-300 hover:text-violet-700 transition-colors"
            >
              {item}
            </button>
          ))}
        </div>

        {(uploadedFiles.length > 0 || uploadedImage || uploadError) && (
          <div className="space-y-1.5">
            {uploadError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                {uploadError}
              </div>
            )}
            <div className="flex flex-wrap gap-1.5">
              {uploadedFiles.map((f) => (
                <div
                  key={f.path}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 font-mono"
                >
                  <Paperclip className="h-3 w-3 text-slate-400" />
                  <span className="max-w-[140px] truncate">{f.path}</span>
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
                </div>
              ))}
              {uploadedImage && (
                <div className="inline-flex items-center gap-2 rounded-lg border border-violet-200 bg-white px-2 py-1 text-[11px] text-slate-700">
                  <img
                    src={uploadedImage.previewUrl}
                    alt={uploadedImage.name}
                    className="h-5 w-5 rounded object-cover"
                  />
                  <span className="max-w-[120px] truncate">{uploadedImage.name}</span>
                  <button
                    type="button"
                    aria-label="Remove attached image"
                    onClick={() => setUploadedImage(null)}
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".zip,.html,.css,.js,.ts,.tsx,.jsx,.json,.sql,.md,.txt"
              onChange={handleFileOrZipUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              title="Upload source files or ZIP archive"
            >
              <FileUp className="h-3.5 w-3.5 text-slate-500" />
              <span>File / ZIP</span>
            </button>

            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileOrZipUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              title="Upload UI screenshot or design image"
            >
              <ImagePlus className="h-3.5 w-3.5 text-slate-500" />
              <span>Image</span>
            </button>

            <select
              aria-label="Build target mode"
              value={buildTarget}
              onChange={(e) => setBuildTarget(e.target.value as 'modify' | 'create')}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 focus:border-violet-500 focus:outline-none"
            >
              <option value="modify">Edit Active App</option>
              <option value="create">New App</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            {providers.length > 0 && (
              <select
                aria-label="AI model selector"
                value={selectedProviderId ?? providers[0]?.id}
                onChange={(e) => setSelectedProviderId(Number(e.target.value))}
                className="max-w-[180px] rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-700 focus:border-violet-500 focus:outline-none"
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
              aria-label={listening ? 'Stop voice input' : 'Voice prompt input'}
              className={`rounded-lg border p-1.5 transition-colors ${
                listening
                  ? 'border-rose-300 bg-rose-50 text-rose-600'
                  : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
              }`}
              title={listening ? 'Stop dictation' : 'Voice input'}
            >
              {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onOpenApiSettings}
              aria-label="Configure AI providers"
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-violet-700"
            >
              Keys
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
            placeholder="Describe changes or new features... (Enter to build)"
            aria-label="AI build prompt"
            className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-100 resize-none shadow-xs"
          />
          <button
            type="submit"
            disabled={busyAi || !prompt.trim()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl rox-accent-btn py-2.5 text-xs font-semibold text-white transition-all disabled:opacity-55"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{busyAi ? 'Executing AI Build...' : 'Execute AI Build'}</span>
          </button>
        </form>
      </div>
    </section>
  );
}
