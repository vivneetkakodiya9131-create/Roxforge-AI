import type { ProjectAdminConfig, ProjectFile } from '../db/schema.ts';

export interface CodeDiagnostic {
  file: string;
  line: number;
  message: string;
  severity: 'error' | 'warning';
}

export function slugifyProjectName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'roxforge-project';
}

export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return 'Not configured';
  if (trimmed.length <= 8) return '••••••••';
  const prefix = trimmed.slice(0, 3);
  const suffix = trimmed.slice(-4);
  return `${prefix}••••${suffix}`;
}

const PRIVATE_IP_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
];

export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    return !PRIVATE_IP_PATTERNS.some((pattern) => pattern.test(host));
  } catch {
    return false;
  }
}

export function validateProviderConfig(input: {
  providerType: string;
  label: string;
  modelName: string;
  baseUrl?: string;
  apiKey?: string;
  isEdit?: boolean;
}): { valid: boolean; error?: string } {
  const allowed = new Set(['gemini', 'openai', 'anthropic', 'deepseek', 'llama', 'custom']);
  if (!allowed.has(input.providerType)) {
    return { valid: false, error: 'Unsupported AI provider type.' };
  }
  if (!input.label.trim()) {
    return { valid: false, error: 'Provider display label is required.' };
  }
  if (!input.modelName.trim()) {
    return { valid: false, error: 'Model identifier is required.' };
  }
  if (input.providerType !== 'gemini' && !input.isEdit && (!input.apiKey || input.apiKey.trim().length < 8)) {
    return { valid: false, error: 'A valid API key (minimum 8 characters) is required.' };
  }
  if ((input.providerType === 'custom' || input.providerType === 'llama') && input.baseUrl) {
    if (!isSafePublicHttpsUrl(input.baseUrl)) {
      return {
        valid: false,
        error: 'Custom endpoint URL must use HTTPS and point to a public host.',
      };
    }
  }
  return { valid: true };
}

export function mergeProjectFiles(
  existingFiles: ProjectFile[],
  incomingFiles: ProjectFile[],
): ProjectFile[] {
  const map = new Map<string, ProjectFile>();
  for (const file of existingFiles) {
    const cleanPath = sanitizeUploadedFilePath(file.path) ?? file.path.replace(/^\/+/, '');
    if (cleanPath) {
      map.set(cleanPath, { ...file, path: cleanPath });
    }
  }
  for (const file of incomingFiles) {
    const cleanPath = sanitizeUploadedFilePath(file.path);
    if (cleanPath && typeof file.content === 'string') {
      map.set(cleanPath, { ...file, path: cleanPath });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.path.localeCompare(b.path));
}

export function detectPreviewErrors(files: ProjectFile[]): CodeDiagnostic[] {
  const diagnostics: CodeDiagnostic[] = [];
  if (files.length === 0) {
    diagnostics.push({
      file: 'workspace',
      line: 1,
      message: 'Project workspace has no files yet.',
      severity: 'error',
    });
    return diagnostics;
  }

  const hasHtml = files.some((f) => f.path.endsWith('index.html'));
  if (!hasHtml) {
    diagnostics.push({
      file: 'index.html',
      line: 1,
      message: 'Missing root index.html entry document for live preview.',
      severity: 'error',
    });
  }

  for (const file of files) {
    if (!file.content.trim()) {
      diagnostics.push({
        file: file.path,
        line: 1,
        message: 'File is empty.',
        severity: 'warning',
      });
      continue;
    }

    if (file.path.endsWith('.js') || file.path.endsWith('.ts') || file.path.endsWith('.tsx')) {
      let balance = 0;
      const lines = file.content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        for (const ch of lines[i]) {
          if (ch === '{') balance++;
          if (ch === '}') balance--;
        }
      }
      if (balance !== 0) {
        diagnostics.push({
          file: file.path,
          line: lines.length,
          message: `Unbalanced curly braces detected (delta ${balance > 0 ? `+${balance}` : balance}).`,
          severity: 'error',
        });
      }
    }

    if (file.path.endsWith('.py')) {
      const lines = file.content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        if ((trimmed.startsWith('def ') || trimmed.startsWith('class ') || trimmed.startsWith('if ') || trimmed.startsWith('for ') || trimmed.startsWith('while ')) && !trimmed.endsWith(':') && !trimmed.includes('#')) {
          diagnostics.push({
            file: file.path,
            line: i + 1,
            message: `Python syntax warning: statement expected ending colon ':'`,
            severity: 'warning',
          });
        }
      }
    }
  }

  return diagnostics;
}

export function buildPreviewHtml(
  files: ProjectFile[],
  projectName: string,
  adminConfig?: ProjectAdminConfig,
): string {
  const indexFile = files.find((f) => f.path === 'index.html' || f.path.endsWith('/index.html'));
  const cssFiles = files.filter((f) => f.path.endsWith('.css'));
  const jsFiles = files.filter(
    (f) => f.path.endsWith('.js') && !f.path.includes('server') && !f.path.includes('api/'),
  );

  const combinedCss = cssFiles.map((f) => f.content).join('\n');
  const combinedJs = jsFiles.map((f) => f.content).join('\n');

  if (indexFile) {
    let html = indexFile.content;
    if (combinedCss) {
      html = html.includes('</head>')
        ? html.replace('</head>', `<style>\n${combinedCss}\n</style>\n</head>`)
        : `<style>${combinedCss}</style>\n${html}`;
    }
    if (combinedJs) {
      html = html.includes('</body>')
        ? html.replace('</body>', `<script>\n${combinedJs}\n</script>\n</body>`)
        : `${html}\n<script>${combinedJs}</script>`;
    }
    return html;
  }

  const adminBadge = adminConfig?.enabled
    ? `<div style="margin-top:16px;padding:12px 16px;border-radius:10px;background:#f5f3ff;border:1px solid #ddd6fe;font-size:13px;color:#4c1d95;">Isolated Admin Console configured at <code>${adminConfig.adminRoute}</code> · Roles: ${adminConfig.roles.join(', ')}</div>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(projectName)}</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #ffffff; color: #0f172a; padding: 32px; }
    .shell { max-width: 880px; margin: 0 auto; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 28px; }
    h1 { margin: 0 0 8px; font-size: 24px; }
    p { color: #475569; line-height: 1.6; }
    ${combinedCss}
  </style>
</head>
<body>
  <div class="shell">
    <h1>${escapeHtml(projectName)}</h1>
    <p>Generated workspace preview (${files.length} files active).</p>
    ${adminBadge}
  </div>
  <script>${combinedJs}</script>
</body>
</html>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatCompactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

export function formatCurrencyCents(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

export interface ProviderUsageStats {
  providerType: string;
  requests: number;
  totalTokens: number;
  avgLatencyMs: number;
  successRate: number;
}

export function aggregateProviderUsage(
  logs: Array<{
    providerType: string;
    totalTokens: number;
    latencyMs: number;
    status: string;
  }>,
): Record<string, ProviderUsageStats> {
  const buckets = new Map<
    string,
    { requests: number; totalTokens: number; totalLatency: number; successes: number }
  >();

  for (const log of logs) {
    const key = log.providerType.toLowerCase();
    const current = buckets.get(key) ?? {
      requests: 0,
      totalTokens: 0,
      totalLatency: 0,
      successes: 0,
    };
    current.requests += 1;
    current.totalTokens += Math.max(0, Number(log.totalTokens) || 0);
    current.totalLatency += Math.max(0, Number(log.latencyMs) || 0);
    if (log.status === 'success' || log.status === 'fallback') {
      current.successes += 1;
    }
    buckets.set(key, current);
  }

  const summary: Record<string, ProviderUsageStats> = {};
  for (const [providerType, stats] of buckets.entries()) {
    summary[providerType] = {
      providerType,
      requests: stats.requests,
      totalTokens: stats.totalTokens,
      avgLatencyMs: stats.requests > 0 ? Math.round(stats.totalLatency / stats.requests) : 0,
      successRate:
        stats.requests > 0 ? Math.round((stats.successes / stats.requests) * 100) : 100,
    };
  }
  return summary;
}

export function sanitizeUploadedFilePath(rawPath: string): string | null {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!normalized || normalized.length > 180) return null;
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  if (segments.some((seg) => seg === '.' || seg === '..' || seg === 'node_modules' || seg === '.git')) {
    return null;
  }
  return segments.join('/');
}

export function extractSqlTableNames(sql: string): string[] {
  const names: string[] = [];
  const regex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]?([a-zA-Z_][a-zA-Z0-9_]*)["`]?/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(sql)) !== null) {
    if (match[1] && !names.includes(match[1])) {
      names.push(match[1]);
    }
  }
  return names;
}

export type MarketplaceCategory = 'all' | 'saas' | 'ecommerce' | 'landing' | 'admin';

export function normalizeTemplateCategory(
  rawCategory: string,
): Exclude<MarketplaceCategory, 'all'> {
  const cat = rawCategory.trim().toLowerCase();
  if (cat === 'ecommerce' || cat === 'e-commerce' || cat === 'store') {
    return 'ecommerce';
  }
  if (cat === 'landing' || cat === 'landing-page' || cat === 'website' || cat === 'portfolio') {
    return 'landing';
  }
  if (cat === 'admin' || cat === 'dashboard' || cat === 'admin-dashboard') {
    return 'admin';
  }
  return 'saas';
}

export function filterMarketplaceTemplates<
  T extends { title: string; category: string; description: string; stack: string },
>(templates: T[], categoryFilter: MarketplaceCategory, searchQuery: string): T[] {
  const q = searchQuery.trim().toLowerCase();
  return templates.filter((tpl) => {
    const matchesCategory =
      categoryFilter === 'all' || normalizeTemplateCategory(tpl.category) === categoryFilter;
    if (!matchesCategory) return false;
    if (!q) return true;
    return (
      tpl.title.toLowerCase().includes(q) ||
      tpl.description.toLowerCase().includes(q) ||
      tpl.stack.toLowerCase().includes(q) ||
      tpl.category.toLowerCase().includes(q)
    );
  });
}

export function parseGithubRepoSlug(
  input: string,
): { owner: string; repo: string; fullName: string } | null {
  const raw = input.trim();
  if (!raw) return null;

  let candidate = raw;
  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    try {
      const url = new URL(raw);
      if (!url.hostname.toLowerCase().endsWith('github.com')) return null;
      candidate = url.pathname.replace(/^\/+/, '').replace(/\.git$/i, '');
    } catch {
      return null;
    }
  } else if (raw.startsWith('git@github.com:')) {
    candidate = raw.slice('git@github.com:'.length).replace(/\.git$/i, '');
  }

  const parts = candidate.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, '');
  if (!/^[a-zA-Z0-9_.-]+$/.test(owner) || !/^[a-zA-Z0-9_.-]+$/.test(repo)) {
    return null;
  }
  return { owner, repo, fullName: `${owner}/${repo}` };
}

const SKIPPED_GITHUB_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.bmp',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.zip',
  '.tar',
  '.gz',
  '.pdf',
  '.mp4',
  '.mov',
  '.mp3',
  '.wav',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
]);

export function isPullableGithubPath(rawPath: string): boolean {
  const clean = sanitizeUploadedFilePath(rawPath);
  if (!clean) return false;
  const lower = clean.toLowerCase();
  if (
    lower.startsWith('dist/') ||
    lower.startsWith('build/') ||
    lower.startsWith('.next/') ||
    lower === 'package-lock.json' ||
    lower === 'yarn.lock' ||
    lower === 'pnpm-lock.yaml'
  ) {
    return false;
  }
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx !== -1) {
    const ext = lower.slice(dotIdx);
    if (SKIPPED_GITHUB_EXTENSIONS.has(ext)) return false;
  }
  return true;
}

