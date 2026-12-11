import JSZip from 'jszip';
import type { ProjectFile } from '../types/roxforge.ts';
import { sanitizeUploadedFilePath } from './forgeLogic.ts';

export interface UploadedImageContext {
  name: string;
  mimeType: string;
  dataBase64: string;
  previewUrl: string;
}

export async function parseUploadedCodeFiles(fileList: FileList): Promise<{
  files: ProjectFile[];
  image?: UploadedImageContext;
  error?: string;
}> {
  const parsed: ProjectFile[] = [];
  let image: UploadedImageContext | undefined;

  try {
    for (const file of Array.from(fileList)) {
      if (file.type.startsWith('image/')) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => reject(new Error('Image read failed'));
          reader.readAsDataURL(file);
        });
        const commaIdx = dataUrl.indexOf(',');
        if (commaIdx !== -1) {
          image = {
            name: file.name,
            mimeType: file.type,
            dataBase64: dataUrl.slice(commaIdx + 1),
            previewUrl: dataUrl,
          };
        }
        continue;
      }

      if (file.name.toLowerCase().endsWith('.zip')) {
        const zip = await JSZip.loadAsync(file);
        const entries = Object.values(zip.files).filter((entry) => !entry.dir);
        for (const entry of entries.slice(0, 20)) {
          const safePath = sanitizeUploadedFilePath(entry.name);
          if (!safePath) continue;
          if (/\.(png|jpg|jpeg|webp|gif|ico|woff2?|pdf)$/i.test(safePath)) continue;
          const text = await entry.async('string');
          const ext = safePath.split('.').pop() || 'txt';
          parsed.push({
            path: safePath,
            language: ext,
            content: text.slice(0, 50_000),
          });
        }
      } else {
        const safePath = sanitizeUploadedFilePath(file.name);
        if (!safePath) continue;
        const text = await file.text();
        const ext = safePath.split('.').pop() || 'txt';
        parsed.push({
          path: safePath,
          language: ext,
          content: text.slice(0, 50_000),
        });
      }
    }

    if (parsed.length === 0 && !image) {
      return { files: [], error: 'No readable code, text, ZIP, or image files found.' };
    }
    return { files: parsed, image };
  } catch {
    return { files: [], error: 'Unable to read uploaded file or ZIP archive.' };
  }
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function createSpeechRecognizer(): SpeechRecognitionLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!Ctor) return null;
  const instance = new Ctor();
  instance.lang = 'en-US';
  instance.interimResults = false;
  instance.maxAlternatives = 1;
  return instance;
}
