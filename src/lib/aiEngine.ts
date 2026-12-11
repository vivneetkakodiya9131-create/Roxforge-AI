import { GoogleGenAI, Type } from '@google/genai';
import { decryptSecret } from './crypto.ts';
import type { ProjectFile } from '../db/schema.ts';
import { isSafePublicHttpsUrl } from '../utils/forgeLogic.ts';

const geminiClient = new GoogleGenAI({
  apiKey: process.env['GEMINI_API_KEY'],
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface ProviderRecord {
  id: number;
  providerType: string;
  label: string;
  baseUrl: string | null;
  modelName: string;
  encryptedApiKey: string | null;
  isDefault: boolean;
  isFallback: boolean;
  healthStatus?: string;
}

export interface GeneratedWorkspaceOutput {
  projectName: string;
  description: string;
  appType: string;
  requiresAdmin: boolean;
  summary: string;
  dbSchemaSql: string;
  adminModules: string[];
  adminRoles: string[];
  files: ProjectFile[];
  providerIdUsed: number;
  providerUsed: string;
  modelUsed: string;
  usedFallback: boolean;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
}

function getDefaultBaseUrl(providerType: string, customBaseUrl: string | null): string {
  if (customBaseUrl && isSafePublicHttpsUrl(customBaseUrl)) {
    return customBaseUrl.replace(/\/+$/, '');
  }
  switch (providerType) {
    case 'openai':
      return 'https://api.openai.com/v1';
    case 'deepseek':
      return 'https://api.deepseek.com/v1';
    case 'llama':
      return 'https://api.groq.com/openai/v1';
    case 'anthropic':
      return 'https://api.anthropic.com/v1';
    default:
      return 'https://api.openai.com/v1';
  }
}

function getChatCompletionsUrl(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, '');
  return clean.endsWith('/chat/completions') ? clean : `${clean}/chat/completions`;
}

function getAnthropicMessagesUrl(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, '');
  return clean.endsWith('/messages') ? clean : `${clean}/messages`;
}

export function formatAiErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? 'AI request failed.');
  try {
    const parsed = JSON.parse(raw) as { error?: { code?: number; message?: string; status?: string } };
    if (parsed?.error?.message) {
      const code = parsed.error.code ? `HTTP ${parsed.error.code}: ` : '';
      return `${code}${parsed.error.message}`;
    }
  } catch {
    // raw text is not JSON
  }
  return raw.slice(0, 240);
}

function isTransientUpstreamError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /503|429|UNAVAILABLE|overloaded|rate limit|timeout|ECONNRESET/i.test(msg);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function testProviderConnection(provider: ProviderRecord): Promise<{
  ok: boolean;
  latencyMs: number;
  message: string;
}> {
  const start = Date.now();
  try {
    if (provider.providerType === 'gemini') {
      if (!process.env['GEMINI_API_KEY']) {
        return {
          ok: false,
          latencyMs: Date.now() - start,
          message: 'Server GEMINI_API_KEY secret is not configured in environment.',
        };
      }
      const primaryModel = provider.modelName || 'gemini-4-hydrogen';
      const candidateModels =
        primaryModel === 'gemini-3.5-flash-lite'
          ? ['gemini-3.5-flash-lite']
          : [primaryModel, 'gemini-3.5-flash-lite'];

      let lastErr: unknown;
      for (const candidate of candidateModels) {
        const maxAttempts = candidate === 'gemini-3.5-flash-lite' ? 2 : 1;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          try {
            const response = await geminiClient.models.generateContent({
              model: candidate,
              contents: 'Respond with OK.',
            });
            const note =
              candidate !== primaryModel
                ? `Connected via fallback model ${candidate} (${primaryModel} temporarily busy).`
                : `Connected to ${candidate} cleanly.`;
            return {
              ok: Boolean(response.text),
              latencyMs: Date.now() - start,
              message: note,
            };
          } catch (err) {
            lastErr = err;
            if (!isTransientUpstreamError(err)) break;
            if (attempt + 1 < maxAttempts) await sleep(350);
          }
        }
      }
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: formatAiErrorMessage(lastErr),
      };
    }

    if (!provider.encryptedApiKey) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: 'No API key stored for this provider.',
      };
    }
    const apiKey = decryptSecret(provider.encryptedApiKey);
    const baseUrl = getDefaultBaseUrl(provider.providerType, provider.baseUrl);
    if (!isSafePublicHttpsUrl(baseUrl)) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: 'Blocked unsafe or non-HTTPS provider URL.',
      };
    }

    if (provider.providerType === 'anthropic') {
      const resp = await fetch(getAnthropicMessagesUrl(baseUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: provider.modelName,
          max_tokens: 16,
          messages: [{ role: 'user', content: 'Say OK' }],
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!resp.ok) {
        const errText = await resp.text();
        return {
          ok: false,
          latencyMs: Date.now() - start,
          message: `Anthropic API returned HTTP ${resp.status}: ${errText.slice(0, 140)}`,
        };
      }
      return {
        ok: true,
        latencyMs: Date.now() - start,
        message: `Verified Anthropic (${provider.modelName}) connection.`,
      };
    }

    const resp = await fetch(getChatCompletionsUrl(baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: provider.modelName,
        max_tokens: 16,
        messages: [{ role: 'user', content: 'Say OK' }],
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: `Provider returned HTTP ${resp.status}: ${errText.slice(0, 140)}`,
      };
    }
    return {
      ok: true,
      latencyMs: Date.now() - start,
      message: `Verified ${provider.label} (${provider.modelName}) endpoint.`,
    };
  } catch (error: unknown) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: formatAiErrorMessage(error),
    };
  }
}

async function callExternalJsonCompletion(
  provider: ProviderRecord,
  systemInstruction: string,
  userPrompt: string,
): Promise<{ rawText: string; promptTokens: number; completionTokens: number }> {
  if (!provider.encryptedApiKey) {
    throw new Error('Provider API key is not configured.');
  }
  const apiKey = decryptSecret(provider.encryptedApiKey);
  const baseUrl = getDefaultBaseUrl(provider.providerType, provider.baseUrl);
  if (!isSafePublicHttpsUrl(baseUrl)) {
    throw new Error('Blocked unsafe provider base URL.');
  }

  if (provider.providerType === 'anthropic') {
    const resp = await fetch(getAnthropicMessagesUrl(baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: provider.modelName,
        max_tokens: 4096,
        system: `${systemInstruction}\nReturn strictly valid JSON only.`,
        messages: [{ role: 'user', content: userPrompt }],
      }),
      signal: AbortSignal.timeout(40000),
    });
    if (!resp.ok) {
      const errBody = await resp.text();
      throw new Error(`Anthropic HTTP ${resp.status}: ${errBody.slice(0, 160)}`);
    }
    const data = (await resp.json()) as {
      content?: Array<{ text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    return {
      rawText: data.content?.[0]?.text ?? '{}',
      promptTokens: data.usage?.input_tokens ?? 0,
      completionTokens: data.usage?.output_tokens ?? 0,
    };
  }

  const resp = await fetch(getChatCompletionsUrl(baseUrl), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: provider.modelName,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: `${systemInstruction}\nReturn strictly valid JSON.` },
        { role: 'user', content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(40000),
  });
  if (!resp.ok) {
    const errBody = await resp.text();
    throw new Error(`${provider.label} HTTP ${resp.status}: ${errBody.slice(0, 160)}`);
  }
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  return {
    rawText: data.choices?.[0]?.message?.content ?? '{}',
    promptTokens: data.usage?.prompt_tokens ?? 0,
    completionTokens: data.usage?.completion_tokens ?? 0,
  };
}

async function callGeminiStructuredGeneration(
  modelName: string,
  systemInstruction: string,
  userPrompt: string,
  imageAttachment?: { mimeType: string; dataBase64: string },
): Promise<{ rawText: string; promptTokens: number; completionTokens: number }> {
  if (!process.env['GEMINI_API_KEY']) {
    throw new Error('Server GEMINI_API_KEY secret is not configured.');
  }
  const validModel =
    modelName && modelName.startsWith('gemini-') ? modelName : 'gemini-4-hydrogen';

  const contents = imageAttachment
    ? [
        { text: userPrompt },
        {
          inlineData: {
            mimeType: imageAttachment.mimeType,
            data: imageAttachment.dataBase64,
          },
        },
      ]
    : userPrompt;

  const response = await geminiClient.models.generateContent({
    model: validModel,
    contents,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          projectName: { type: Type.STRING },
          description: { type: Type.STRING },
          appType: { type: Type.STRING },
          requiresAdmin: { type: Type.BOOLEAN },
          summary: { type: Type.STRING },
          dbSchemaSql: { type: Type.STRING },
          adminModules: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          adminRoles: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          files: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                path: { type: Type.STRING },
                language: { type: Type.STRING },
                content: { type: Type.STRING },
              },
              required: ['path', 'language', 'content'],
            },
          },
        },
        required: [
          'projectName',
          'description',
          'appType',
          'requiresAdmin',
          'summary',
          'dbSchemaSql',
          'files',
        ],
      },
    },
  });

  const usage = response.usageMetadata;
  return {
    rawText: response.text ?? '{}',
    promptTokens: usage?.promptTokenCount ?? 0,
    completionTokens: usage?.candidatesTokenCount ?? 0,
  };
}

export async function generateOrModifyProjectWithAI(params: {
  prompt: string;
  mode: 'create' | 'modify' | 'repair';
  existingProject?: {
    name: string;
    description: string;
    appType: string;
    files: ProjectFile[];
    dbSchemaSql: string;
  };
  uploadedFiles?: ProjectFile[];
  imageAttachment?: { mimeType: string; dataBase64: string };
  primaryProvider: ProviderRecord;
  fallbackProviders?: ProviderRecord[];
  fallbackGeminiModel?: string;
  allowFallback: boolean;
}): Promise<GeneratedWorkspaceOutput> {
  const start = Date.now();
  const existingSummary = params.existingProject
    ? `\nExisting Project: ${params.existingProject.name} (${params.existingProject.appType})\nCurrent Files:\n${params.existingProject.files
        .map((f) => `--- ${f.path} ---\n${f.content.slice(0, 2200)}`)
        .join('\n')}\nCurrent SQL:\n${params.existingProject.dbSchemaSql}`
    : '';

  const uploadedSummary =
    params.uploadedFiles && params.uploadedFiles.length > 0
      ? `\nNewly Uploaded Reference Files:\n${params.uploadedFiles
          .slice(0, 12)
          .map((f) => `--- ${f.path} ---\n${f.content.slice(0, 1800)}`)
          .join('\n')}`
      : '';

  const systemInstruction = `You are the RoxForge AI Software Architecture Engine.
Generate clean, working, responsive full-stack web application code in JSON.
Rules:
1. Always include a runnable live preview entry: "index.html", "src/styles.css", and interactive "src/app.js" (no external CDN scripts required). Prefer a clean minimal white interface (#ffffff, light slate borders, violet/blue accents) unless the user asks for another theme.
2. When building React, SaaS, dashboard, or complex applications, also generate modular React source ("src/App.tsx"), Express backend APIs ("server/routes.ts"), and PostgreSQL DDL migrations ("db/migrations/001_init.sql" + matching "dbSchemaSql").
3. When the user requests authentication or user accounts, generate clean login/session routes ("server/auth.ts") and UI form handling without hardcoded credentials.
4. If the app needs administration (SaaS, e-commerce, dashboard, CRM, business management, auth, or explicitly requested), set "requiresAdmin": true and populate "adminModules" (including Admin Dashboard, User Management, Roles & Permissions, Analytics, Database Controls, Application Settings) and "adminRoles".
5. When mode is "modify" or "repair", ONLY return files that need updates or additions while preserving existing files and functionality.
6. Never include placeholder API keys or hardcoded secrets in generated code.
7. Set appType to one of: "saas", "ecommerce", "website", "dashboard", "ai-app", "portfolio".`;

  const userPrompt = `Mode: ${params.mode}\nUser Request: ${params.prompt}${uploadedSummary}${existingSummary}`;

  // Build ordered execution chain: Primary -> (if Gemini primary, flash-lite retry) -> fallbackProviders -> Gemini platform fallback
  type Attempt = {
    provider: ProviderRecord;
    overrideModel?: string;
    isFallback: boolean;
  };
  const attempts: Attempt[] = [{ provider: params.primaryProvider, isFallback: false }];

  if (params.primaryProvider.providerType === 'gemini') {
    if (params.primaryProvider.modelName !== 'gemini-3.5-flash-lite') {
      attempts.push({
        provider: params.primaryProvider,
        overrideModel: 'gemini-3.5-flash-lite',
        isFallback: true,
      });
    }
  }

  if (params.allowFallback) {
    for (const fb of params.fallbackProviders ?? []) {
      if (fb.id === params.primaryProvider.id || !fb.isFallback) continue;
      if (fb.healthStatus === 'offline') continue;
      if (fb.providerType !== 'gemini' && !fb.encryptedApiKey) continue;
      attempts.push({ provider: fb, isFallback: true });
      if (fb.providerType === 'gemini' && fb.modelName !== 'gemini-3.5-flash-lite') {
        attempts.push({
          provider: fb,
          overrideModel: 'gemini-3.5-flash-lite',
          isFallback: true,
        });
      }
    }
    if (params.primaryProvider.providerType !== 'gemini' && process.env['GEMINI_API_KEY']) {
      const hasGeminiFallbackAlready = attempts.some((a) => a.provider.providerType === 'gemini');
      if (!hasGeminiFallbackAlready) {
        const fbModel = params.fallbackGeminiModel || 'gemini-4-hydrogen';
        attempts.push({
          provider: {
            ...params.primaryProvider,
            id: 0,
            providerType: 'gemini',
            modelName: fbModel,
          },
          isFallback: true,
        });
        if (fbModel !== 'gemini-3.5-flash-lite') {
          attempts.push({
            provider: {
              ...params.primaryProvider,
              id: 0,
              providerType: 'gemini',
              modelName: 'gemini-3.5-flash-lite',
            },
            isFallback: true,
          });
        }
      }
    }
  }

  let rawResult: { rawText: string; promptTokens: number; completionTokens: number } | null = null;
  let providerIdUsed = params.primaryProvider.id;
  let providerUsed = params.primaryProvider.providerType;
  let modelUsed = params.primaryProvider.modelName;
  let usedFallback = false;
  let primaryError: unknown;
  let lastError: unknown;

  for (let idx = 0; idx < attempts.length; idx++) {
    const attempt = attempts[idx];
    const modelToRun = attempt.overrideModel || attempt.provider.modelName;
    const hasAnotherGeminiAttempt = attempts
      .slice(idx + 1)
      .some((next) => next.provider.providerType === 'gemini');
    try {
      if (attempt.provider.providerType === 'gemini') {
        const maxGeminiTries = hasAnotherGeminiAttempt ? 1 : 3;
        let geminiAttemptErr: unknown;
        for (let gTry = 0; gTry < maxGeminiTries; gTry++) {
          try {
            rawResult = await callGeminiStructuredGeneration(
              modelToRun,
              systemInstruction,
              userPrompt,
              params.imageAttachment,
            );
            geminiAttemptErr = undefined;
            break;
          } catch (err) {
            geminiAttemptErr = err;
            if (!isTransientUpstreamError(err) || gTry + 1 >= maxGeminiTries) break;
            await sleep(800 * (gTry + 1));
          }
        }
        if (geminiAttemptErr) throw geminiAttemptErr;
      } else {
        rawResult = await callExternalJsonCompletion(
          attempt.provider,
          systemInstruction,
          userPrompt,
        );
      }

      providerIdUsed = attempt.provider.id;
      providerUsed = attempt.provider.providerType;
      modelUsed = modelToRun;
      usedFallback = attempt.isFallback;
      break;
    } catch (err) {
      if (idx === 0) primaryError = err;
      lastError = err;
    }
  }

  if (!rawResult) {
    const primaryMsg = formatAiErrorMessage(primaryError ?? lastError);
    const lastMsg = formatAiErrorMessage(lastError);
    throw new Error(
      primaryError && lastError && primaryMsg !== lastMsg
        ? `${primaryMsg} (Fallback failed: ${lastMsg})`
        : primaryMsg,
    );
  }

  let parsed: Partial<GeneratedWorkspaceOutput>;
  try {
    const cleaned = rawResult.rawText
      .replace(/^```json\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    parsed = JSON.parse(cleaned) as Partial<GeneratedWorkspaceOutput>;
  } catch {
    throw new Error('AI returned malformed JSON output. Please retry.');
  }

  const latencyMs = Date.now() - start;
  const promptTokens = rawResult.promptTokens || Math.ceil(userPrompt.length / 4);
  const completionTokens = rawResult.completionTokens || Math.ceil(rawResult.rawText.length / 4);

  const rawFiles = Array.isArray(parsed.files) ? parsed.files : [];
  const dbSchemaSql = parsed.dbSchemaSql || params.existingProject?.dbSchemaSql || '';
  const hasMigrationFile = rawFiles.some((f) => f.path.includes('migrations/'));
  const files =
    dbSchemaSql.trim() && !hasMigrationFile && params.mode === 'create'
      ? [
          ...rawFiles,
          {
            path: 'db/migrations/001_init.sql',
            language: 'sql',
            content: dbSchemaSql,
          },
        ]
      : rawFiles;

  return {
    projectName: parsed.projectName || params.existingProject?.name || 'RoxForge Generated App',
    description:
      parsed.description ||
      params.existingProject?.description ||
      params.prompt.slice(0, 180),
    appType: parsed.appType || params.existingProject?.appType || 'saas',
    requiresAdmin: Boolean(parsed.requiresAdmin ?? true),
    summary: parsed.summary || 'Updated application architecture and code.',
    dbSchemaSql,
    adminModules:
      Array.isArray(parsed.adminModules) && parsed.adminModules.length > 0
        ? parsed.adminModules
        : ['Users & RBAC', 'Analytics', 'Database Records', 'Activity Logs', 'Security'],
    adminRoles:
      Array.isArray(parsed.adminRoles) && parsed.adminRoles.length > 0
        ? parsed.adminRoles
        : ['Admin', 'Editor', 'Analyst', 'Viewer'],
    files,
    providerIdUsed,
    providerUsed,
    modelUsed,
    usedFallback,
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
    latencyMs,
  };
}
