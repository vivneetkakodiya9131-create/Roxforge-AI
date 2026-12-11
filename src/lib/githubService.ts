import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { platformSettings, type ProjectFile } from '../db/schema.ts';
import type { GithubConnectionStatus, GithubRepoItem } from '../types/roxforge.ts';
import { decryptSecret, encryptSecret } from './crypto.ts';
import { isPullableGithubPath, maskApiKey, parseGithubRepoSlug } from '../utils/forgeLogic.ts';

const GITHUB_SETTINGS_KEY = 'github_connection_owner';
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const OAUTH_STATE_MAX_ENTRIES = 500;

interface StoredGithubConnection {
  encryptedToken: string;
  tokenHint: string;
  authMethod: 'oauth' | 'token';
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  scopes: string[];
  connectedAt: string;
}

interface PendingOAuthEntry {
  nonceHash: string;
  expiresAt: number;
}

const g = globalThis as typeof globalThis & {
  __roxforgeGithubOAuthStates?: Map<string, PendingOAuthEntry>;
};
if (!g.__roxforgeGithubOAuthStates) {
  g.__roxforgeGithubOAuthStates = new Map<string, PendingOAuthEntry>();
}

function getOAuthStateStore(): Map<string, PendingOAuthEntry> {
  return g.__roxforgeGithubOAuthStates!;
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawVal = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function hashNonce(nonce: string): string {
  return crypto.createHash('sha256').update(nonce).digest('hex');
}

export function createGithubOAuthState(): { state: string; nonce: string } {
  const store = getOAuthStateStore();
  const now = Date.now();
  for (const [key, entry] of store.entries()) {
    if (entry.expiresAt <= now) {
      store.delete(key);
    }
  }
  if (store.size >= OAUTH_STATE_MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey) store.delete(oldestKey);
  }
  const state = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64url');
  store.set(state, {
    nonceHash: hashNonce(nonce),
    expiresAt: now + OAUTH_STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeGithubOAuthState(state: string, nonceCookie: string): boolean {
  if (!state || !nonceCookie) return false;
  const store = getOAuthStateStore();
  const entry = store.get(state);
  store.delete(state);
  if (!entry || entry.expiresAt <= Date.now()) {
    return false;
  }
  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(hashNonce(nonceCookie), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function getAppBaseUrl(): string {
  const raw = (process.env['APP_URL'] || '').trim().replace(/\/+$/, '');
  if (raw && raw !== 'MY_APP_URL') {
    return raw;
  }
  return 'http://localhost:3000';
}

export function getGithubRedirectUri(): string {
  return `${getAppBaseUrl()}/auth/callback`;
}

export function isGithubOAuthConfigured(): boolean {
  const clientId = (process.env['GITHUB_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['GITHUB_CLIENT_SECRET'] || '').trim();
  return clientId.length > 0 && clientSecret.length > 0;
}

export function buildGithubAuthorizeUrl(state: string): string {
  const clientId = (process.env['GITHUB_CLIENT_ID'] || '').trim();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getGithubRedirectUri(),
    scope: 'repo read:user',
    state,
  });
  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

export function isAllowedOrigin(originHeader?: string): boolean {
  if (!originHeader) return true;
  try {
    const parsedOrigin = new URL(originHeader).origin;
    const appOrigin = new URL(getAppBaseUrl()).origin;
    if (parsedOrigin === appOrigin) return true;
    // Allow localhost:3000 only when APP_URL isn't a remote host
    if (appOrigin === 'http://localhost:3000' && parsedOrigin === 'http://127.0.0.1:3000') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function renderGithubCallbackHtml(result: {
  ok: boolean;
  username?: string;
  error?: string;
}): string {
  const payload = JSON.stringify({
    type: result.ok ? 'OAUTH_AUTH_SUCCESS' : 'OAUTH_AUTH_ERROR',
    username: result.username ?? null,
    error: result.error ?? null,
  });
  const title = result.ok ? 'GitHub Connected' : 'GitHub Connection Error';
  const heading = result.ok
    ? `Connected to GitHub${result.username ? ` as @${result.username}` : ''}.`
    : result.error || 'Unable to complete GitHub authentication.';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #ffffff; color: #0f172a; }
    .card { border: 1px solid #e2e8f0; border-radius: 14px; padding: 24px 28px; text-align: center; max-width: 360px; }
    p { font-size: 13px; color: #475569; margin: 8px 0 0; }
  </style>
</head>
<body>
  <div class="card">
    <strong>${title}</strong>
    <p>${heading.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
  </div>
  <script>
    (function () {
      var msg = ${payload};
      if (window.opener && typeof window.opener.postMessage === 'function') {
        try {
          window.opener.postMessage(msg, window.location.origin);
        } catch (e) {}
      }
      setTimeout(function () { window.close(); }, 350);
    })();
  </script>
</body>
</html>`;
}

async function githubFetch(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  headers.set('Accept', 'application/vnd.github+json');
  headers.set('User-Agent', 'RoxForge-AI');
  headers.set('X-GitHub-Api-Version', '2022-11-28');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(url, { ...init, headers });
}

async function parseGithubError(resp: Response, fallback: string): Promise<string> {
  try {
    const data = (await resp.json()) as { message?: string };
    if (data?.message) return `${data.message} (GitHub ${resp.status})`;
  } catch {
    // ignore JSON parse issues
  }
  return `${fallback} (GitHub ${resp.status})`;
}

export async function exchangeGithubCodeForToken(code: string): Promise<{
  accessToken: string;
  scopes: string[];
}> {
  const clientId = (process.env['GITHUB_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['GITHUB_CLIENT_SECRET'] || '').trim();
  const resp = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'RoxForge-AI',
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: getGithubRedirectUri(),
    }),
  });
  const json = (await resp.json()) as {
    access_token?: string;
    scope?: string;
    error_description?: string;
    error?: string;
  };
  if (!resp.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || 'GitHub OAuth token exchange failed.');
  }
  const scopes = (json.scope || '')
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return { accessToken: json.access_token, scopes };
}

export async function saveGithubConnection(params: {
  token: string;
  authMethod: 'oauth' | 'token';
  scopesHint?: string[];
}): Promise<GithubConnectionStatus> {
  const cleanToken = params.token.trim();
  if (cleanToken.length < 10) {
    throw new Error('GitHub token appears invalid.');
  }

  const userResp = await githubFetch('https://api.github.com/user', cleanToken);
  if (!userResp.ok) {
    throw new Error(await parseGithubError(userResp, 'Failed to verify GitHub credentials'));
  }

  const ghUser = (await userResp.json()) as {
    login?: string;
    name?: string | null;
    avatar_url?: string | null;
  };
  if (!ghUser.login) {
    throw new Error('GitHub did not return a valid user profile.');
  }

  const headerScopes = (userResp.headers.get('x-oauth-scopes') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const scopes = headerScopes.length > 0 ? headerScopes : params.scopesHint ?? [];

  const record: StoredGithubConnection = {
    encryptedToken: encryptSecret(cleanToken),
    tokenHint: maskApiKey(cleanToken),
    authMethod: params.authMethod,
    username: ghUser.login,
    displayName: ghUser.name ?? ghUser.login,
    avatarUrl: ghUser.avatar_url ?? null,
    scopes,
    connectedAt: new Date().toISOString(),
  };

  await db
    .insert(platformSettings)
    .values({
      key: GITHUB_SETTINGS_KEY,
      valueJson: record as unknown as Record<string, unknown>,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: platformSettings.key,
      set: {
        valueJson: record as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      },
    });

  return {
    connected: true,
    oauthConfigured: isGithubOAuthConfigured(),
    authMethod: record.authMethod,
    username: record.username,
    displayName: record.displayName,
    avatarUrl: record.avatarUrl,
    scopes: record.scopes,
    tokenHint: record.tokenHint,
    connectedAt: record.connectedAt,
  };
}

export async function getGithubConnectionStatus(): Promise<GithubConnectionStatus> {
  const oauthConfigured = isGithubOAuthConfigured();
  const rows = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.key, GITHUB_SETTINGS_KEY))
    .limit(1);

  const stored = rows[0]?.valueJson as Partial<StoredGithubConnection> | undefined;
  if (!stored?.encryptedToken || !stored?.username) {
    return {
      connected: false,
      oauthConfigured,
      authMethod: null,
      username: null,
      displayName: null,
      avatarUrl: null,
      scopes: [],
      tokenHint: null,
      connectedAt: null,
    };
  }

  return {
    connected: true,
    oauthConfigured,
    authMethod: stored.authMethod === 'oauth' ? 'oauth' : 'token',
    username: stored.username,
    displayName: stored.displayName ?? stored.username,
    avatarUrl: stored.avatarUrl ?? null,
    scopes: Array.isArray(stored.scopes) ? stored.scopes : [],
    tokenHint: stored.tokenHint ?? '••••',
    connectedAt: stored.connectedAt ?? null,
  };
}

export async function getDecryptedGithubToken(): Promise<string | null> {
  const rows = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.key, GITHUB_SETTINGS_KEY))
    .limit(1);
  const stored = rows[0]?.valueJson as Partial<StoredGithubConnection> | undefined;
  if (!stored?.encryptedToken) return null;
  try {
    return decryptSecret(stored.encryptedToken);
  } catch {
    return null;
  }
}

export async function clearGithubConnection(): Promise<void> {
  await db.delete(platformSettings).where(eq(platformSettings.key, GITHUB_SETTINGS_KEY));
}

export async function listGithubRepositories(token: string): Promise<GithubRepoItem[]> {
  const resp = await githubFetch(
    'https://api.github.com/user/repos?sort=updated&per_page=40&affiliation=owner,collaborator,organization_member',
    token,
  );
  if (!resp.ok) {
    throw new Error(await parseGithubError(resp, 'Failed to fetch GitHub repositories'));
  }
  const items = (await resp.json()) as Array<{
    id: number;
    name: string;
    full_name: string;
    private: boolean;
    default_branch: string;
    html_url: string;
    description: string | null;
    updated_at: string;
  }>;
  return items.map((r) => ({
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    private: r.private,
    defaultBranch: r.default_branch || 'main',
    htmlUrl: r.html_url,
    description: r.description,
    updatedAt: r.updated_at,
  }));
}

export async function createGithubRepository(
  token: string,
  params: { name: string; description?: string; isPrivate?: boolean },
): Promise<GithubRepoItem> {
  const resp = await githubFetch('https://api.github.com/user/repos', token, {
    method: 'POST',
    body: JSON.stringify({
      name: params.name.trim(),
      description: (params.description || 'Generated with RoxForge AI').slice(0, 280),
      private: Boolean(params.isPrivate),
      auto_init: false,
    }),
  });
  if (!resp.ok) {
    throw new Error(await parseGithubError(resp, 'Failed to create GitHub repository'));
  }
  const r = (await resp.json()) as {
    id: number;
    name: string;
    full_name: string;
    private: boolean;
    default_branch: string;
    html_url: string;
    description: string | null;
    updated_at: string;
  };
  return {
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    private: r.private,
    defaultBranch: r.default_branch || 'main',
    htmlUrl: r.html_url,
    description: r.description,
    updatedAt: r.updated_at,
  };
}

export async function pushFilesToGithubRepo(
  token: string,
  params: {
    repoSlug: string;
    branch: string;
    files: Array<{ path: string; content: string }>;
    commitMessage: string;
  },
): Promise<{
  commitSha: string;
  commitUrl: string;
  branch: string;
  filesPushed: number;
}> {
  const parsed = parseGithubRepoSlug(params.repoSlug);
  if (!parsed) {
    throw new Error('Invalid GitHub repository slug. Use owner/repo format.');
  }
  const { owner, repo } = parsed;
  const cleanFiles = params.files.filter((f) => f.path && typeof f.content === 'string');
  if (cleanFiles.length === 0) {
    throw new Error('Project has no files to push.');
  }

  const repoResp = await githubFetch(`https://api.github.com/repos/${owner}/${repo}`, token);
  if (!repoResp.ok) {
    throw new Error(await parseGithubError(repoResp, `Repository ${parsed.fullName} not accessible`));
  }
  const repoInfo = (await repoResp.json()) as { default_branch?: string };
  const targetBranch = params.branch.trim() || repoInfo.default_branch || 'main';

  let baseCommitSha: string | null = null;
  let refExists = false;

  const refResp = await githubFetch(
    `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(targetBranch)}`,
    token,
  );
  if (refResp.ok) {
    const refData = (await refResp.json()) as { object?: { sha?: string } };
    baseCommitSha = refData.object?.sha ?? null;
    refExists = Boolean(baseCommitSha);
  } else if (refResp.status === 404 || refResp.status === 409) {
    // Check default branch if target branch doesn't exist yet
    const defBranch = repoInfo.default_branch || 'main';
    if (defBranch !== targetBranch) {
      const defResp = await githubFetch(
        `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(defBranch)}`,
        token,
      );
      if (defResp.ok) {
        const defData = (await defResp.json()) as { object?: { sha?: string } };
        baseCommitSha = defData.object?.sha ?? null;
      }
    }
  } else {
    throw new Error(await parseGithubError(refResp, 'Failed to read repository branch ref'));
  }

  // Empty repository: bootstrap first commit via Contents API so Git Data API has a valid HEAD
  let remainingFiles = cleanFiles;
  if (!baseCommitSha) {
    const seedFile = cleanFiles.find((f) => f.path === 'README.md') || cleanFiles[0];
    const seedResp = await githubFetch(
      `https://api.github.com/repos/${owner}/${repo}/contents/${seedFile.path.split('/').map(encodeURIComponent).join('/')}`,
      token,
      {
        method: 'PUT',
        body: JSON.stringify({
          message: `chore: initialize ${targetBranch} (${params.commitMessage})`,
          content: Buffer.from(seedFile.content, 'utf8').toString('base64'),
          branch: targetBranch,
        }),
      },
    );
    if (!seedResp.ok) {
      throw new Error(await parseGithubError(seedResp, 'Failed to initialize empty repository'));
    }
    const seedData = (await seedResp.json()) as { commit?: { sha?: string; html_url?: string } };
    baseCommitSha = seedData.commit?.sha ?? null;
    refExists = true;
    remainingFiles = cleanFiles.filter((f) => f.path !== seedFile.path);
    if (remainingFiles.length === 0 && baseCommitSha) {
      return {
        commitSha: baseCommitSha,
        commitUrl:
          seedData.commit?.html_url ||
          `https://github.com/${owner}/${repo}/commit/${baseCommitSha}`,
        branch: targetBranch,
        filesPushed: cleanFiles.length,
      };
    }
  }

  if (!baseCommitSha) {
    throw new Error('Could not resolve base commit SHA on GitHub repository.');
  }

  const baseCommitResp = await githubFetch(
    `https://api.github.com/repos/${owner}/${repo}/git/commits/${baseCommitSha}`,
    token,
  );
  if (!baseCommitResp.ok) {
    throw new Error(await parseGithubError(baseCommitResp, 'Failed to load base commit'));
  }
  const baseCommitJson = (await baseCommitResp.json()) as { tree?: { sha?: string } };
  const baseTreeSha = baseCommitJson.tree?.sha;

  // Create blobs in bounded batches
  const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
  const batchSize = 6;
  for (let i = 0; i < remainingFiles.length; i += batchSize) {
    const batch = remainingFiles.slice(i, i + batchSize);
    const created = await Promise.all(
      batch.map(async (file) => {
        const blobResp = await githubFetch(
          `https://api.github.com/repos/${owner}/${repo}/git/blobs`,
          token,
          {
            method: 'POST',
            body: JSON.stringify({
              content: Buffer.from(file.content, 'utf8').toString('base64'),
              encoding: 'base64',
            }),
          },
        );
        if (!blobResp.ok) {
          throw new Error(await parseGithubError(blobResp, `Failed to upload ${file.path}`));
        }
        const blobJson = (await blobResp.json()) as { sha: string };
        return {
          path: file.path,
          mode: '100644' as const,
          type: 'blob' as const,
          sha: blobJson.sha,
        };
      }),
    );
    treeEntries.push(...created);
  }

  const treeResp = await githubFetch(
    `https://api.github.com/repos/${owner}/${repo}/git/trees`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        ...(baseTreeSha ? { base_tree: baseTreeSha } : {}),
        tree: treeEntries,
      }),
    },
  );
  if (!treeResp.ok) {
    throw new Error(await parseGithubError(treeResp, 'Failed to create GitHub commit tree'));
  }
  const treeJson = (await treeResp.json()) as { sha: string };

  const commitResp = await githubFetch(
    `https://api.github.com/repos/${owner}/${repo}/git/commits`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        message: params.commitMessage.trim() || 'Update from RoxForge AI',
        tree: treeJson.sha,
        parents: [baseCommitSha],
      }),
    },
  );
  if (!commitResp.ok) {
    throw new Error(await parseGithubError(commitResp, 'Failed to create GitHub commit'));
  }
  const commitJson = (await commitResp.json()) as { sha: string; html_url?: string };

  if (refExists) {
    const updateRefResp = await githubFetch(
      `https://api.github.com/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(targetBranch)}`,
      token,
      {
        method: 'PATCH',
        body: JSON.stringify({ sha: commitJson.sha, force: false }),
      },
    );
    if (!updateRefResp.ok) {
      throw new Error(await parseGithubError(updateRefResp, 'Failed to update branch pointer'));
    }
  } else {
    const createRefResp = await githubFetch(
      `https://api.github.com/repos/${owner}/${repo}/git/refs`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          ref: `refs/heads/${targetBranch}`,
          sha: commitJson.sha,
        }),
      },
    );
    if (!createRefResp.ok) {
      throw new Error(await parseGithubError(createRefResp, 'Failed to create branch ref'));
    }
  }

  return {
    commitSha: commitJson.sha,
    commitUrl:
      commitJson.html_url || `https://github.com/${owner}/${repo}/commit/${commitJson.sha}`,
    branch: targetBranch,
    filesPushed: cleanFiles.length,
  };
}

export async function pullFilesFromGithubRepo(
  token: string,
  params: { repoSlug: string; branch?: string },
): Promise<{
  repoFullName: string;
  repoDescription: string | null;
  branch: string;
  commitSha: string;
  files: ProjectFile[];
  dbSchemaSql: string;
}> {
  const parsed = parseGithubRepoSlug(params.repoSlug);
  if (!parsed) {
    throw new Error('Invalid GitHub repository slug. Use owner/repo format.');
  }
  const { owner, repo } = parsed;

  const repoResp = await githubFetch(`https://api.github.com/repos/${owner}/${repo}`, token);
  if (!repoResp.ok) {
    throw new Error(await parseGithubError(repoResp, `Repository ${parsed.fullName} not found`));
  }
  const repoInfo = (await repoResp.json()) as {
    full_name: string;
    description: string | null;
    default_branch: string;
  };
  const targetBranch = params.branch?.trim() || repoInfo.default_branch || 'main';

  const refResp = await githubFetch(
    `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(targetBranch)}`,
    token,
  );
  if (!refResp.ok) {
    throw new Error(
      await parseGithubError(refResp, `Branch "${targetBranch}" not found on ${repoInfo.full_name}`),
    );
  }
  const refJson = (await refResp.json()) as { object?: { sha?: string } };
  const commitSha = refJson.object?.sha;
  if (!commitSha) {
    throw new Error('Branch reference contains no commit.');
  }

  const treeResp = await githubFetch(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${commitSha}?recursive=1`,
    token,
  );
  if (!treeResp.ok) {
    throw new Error(await parseGithubError(treeResp, 'Failed to read repository tree'));
  }
  const treeJson = (await treeResp.json()) as {
    tree?: Array<{ path: string; type: string; sha: string; size?: number }>;
  };

  const candidates = (treeJson.tree ?? [])
    .filter(
      (entry) =>
        entry.type === 'blob' &&
        (entry.size ?? 0) <= 180_000 &&
        isPullableGithubPath(entry.path),
    )
    .slice(0, 60);

  const pulledFiles: ProjectFile[] = [];
  const batchSize = 6;
  for (let i = 0; i < candidates.length; i += batchSize) {
    const batch = candidates.slice(i, i + batchSize);
    const fetched = await Promise.all(
      batch.map(async (item) => {
        const blobResp = await githubFetch(
          `https://api.github.com/repos/${owner}/${repo}/git/blobs/${item.sha}`,
          token,
        );
        if (!blobResp.ok) return null;
        const blob = (await blobResp.json()) as { content?: string; encoding?: string };
        if (typeof blob.content !== 'string') return null;
        const text =
          blob.encoding === 'base64'
            ? Buffer.from(blob.content.replace(/\n/g, ''), 'base64').toString('utf8')
            : blob.content;
        const ext = item.path.split('.').pop()?.toLowerCase() || 'text';
        const langMap: Record<string, string> = {
          ts: 'typescript',
          tsx: 'tsx',
          js: 'javascript',
          jsx: 'jsx',
          html: 'html',
          css: 'css',
          sql: 'sql',
          json: 'json',
          md: 'markdown',
        };
        return {
          path: item.path,
          language: langMap[ext] || ext,
          content: text,
        };
      }),
    );
    for (const f of fetched) {
      if (f) pulledFiles.push(f);
    }
  }

  const schemaFile = pulledFiles.find(
    (f) => f.path === 'db/schema.sql' || f.path.endsWith('schema.sql'),
  );

  return {
    repoFullName: repoInfo.full_name,
    repoDescription: repoInfo.description,
    branch: targetBranch,
    commitSha,
    files: pulledFiles,
    dbSchemaSql: schemaFile?.content ?? '',
  };
}
