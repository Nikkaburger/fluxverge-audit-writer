# Audit Writer — Architecture (Phase 1 MVP)

## Stack

Next.js 15 (App Router, server actions) · React 19 · TypeScript strict · Tailwind v4 ·
PostgreSQL + Drizzle ORM · Redis + BullMQ worker · Anthropic Claude (tool-use structured output) ·
Vitest. Same foundation as the Lead Finder (auth, crawler, SSRF guard, logger).

## Processes

```
Browser ─► Next.js (pages, server actions, /api/*) ─► Postgres
                │ enqueue
                ▼
             Redis (BullMQ: "audit", "email") ─► Worker (pnpm worker)
                                                   ├─ business websites (crawler)
                                                   ├─ Google PageSpeed (optional)
                                                   └─ Anthropic API (or mock provider)
```

Nothing slow runs inside an HTTP request. Imports create leads and queue jobs; pages poll by
re-rendering while work is in progress.

## Audit pipeline (`src/lib/audit/run.ts`)

1. **Cache**: reuse a completed audit of the same site (host + path) newer than
   `auditCacheDays` unless "Refresh audit" is pressed.
2. **Crawl** (`crawl.ts`): robots.txt, homepage, then the best About / Services (up to 3) /
   Contact / Pricing / FAQ / Location / Team / Blog pages, up to `maxPagesPerSite`. Sitemap check.
   Homepage blocked or unreachable → `LIMITED` audit with the reason, no email.
3. **Extract** (`extract.ts`): title, meta, H1/H2, canonical, robots meta, viewport, Open Graph,
   JSON-LD types, forms (purpose + fields), CTA texts, images/alt, tel/mailto, question headings,
   visible text; platform (WordPress/Shopify/Wix/Squarespace/Webflow…); signals (Meta Pixel, GA/GTM,
   chat widget, booking tool, reviews widget, newsletter, testimonials, FAQ, schema).
4. **PageSpeed + Business intel** in parallel (`pagespeed.ts`, AI `business_intel`, fast model).
5. **Rule checks** (`rules.ts`): ~30 deterministic SEO / GEO / UX / ads / automation / email checks,
   each with evidence, location, owner-facing impact, recommendation.
6. **AI strategist** (`site_analyzer`, smart model): adds up to 8 qualitative findings it must
   back with a verbatim quote. `evidence.ts → verifyQuote` drops any whose quote isn't on the site.
7. **Scoring** (`scoring.ts`): per-category opportunity score (severity × confidence, diminishing
   returns, verified only), overall score, then **service recommendation** by explicit rules
   (severe UX → Website; visibility → SEO & GEO; high-value + weak funnel → Social Ads, never while
   the site is broken; forms/booking without automation → AI Automation; …), confidence, and
   **priority** (Hot/Warm/Low) with a reason.

## Email pipeline (`src/lib/email/generate.ts`)

1. Brief = lead facts + verified site facts + evidence pack (top findings for the chosen service) +
   brand settings + campaign tone/length (+ reviewer instructions on regenerate).
2. `email_writer` (smart model) returns 3 variants with the evidence refs they used.
3. Each variant is scored by deterministic checks (`checks.ts`: length, name/company, buzzwords,
   clichés, spam phrases, em dashes, links, unverified numbers, pricing, CTA) **and** the
   `email_quality` agent (fast model). Deterministic caps override the AI's scores.
4. Best variant (lowest spam risk → highest accuracy → personalization) is pre-selected; all three
   are stored. Human edits are re-checked on save. Opt-out line, signature and postal address are
   appended at export.

## AI provider abstraction (`src/lib/ai/provider.ts`)

`AIProvider.json(request)` with `AnthropicProvider` (forced tool use, Zod-validated output, one
self-repair retry, SDK retries on 429/5xx, token cost recorded per call) and `MockProvider`
(deterministic module fallbacks for development). Modules: `business_intel`, `site_analyzer`,
`email_writer`, `email_quality`. Adding a provider = implementing `json()`.

## Data model (`src/db/schema.ts`)

`users`, `settings` (brand JSON), `imports` (raw rows until confirmed, then cleared), `leads`,
`audits` (crawl, business info, PageSpeed, scores, recommendation, cost), `audit_findings`
(category, severity, observed/opportunity, evidence, verified, source), `campaigns`, `emails`,
`email_variants`, `activity`, `ai_usage`.

## API

Server actions handle all mutations (import, audit, generate, approve/edit/reject/skip/note,
change service, campaigns, settings). JSON/CSV routes:

| Route | Purpose |
|---|---|
| `GET /api/audits/:id` | Audit + findings + evidence |
| `GET /api/leads/:id` | Lead + latest emails and variants |
| `GET /api/emails/export?campaign=&include=approved\|exported\|all&mark=1` | CSV of approved emails (marks them exported) |
| `GET /api/health` | DB + Redis check |

## Phase 2 (next)

Sender accounts (SMTP, Gmail OAuth, Microsoft 365 OAuth) with encrypted credentials, daily/hourly
limits with jitter, sequences and context-aware follow-ups, open/click tracking, unsubscribe +
suppression + bounce handling, reply detection and AI reply classification, campaign analytics.
