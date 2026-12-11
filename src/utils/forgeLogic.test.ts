import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateProviderUsage,
  buildPreviewHtml,
  detectPreviewErrors,
  extractSqlTableNames,
  filterMarketplaceTemplates,
  formatCompactNumber,
  formatCurrencyCents,
  isPullableGithubPath,
  isSafePublicHttpsUrl,
  maskApiKey,
  mergeProjectFiles,
  normalizeTemplateCategory,
  parseGithubRepoSlug,
  sanitizeUploadedFilePath,
  slugifyProjectName,
  validateProviderConfig,
} from './forgeLogic.ts';
import { buildProjectArchiveEntries } from './zipExport.ts';
import { decryptSecret, encryptSecret } from '../lib/crypto.ts';
import {
  hashPasscode,
  issueSuperAdminBearerToken,
  verifyPasscodeHash,
  verifySuperAdminBearerToken,
} from '../lib/superAdminAuth.ts';
import { formatAiErrorMessage } from '../lib/aiEngine.ts';
import {
  consumeGithubOAuthState,
  createGithubOAuthState,
  parseCookies,
} from '../lib/githubService.ts';

test('slugifyProjectName formats names cleanly', () => {
  assert.equal(slugifyProjectName('My Trading App!'), 'my-trading-app');
  assert.equal(slugifyProjectName('   '), 'roxforge-project');
});

test('maskApiKey conceals secret middle characters', () => {
  assert.equal(maskApiKey('sk-proj-1234567890abcdef'), 'sk-••••cdef');
  assert.equal(maskApiKey('short'), '••••••••');
  assert.equal(maskApiKey(''), 'Not configured');
});

test('isSafePublicHttpsUrl blocks SSRF internal hosts and plain HTTP', () => {
  assert.equal(isSafePublicHttpsUrl('https://api.openai.com/v1'), true);
  assert.equal(isSafePublicHttpsUrl('http://api.openai.com/v1'), false);
  assert.equal(isSafePublicHttpsUrl('https://127.0.0.1:8080/v1'), false);
  assert.equal(isSafePublicHttpsUrl('https://169.254.169.254/latest'), false);
  assert.equal(isSafePublicHttpsUrl('https://localhost/api'), false);
  assert.equal(isSafePublicHttpsUrl('https://192.168.1.10/v1'), false);
});

test('validateProviderConfig enforces key and endpoint safety', () => {
  assert.equal(
    validateProviderConfig({
      providerType: 'gemini',
      label: 'Platform Gemini',
      modelName: 'gemini-4-hydrogen',
    }).valid,
    true,
  );
  assert.equal(
    validateProviderConfig({
      providerType: 'openai',
      label: 'OpenAI Prod',
      modelName: 'gpt-4o',
      apiKey: '123',
    }).valid,
    false,
  );
  assert.equal(
    validateProviderConfig({
      providerType: 'custom',
      label: 'Local Bypass',
      modelName: 'llama-3.3',
      apiKey: 'sk-valid-key-12345',
      baseUrl: 'http://localhost:11434/v1',
    }).valid,
    false,
  );
});

test('mergeProjectFiles preserves untouched files during incremental AI edits', () => {
  const existing = [
    { path: 'index.html', language: 'html', content: '<html><body>V1</body></html>' },
    { path: 'src/admin.js', language: 'javascript', content: 'console.log("admin");' },
  ];
  const incoming = [
    { path: 'index.html', language: 'html', content: '<html><body>V2</body></html>' },
  ];
  const merged = mergeProjectFiles(existing, incoming);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((f) => f.path === 'index.html')?.content, '<html><body>V2</body></html>');
  assert.equal(merged.find((f) => f.path === 'src/admin.js')?.content, 'console.log("admin");');
});

test('detectPreviewErrors flags missing index.html and unbalanced braces', () => {
  const issues = detectPreviewErrors([
    { path: 'src/app.js', language: 'javascript', content: 'function broken() { return 1;' },
  ]);
  assert.equal(issues.length, 2);
  assert.equal(issues[0].file, 'index.html');
  assert.equal(issues[1].file, 'src/app.js');
});

test('buildPreviewHtml injects css and js cleanly into index.html', () => {
  const html = buildPreviewHtml(
    [
      { path: 'index.html', language: 'html', content: '<html><head></head><body><main>Hi</main></body></html>' },
      { path: 'src/styles.css', language: 'css', content: 'main { color: cyan; }' },
      { path: 'src/app.js', language: 'javascript', content: 'window.__ready = true;' },
    ],
    'Test App',
  );
  assert.ok(html.includes('main { color: cyan; }'));
  assert.ok(html.includes('window.__ready = true;'));
});

test('formatting helpers return expected strings', () => {
  assert.equal(formatCompactNumber(12500), '12.5K');
  assert.equal(formatCompactNumber(2400000), '2.4M');
  assert.equal(formatCurrencyCents(4900), '$49');
});

test('aggregateProviderUsage computes per-provider tokens, latency, and success rate', () => {
  const summary = aggregateProviderUsage([
    { providerType: 'openai', totalTokens: 1200, latencyMs: 400, status: 'success' },
    { providerType: 'openai', totalTokens: 800, latencyMs: 600, status: 'success' },
    { providerType: 'gemini', totalTokens: 500, latencyMs: 250, status: 'fallback' },
  ]);
  assert.equal(summary.openai.requests, 2);
  assert.equal(summary.openai.totalTokens, 2000);
  assert.equal(summary.openai.avgLatencyMs, 500);
  assert.equal(summary.openai.successRate, 100);
  assert.equal(summary.gemini.requests, 1);
  assert.equal(summary.gemini.totalTokens, 500);
});

test('sanitizeUploadedFilePath strips unsafe segments and accepts valid paths', () => {
  assert.equal(sanitizeUploadedFilePath('/src/app.tsx'), 'src/app.tsx');
  assert.equal(sanitizeUploadedFilePath('../secret.txt'), null);
  assert.equal(sanitizeUploadedFilePath('node_modules/pkg/index.js'), null);
  assert.equal(sanitizeUploadedFilePath('styles\\main.css'), 'styles/main.css');
});

test('extractSqlTableNames parses CREATE TABLE identifiers cleanly', () => {
  const tables = extractSqlTableNames(
    'CREATE TABLE organizations (id SERIAL); CREATE TABLE IF NOT EXISTS workspace_events (id SERIAL);',
  );
  assert.deepEqual(tables, ['organizations', 'workspace_events']);
});

test('mergeProjectFiles normalizes leading slashes to prevent duplicate file entries', () => {
  const existing = [
    { path: 'index.html', language: 'html', content: '<html>v1</html>' },
    { path: 'server/routes.ts', language: 'typescript', content: 'export const v = 1;' },
  ];
  const incoming = [
    { path: '/index.html', language: 'html', content: '<html>v2</html>' },
  ];
  const merged = mergeProjectFiles(existing, incoming);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((f) => f.path === 'index.html')?.content, '<html>v2</html>');
  assert.equal(merged.find((f) => f.path === 'server/routes.ts')?.content, 'export const v = 1;');
});

test('encryptSecret and decryptSecret roundtrip API credentials securely', () => {
  const secret = 'sk-test-roxforge-credential-987654321';
  const encrypted = encryptSecret(secret);
  assert.notEqual(encrypted, secret);
  assert.ok(encrypted.split('.').length === 3);
  assert.equal(decryptSecret(encrypted), secret);
});

test('Super Admin passcode hashing and HMAC Bearer token validation work reliably', () => {
  const hash = hashPasscode('RoxForge#Vault2026');
  assert.equal(verifyPasscodeHash('RoxForge#Vault2026', hash), true);
  assert.equal(verifyPasscodeHash('wrong-passcode', hash), false);

  const token = issueSuperAdminBearerToken('owner@roxforge.ai');
  assert.equal(verifySuperAdminBearerToken(token), true);
  assert.equal(verifySuperAdminBearerToken(`${token}tampered`), false);
});

test('formatAiErrorMessage extracts structured upstream error messages cleanly', () => {
  const msg = formatAiErrorMessage(
    new Error(JSON.stringify({ error: { code: 503, message: 'Model overloaded' } })),
  );
  assert.equal(msg, 'HTTP 503: Model overloaded');
});

test('filterMarketplaceTemplates filters accurately by category and search query', () => {
  const items = [
    { title: 'NexusPay SaaS', category: 'saas', description: 'Billing suite', stack: 'React + Express' },
    { title: 'Veloce Store', category: 'ecommerce', description: 'Cart + Checkout', stack: 'React + SQL' },
    { title: 'Aura Studio', category: 'landing', description: 'Hero showcase', stack: 'HTML + CSS' },
    { title: 'ApexQuant Admin', category: 'admin', description: 'RBAC console', stack: 'React + Postgres' },
    { title: 'Legacy Portfolio', category: 'portfolio', description: 'Agency site', stack: 'HTML' },
  ];

  assert.equal(normalizeTemplateCategory('portfolio'), 'landing');
  assert.equal(filterMarketplaceTemplates(items, 'all', '').length, 5);
  assert.equal(filterMarketplaceTemplates(items, 'saas', '').length, 1);
  assert.equal(filterMarketplaceTemplates(items, 'ecommerce', '').length, 1);
  assert.equal(filterMarketplaceTemplates(items, 'landing', '').length, 2);
  assert.equal(filterMarketplaceTemplates(items, 'admin', '').length, 1);
  assert.equal(filterMarketplaceTemplates(items, 'ecommerce', 'checkout').length, 1);
  assert.equal(filterMarketplaceTemplates(items, 'saas', 'checkout').length, 0);
});

test('parseGithubRepoSlug and isPullableGithubPath validate GitHub inputs safely', () => {
  assert.deepEqual(parseGithubRepoSlug('acme/rox-app'), {
    owner: 'acme',
    repo: 'rox-app',
    fullName: 'acme/rox-app',
  });
  assert.deepEqual(parseGithubRepoSlug('https://github.com/acme/rox-app.git'), {
    owner: 'acme',
    repo: 'rox-app',
    fullName: 'acme/rox-app',
  });
  assert.equal(parseGithubRepoSlug('https://evil.com/acme/rox-app'), null);
  assert.equal(parseGithubRepoSlug('invalid-slug'), null);

  assert.equal(isPullableGithubPath('src/App.tsx'), true);
  assert.equal(isPullableGithubPath('node_modules/react/index.js'), false);
  assert.equal(isPullableGithubPath('assets/logo.png'), false);
  assert.equal(isPullableGithubPath('../etc/passwd'), false);
});

test('buildProjectArchiveEntries produces runnable bundle without leaking secret values', () => {
  const entries = buildProjectArchiveEntries({
    name: 'PulseMetrics SaaS',
    slug: 'pulsemetrics-saas',
    description: 'Analytics app',
    appType: 'saas',
    activeVersion: 2,
    hasAutoAdmin: true,
    adminConfigJson: {
      enabled: true,
      adminRoute: '/admin',
      roles: ['Admin'],
      modules: ['Users'],
      securityPolicy: {
        require2fa: true,
        sessionTimeoutMinutes: 60,
        auditTrailEnabled: true,
        ipAllowlistOnly: false,
      },
      analyticsSummary: {
        dailyActiveUsers: 10,
        conversionRate: '4%',
        monthlyRevenueCents: 1000,
      },
    },
    dbSchemaSql: 'CREATE TABLE metrics (id SERIAL PRIMARY KEY);',
    filesJson: [
      { path: 'index.html', language: 'html', content: '<html></html>' },
      { path: 'src/App.tsx', language: 'tsx', content: 'export default function App() { return null; }' },
      { path: 'server/routes.ts', language: 'typescript', content: 'export default {};' },
    ],
    githubRepo: 'acme/pulsemetrics',
    githubBranch: 'main',
    githubLastCommitSha: 'abcdef1234567',
    envVarsJson: [
      { key: 'STRIPE_SECRET_KEY', maskedValue: 'sk_••••9999', scope: 'production' },
    ],
  });

  const paths = entries.map((e) => e.path);
  assert.ok(paths.includes('package.json'));
  assert.ok(paths.includes('.env.example'));
  assert.ok(paths.includes('.gitignore'));
  assert.ok(paths.includes('db/schema.sql'));
  assert.ok(paths.includes('db/migrations/001_init.sql'));
  assert.ok(paths.includes('admin/config.json'));
  assert.ok(paths.includes('README.md'));

  const envExample = entries.find((e) => e.path === '.env.example')?.content ?? '';
  assert.ok(envExample.includes('STRIPE_SECRET_KEY=""'));
  assert.ok(!envExample.includes('sk_••••9999'));

  const pkg = JSON.parse(entries.find((e) => e.path === 'package.json')?.content ?? '{}');
  assert.ok(pkg.dependencies?.react);
  assert.ok(pkg.dependencies?.express);
});

test('GitHub OAuth state & cookie nonce verification enforces single-use CSRF binding', () => {
  const cookies = parseCookies('foo=bar; oauth_state_nonce=abc%2B123; theme=light');
  assert.equal(cookies['oauth_state_nonce'], 'abc+123');

  const { state, nonce } = createGithubOAuthState();
  assert.equal(consumeGithubOAuthState(state, 'wrong-nonce'), false);
  // Previous attempt already consumed single-use state
  assert.equal(consumeGithubOAuthState(state, nonce), false);

  const valid = createGithubOAuthState();
  assert.equal(consumeGithubOAuthState(valid.state, valid.nonce), true);
  // Replay must fail
  assert.equal(consumeGithubOAuthState(valid.state, valid.nonce), false);
});

test('detectPreviewErrors catches Python missing colon syntax warnings', () => {
  const issues = detectPreviewErrors([
    { path: 'index.html', language: 'html', content: '<html></html>' },
    { path: 'main.py', language: 'python', content: 'def compute_total()\n    return 42' },
  ]);
  assert.ok(issues.some((i) => i.file === 'main.py' && i.message.includes("ending colon")));
});


