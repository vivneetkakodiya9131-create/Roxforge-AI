import { count } from 'drizzle-orm';
import { db } from './index.ts';
import {
  platformSettings,
  type ProjectFile,
  subscriptionPlans,
  templates,
} from './schema.ts';

interface RichStarterSpec {
  title: string;
  headline: string;
  kicker: string;
  description: string;
  accentHex: string;
  navLinks: [string, string, string];
  primaryCta: string;
  cards: Array<{ label: string; value: string; note: string }>;
  interactiveActionLabel: string;
  interactiveResultPrefix: string;
  tableName: string;
  sqlColumns: string;
  apiEndpoint: string;
  includeAdmin?: boolean;
}

function makeRichTemplateFiles(spec: RichStarterSpec): ProjectFile[] {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${spec.title}</title>
</head>
<body>
  <div class="app-shell">
    <header class="topbar">
      <div class="brand">${spec.title}</div>
      <nav class="nav">
        <a href="#overview">${spec.navLinks[0]}</a>
        <a href="#catalog">${spec.navLinks[1]}</a>
        <a href="#architecture">${spec.navLinks[2]}</a>
        ${spec.includeAdmin !== false ? '<button id="open-admin-btn" class="admin-trigger" type="button">Admin Console</button>' : ''}
      </nav>
    </header>

    <main class="hero">
      <p class="kicker">${spec.kicker}</p>
      <h1>${spec.headline}</h1>
      <p class="lead">${spec.description}</p>
      <div class="actions">
        <button id="primary-cta" class="btn-primary" type="button">${spec.primaryCta}</button>
        <button id="secondary-cta" class="btn-secondary" type="button">${spec.interactiveActionLabel}</button>
      </div>
      <div id="live-status" class="status-note">Interactive preview ready · ${spec.cards.length} live modules active.</div>
    </main>

    <section id="catalog" class="grid">
      ${spec.cards
        .map(
          (c, i) => `<article class="card" data-idx="${i}">
        <span class="card-label">${c.label}</span>
        <strong class="card-value">${c.value}</strong>
        <p class="card-note">${c.note}</p>
      </article>`,
        )
        .join('\n      ')}
    </section>
  </div>
</body>
</html>`;

  const css = `:root { --accent: ${spec.accentHex}; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #ffffff; color: #0f172a; }
.app-shell { max-width: 1080px; margin: 0 auto; padding: 24px; }
.topbar { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding-bottom: 18px; border-bottom: 1px solid #e2e8f0; flex-wrap: wrap; }
.brand { font-weight: 700; font-size: 17px; letter-spacing: -0.02em; color: #0f172a; }
.nav { display: flex; align-items: center; gap: 18px; font-size: 13px; color: #475569; }
.nav a { color: inherit; text-decoration: none; font-weight: 500; }
.admin-trigger { background: #f5f3ff; color: #5b21b6; border: 1px solid #ddd6fe; padding: 6px 12px; border-radius: 8px; cursor: pointer; font-size: 12px; font-weight: 600; }
.hero { padding: 40px 0 28px; }
.kicker { color: var(--accent); font-size: 12px; font-weight: 600; margin: 0 0 8px; }
.hero h1 { font-size: clamp(26px, 3.8vw, 38px); line-height: 1.15; margin: 0 0 12px; max-width: 700px; color: #0f172a; letter-spacing: -0.025em; }
.lead { color: #475569; max-width: 600px; line-height: 1.6; margin: 0 0 22px; font-size: 14px; }
.actions { display: flex; flex-wrap: wrap; gap: 10px; }
.btn-primary { background: var(--accent); color: #ffffff; border: none; padding: 10px 18px; border-radius: 9px; font-weight: 600; font-size: 13px; cursor: pointer; }
.btn-secondary { background: #ffffff; color: #334155; border: 1px solid #cbd5e1; padding: 10px 18px; border-radius: 9px; font-weight: 600; font-size: 13px; cursor: pointer; }
.status-note { margin-top: 16px; display: inline-block; padding: 8px 12px; border-radius: 8px; background: #f8fafc; border: 1px solid #e2e8f0; font-size: 12px; color: #2563eb; font-weight: 500; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin-top: 12px; }
.card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; display: flex; flex-direction: column; gap: 6px; }
.card-label { font-size: 12px; color: #64748b; font-weight: 500; }
.card-value { font-size: 22px; color: #0f172a; font-variant-numeric: tabular-nums; }
.card-note { margin: 2px 0 0; font-size: 12px; color: #475569; line-height: 1.5; }`;

  const js = `document.addEventListener('DOMContentLoaded', () => {
  let count = 0;
  const statusEl = document.getElementById('live-status');
  const primary = document.getElementById('primary-cta');
  const secondary = document.getElementById('secondary-cta');
  const adminBtn = document.getElementById('open-admin-btn');

  primary?.addEventListener('click', () => {
    count += 1;
    if (statusEl) {
      statusEl.textContent = '${spec.interactiveResultPrefix} (action #' + count + ' verified at ' + new Date().toLocaleTimeString() + ')';
      statusEl.style.color = '#047857';
    }
  });

  secondary?.addEventListener('click', () => {
    if (statusEl) {
      statusEl.textContent = 'API ready: GET ${spec.apiEndpoint} · PostgreSQL table "${spec.tableName}" synced.';
      statusEl.style.color = '#5b21b6';
    }
  });

  adminBtn?.addEventListener('click', () => {
    if (statusEl) {
      statusEl.textContent = 'Isolated Admin Console active — switch to the Auto Admin tab to manage users, RBAC & records.';
      statusEl.style.color = '#1d4ed8';
    }
  });
});`;

  const reactApp = `import React, { useState } from 'react';

export default function App() {
  const [actionsCount, setActionsCount] = useState(0);
  return (
    <main className="min-h-screen bg-white text-slate-900 p-8 max-w-5xl mx-auto">
      <header className="flex items-center justify-between pb-4 border-b border-slate-200">
        <span className="font-bold text-lg">${spec.title}</span>
        <button
          type="button"
          onClick={() => setActionsCount((c) => c + 1)}
          className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white"
        >
          ${spec.primaryCta} ({actionsCount})
        </button>
      </header>
      <section className="py-10">
        <p className="text-xs font-semibold text-violet-600">${spec.kicker}</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">${spec.headline}</h1>
        <p className="mt-3 text-sm text-slate-600 max-w-2xl">${spec.description}</p>
      </section>
    </main>
  );
}`;

  const backend = `import express from 'express';
const router = express.Router();

router.get('${spec.apiEndpoint}', (_req, res) => {
  res.json({ ok: true, service: '${spec.title}', table: '${spec.tableName}' });
});

export default router;`;

  const schemaSql = `CREATE TABLE ${spec.tableName} (\n${spec.sqlColumns}\n);`;

  return [
    { path: 'index.html', language: 'html', content: html },
    { path: 'src/styles.css', language: 'css', content: css },
    { path: 'src/app.js', language: 'javascript', content: js },
    { path: 'src/App.tsx', language: 'typescript', content: reactApp },
    { path: 'server/routes.ts', language: 'typescript', content: backend },
    { path: 'db/migrations/001_init.sql', language: 'sql', content: schemaSql },
  ];
}

const MARKETPLACE_TEMPLATES = [
  {
    slug: 'nexuspay-saas',
    title: 'NexusPay — Usage Billing SaaS',
    category: 'saas',
    description:
      'Multi-tenant subscription billing platform with metered usage tracking, PostgreSQL ledger, and isolated Auto Admin console.',
    stack: 'React · Express · PostgreSQL',
    includesAdmin: true,
    popularity: 990,
    spec: {
      title: 'NexusPay',
      kicker: 'SaaS Subscription Infrastructure',
      headline: 'Automated usage billing and multi-tenant customer portals.',
      description:
        'Track metered API usage, manage Stripe-ready plans, and inspect organization MRR in a clean white SaaS workspace.',
      accentHex: '#7c3aed',
      navLinks: ['Overview', 'Plans', 'Billing API'] as [string, string, string],
      primaryCta: 'Simulate Usage Event',
      interactiveActionLabel: 'Inspect Billing API',
      interactiveResultPrefix: 'Metered billing event recorded cleanly',
      tableName: 'customers',
      sqlColumns:
        "  id SERIAL PRIMARY KEY,\n  email TEXT NOT NULL UNIQUE,\n  plan_tier TEXT NOT NULL DEFAULT 'pro',\n  mrr_cents INTEGER NOT NULL DEFAULT 4900,\n  created_at TIMESTAMP DEFAULT NOW()",
      apiEndpoint: '/api/billing/summary',
    },
  },
  {
    slug: 'flowdesk-crm',
    title: 'FlowDesk — B2B Customer CRM',
    category: 'saas',
    description:
      'B2B revenue CRM with deal pipeline tracking, customer health scores, REST endpoints, and team RBAC administration.',
    stack: 'React · Express · PostgreSQL',
    includesAdmin: true,
    popularity: 930,
    spec: {
      title: 'FlowDesk CRM',
      kicker: 'Revenue & Pipeline Operations',
      headline: 'Close enterprise deals faster with live pipeline visibility.',
      description:
        'Manage accounts, track deal velocity, and assign team permissions from a fast, zero-clutter workspace.',
      accentHex: '#2563eb',
      navLinks: ['Pipeline', 'Accounts', 'Reports'] as [string, string, string],
      primaryCta: 'Log Qualified Deal',
      interactiveActionLabel: 'Check Pipeline API',
      interactiveResultPrefix: 'New enterprise deal logged to pipeline',
      tableName: 'crm_deals',
      sqlColumns:
        "  id SERIAL PRIMARY KEY,\n  company_name TEXT NOT NULL,\n  stage TEXT NOT NULL DEFAULT 'discovery',\n  value_cents INTEGER NOT NULL DEFAULT 0,\n  owner_email TEXT NOT NULL,\n  created_at TIMESTAMP DEFAULT NOW()",
      apiEndpoint: '/api/deals',
    },
  },
  {
    slug: 'veloce-ecommerce',
    title: 'Veloce Hardware — Storefront & Cart',
    category: 'ecommerce',
    description:
      'Modern commerce storefront with SKU inventory catalog, interactive cart pipeline, order records, and merchant Admin Panel.',
    stack: 'React · Express · PostgreSQL',
    includesAdmin: true,
    popularity: 910,
    spec: {
      title: 'Veloce Store',
      kicker: 'Precision Audio & Desk Hardware',
      headline: 'Minimalist hardware commerce with real-time stock sync.',
      description:
        'Showcase tactile hardware products, manage variant stock levels, and process orders through clean checkout APIs.',
      accentHex: '#0284c7',
      navLinks: ['Catalog', 'Collections', 'Orders'] as [string, string, string],
      primaryCta: 'Add Flagship Item to Bag',
      interactiveActionLabel: 'Sync Inventory API',
      interactiveResultPrefix: 'Cart updated & inventory reserved',
      tableName: 'products',
      sqlColumns:
        '  id SERIAL PRIMARY KEY,\n  sku TEXT NOT NULL UNIQUE,\n  title TEXT NOT NULL,\n  price_cents INTEGER NOT NULL,\n  stock_qty INTEGER NOT NULL DEFAULT 0',
      apiEndpoint: '/api/products',
    },
  },
  {
    slug: 'lumenwear-boutique',
    title: 'Lumen Studio — Apparel & Drops',
    category: 'ecommerce',
    description:
      'Direct-to-consumer fashion storefront with curated product drops, discount rules, order tracking, and store admin.',
    stack: 'React · Express · PostgreSQL',
    includesAdmin: true,
    popularity: 850,
    spec: {
      title: 'Lumen Studio',
      kicker: 'Seasonal Capsule Releases',
      headline: 'Curated apparel drops backed by instant order fulfillment.',
      description:
        'Launch limited-run collections with clean product cards, promo rules, and automated order status workflows.',
      accentHex: '#7c3aed',
      navLinks: ['New Drop', 'Lookbook', 'Orders'] as [string, string, string],
      primaryCta: 'Reserve Capsule Piece',
      interactiveActionLabel: 'Inspect Orders API',
      interactiveResultPrefix: 'Capsule reservation queued cleanly',
      tableName: 'orders',
      sqlColumns:
        "  id SERIAL PRIMARY KEY,\n  order_number TEXT NOT NULL UNIQUE,\n  customer_email TEXT NOT NULL,\n  total_cents INTEGER NOT NULL,\n  fulfillment_status TEXT NOT NULL DEFAULT 'pending'",
      apiEndpoint: '/api/orders',
    },
  },
  {
    slug: 'aurastudio-website',
    title: 'AuraStudio — Product Launch Landing',
    category: 'landing',
    description:
      'High-converting agency & product launch landing page with interactive case studies, lead intake form, and CMS admin.',
    stack: 'HTML5 · CSS3 · Express',
    includesAdmin: true,
    popularity: 880,
    spec: {
      title: 'AuraStudio',
      kicker: 'Venture Product Architecture',
      headline: 'Turn ambitious product ideas into crisp, high-converting launches.',
      description:
        'Present flagship case studies, capture qualified client inquiries in PostgreSQL, and manage page copy cleanly.',
      accentHex: '#6d28d9',
      navLinks: ['Work', 'Capabilities', 'Contact'] as [string, string, string],
      primaryCta: 'Submit Launch Inquiry',
      interactiveActionLabel: 'Test Leads Endpoint',
      interactiveResultPrefix: 'Client launch inquiry captured',
      tableName: 'inquiries',
      sqlColumns:
        '  id SERIAL PRIMARY KEY,\n  company TEXT NOT NULL,\n  contact_email TEXT NOT NULL,\n  budget_band TEXT NOT NULL,\n  created_at TIMESTAMP DEFAULT NOW()',
      apiEndpoint: '/api/inquiries',
    },
  },
  {
    slug: 'kinetic-cloud-landing',
    title: 'Kinetic Cloud — SaaS Launch & Waitlist',
    category: 'landing',
    description:
      'Clean product launch landing page with interactive feature spotlight, pricing comparison, and waitlist database persistence.',
    stack: 'React · Express · PostgreSQL',
    includesAdmin: false,
    popularity: 820,
    spec: {
      title: 'Kinetic Cloud',
      kicker: 'Edge Compute Platform',
      headline: 'Deploy zero-latency APIs globally in under thirty seconds.',
      description:
        'Built for developer product launches with crisp typographic hierarchy, pricing clarity, and PostgreSQL waitlist capture.',
      accentHex: '#2563eb',
      navLinks: ['Platform', 'Benchmarks', 'Pricing'] as [string, string, string],
      primaryCta: 'Join Early Access Waitlist',
      interactiveActionLabel: 'Inspect Waitlist API',
      interactiveResultPrefix: 'Early access waitlist seat confirmed',
      tableName: 'waitlist_signups',
      sqlColumns:
        "  id SERIAL PRIMARY KEY,\n  email TEXT NOT NULL UNIQUE,\n  team_size TEXT DEFAULT '1-10',\n  created_at TIMESTAMP DEFAULT NOW()",
      apiEndpoint: '/api/waitlist',
      includeAdmin: false,
    },
  },
  {
    slug: 'apexquant-dashboard',
    title: 'ApexQuant — Financial Ops Admin',
    category: 'admin',
    description:
      'Executive operations & financial telemetry admin dashboard with tabular reporting, alert thresholds, and RBAC controls.',
    stack: 'React · Drizzle · PostgreSQL',
    includesAdmin: true,
    popularity: 940,
    spec: {
      title: 'ApexQuant Ops',
      kicker: 'Financial & Risk Administration',
      headline: 'Real-time portfolio telemetry and compliance governance.',
      description:
        'Monitor net liquidity, inspect tabular transaction ledgers, and manage operator permissions inside an isolated admin suite.',
      accentHex: '#2563eb',
      navLinks: ['Telemetry', 'Ledgers', 'Compliance'] as [string, string, string],
      primaryCta: 'Run Ledger Reconciliation',
      interactiveActionLabel: 'Verify Risk API',
      interactiveResultPrefix: 'Portfolio reconciliation passed cleanly',
      tableName: 'portfolios',
      sqlColumns:
        '  id SERIAL PRIMARY KEY,\n  account_name TEXT NOT NULL,\n  balance_cents BIGINT NOT NULL DEFAULT 0,\n  updated_at TIMESTAMP DEFAULT NOW()',
      apiEndpoint: '/api/portfolios',
    },
  },
  {
    slug: 'sentinel-ops-admin',
    title: 'SentinelOps — User & RBAC Console',
    category: 'admin',
    description:
      'Dedicated internal administration portal for team role management, audit trail inspection, and PostgreSQL table controls.',
    stack: 'React · Express · PostgreSQL',
    includesAdmin: true,
    popularity: 895,
    spec: {
      title: 'SentinelOps Admin',
      kicker: 'Identity & Governance Console',
      headline: 'Centralized team permissions, audit logs, and policy enforcement.',
      description:
        'Provision team roles, review security audit events, and maintain strict tenant boundaries across internal operations.',
      accentHex: '#7c3aed',
      navLinks: ['Users', 'Roles', 'Audit Trail'] as [string, string, string],
      primaryCta: 'Verify RBAC Policy',
      interactiveActionLabel: 'Inspect Audit API',
      interactiveResultPrefix: 'RBAC policy check passed across active roles',
      tableName: 'access_policies',
      sqlColumns:
        "  id SERIAL PRIMARY KEY,\n  role_name TEXT NOT NULL UNIQUE,\n  permissions_json TEXT NOT NULL,\n  updated_at TIMESTAMP DEFAULT NOW()",
      apiEndpoint: '/api/admin/policies',
    },
  },
];

function buildCardsForTemplate(slug: string): Array<{ label: string; value: string; note: string }> {
  switch (slug) {
    case 'nexuspay-saas':
      return [
        { label: 'Monthly Recurring Revenue', value: '$42,800', note: 'Active metered & tiered billing accounts.' },
        { label: 'Webhook Delivery', value: '99.98%', note: 'Signed invoice & payment lifecycle events.' },
        { label: 'Tenant Workspaces', value: '184', note: 'Row-isolated customer billing portals.' },
      ];
    case 'flowdesk-crm':
      return [
        { label: 'Qualified Pipeline', value: '$318,500', note: 'Active enterprise opportunities in review.' },
        { label: 'Win Rate', value: '34.2%', note: 'Tracked across Q4 sales cohorts.' },
        { label: 'Median Response', value: '14m', note: 'Automated lead routing & SLA alerts.' },
      ];
    case 'veloce-ecommerce':
      return [
        { label: 'Studio Monitor DAC', value: '$349', note: 'In stock · 48 units ready for dispatch.' },
        { label: 'Machined Keycap Kit', value: '$129', note: 'Anodized aluminum precision series.' },
        { label: 'Fulfillment SLA', value: '24 hrs', note: 'Automated warehouse order webhook.' },
      ];
    case 'lumenwear-boutique':
      return [
        { label: 'Capsule 04 Jacket', value: '$285', note: 'Water-repellent Japanese nylon shell.' },
        { label: 'Merino Knit Crew', value: '$165', note: 'Limited seasonal batch · 3 colors.' },
        { label: 'Active Orders', value: '142', note: 'Real-time carrier tracking integration.' },
      ];
    case 'aurastudio-website':
      return [
        { label: 'Shipped Launches', value: '48', note: 'Full-stack SaaS & brand engagements.' },
        { label: 'Avg. Conversion Lift', value: '+38%', note: 'Measured across 90-day post-launch cohorts.' },
        { label: 'Design Systems', value: '16', note: 'Production token & component libraries.' },
      ];
    case 'kinetic-cloud-landing':
      return [
        { label: 'Global Edge PoPs', value: '36', note: 'Automatic geo-routed request execution.' },
        { label: 'Cold Start', value: '12ms', note: 'Zero-config container scaling.' },
        { label: 'Waitlist Signups', value: '2,410', note: 'Verified early-access teams queued.' },
      ];
    case 'apexquant-dashboard':
      return [
        { label: 'Managed Liquidity', value: '$18.4M', note: 'Tabular reconciled institutional balances.' },
        { label: 'Settlement Latency', value: '180ms', note: 'Real-time PostgreSQL ledger writes.' },
        { label: 'Active Operators', value: '24', note: 'Role-scoped Analyst & Admin seats.' },
      ];
    default:
      return [
        { label: 'Enforced Roles', value: '4', note: 'Admin, Editor, Analyst, Viewer scopes.' },
        { label: 'Audit Coverage', value: '100%', note: 'Every mutation logged with actor identity.' },
        { label: 'Active Sessions', value: '63', note: 'Zero-trust server token validation.' },
      ];
  }
}

let seeded = false;

export async function ensureDatabaseSeeded(): Promise<void> {
  if (seeded) return;

  const existingPlans = await db.select({ value: count() }).from(subscriptionPlans);
  if ((existingPlans[0]?.value ?? 0) === 0) {
    await db.insert(subscriptionPlans).values([
      {
        id: 'starter',
        name: 'Starter',
        targetAudience: 'For solo creators prototyping fast',
        monthlyPriceCents: 0,
        projectLimit: 5,
        monthlyTokenLimit: 250000,
        featuresJson: [
          '5 active generated projects',
          '250,000 monthly AI tokens',
          'Auto-generated Project Admin Panel',
          'ZIP source export & live preview',
        ],
      },
      {
        id: 'pro',
        name: 'Pro',
        targetAudience: 'For scaling product teams',
        monthlyPriceCents: 4900,
        projectLimit: 25,
        monthlyTokenLimit: 2000000,
        featuresJson: [
          '25 active full-stack projects',
          '2,000,000 monthly AI tokens',
          'Multi-AI provider routing & fallback',
          'Custom domains, GitHub sync & DB backups',
        ],
      },
      {
        id: 'enterprise',
        name: 'Enterprise',
        targetAudience: 'For high-volume SaaS factories',
        monthlyPriceCents: 19900,
        projectLimit: 250,
        monthlyTokenLimit: 15000000,
        featuresJson: [
          '250 isolated full-stack projects',
          '15,000,000 monthly AI tokens',
          'Dedicated PostgreSQL & RBAC audit compliance',
          'Custom OpenAI-compatible endpoints & SLA',
        ],
      },
    ]);
  }

  for (const tpl of MARKETPLACE_TEMPLATES) {
    const filesJson = makeRichTemplateFiles({
      ...tpl.spec,
      cards: buildCardsForTemplate(tpl.slug),
    });
    const dbSchemaSql = `CREATE TABLE ${tpl.spec.tableName} (\n${tpl.spec.sqlColumns}\n);`;
    await db
      .insert(templates)
      .values({
        slug: tpl.slug,
        title: tpl.title,
        category: tpl.category,
        description: tpl.description,
        stack: tpl.stack,
        includesAdmin: tpl.includesAdmin,
        popularity: tpl.popularity,
        filesJson,
        dbSchemaSql,
      })
      .onConflictDoUpdate({
        target: templates.slug,
        set: {
          title: tpl.title,
          category: tpl.category,
          description: tpl.description,
          stack: tpl.stack,
          includesAdmin: tpl.includesAdmin,
          popularity: tpl.popularity,
          filesJson,
          dbSchemaSql,
        },
      });
  }

  const existingSettings = await db.select({ value: count() }).from(platformSettings);
  if ((existingSettings[0]?.value ?? 0) === 0) {
    await db
      .insert(platformSettings)
      .values([
        {
          key: 'platform_config',
          valueJson: {
            allowNewRegistrations: true,
            autoGenerateAdminPanels: true,
            enableGeminiFallback: true,
            enforceProjectIsolation: true,
            defaultPlanId: 'pro',
            maintenanceMode: false,
          },
        },
      ])
      .onConflictDoNothing();
  }

  seeded = true;
}
