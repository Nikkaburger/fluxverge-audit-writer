# Fluxverge Audit Writer

An AI prospecting intelligence platform: it audits each prospect's website, finds
evidence-backed marketing opportunities, picks the one Fluxverge service that fits best,
and writes a personalized cold email for a human to approve.

**The audit is the moat. The email is the output.**

```
Upload leads (CSV/XLSX) ─► map columns ─► validate
  ─► background audit per lead: crawl up to 10 pages (robots.txt respected)
       ├─ rule checks: SEO, GEO (AI search), UX/conversion, ads, automation, email
       ├─ Google PageSpeed (optional, measured only)
       ├─ AI: business intel + strategist review (quotes verified against the site)
       └─ scores 0-100 per area ─► one recommended service ─► priority (Hot/Warm/Low)
  ─► AI writes 3 variants (direct / consultative / curiosity)
  ─► quality check (rules + AI): personalization, accuracy, spam risk
  ─► human review: approve / edit / regenerate / change service / reject / skip
  ─► export approved emails as CSV for your sending tool
```

## Quick start (Windows, macOS, Linux)

Needs **Node.js 22+**, **pnpm** and **Docker Desktop**.

```bash
corepack enable                 # once, for pnpm
pnpm install
docker compose up -d            # Postgres (port 5433) + Redis (port 6380), so it can run next to the Lead Finder
cp .env.example .env            # PowerShell: Copy-Item .env.example .env
#   edit .env: AUTH_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD (10+ chars), ANTHROPIC_API_KEY
pnpm db:setup                   # tables + admin user
pnpm dev                        # terminal 1: web app on http://localhost:3000
pnpm worker:dev                 # terminal 2: background audits + emails
```

### Try it without real data

Set `ENABLE_DEMO_SITES="true"`, then on the Import page download the **sample file**. It points at
five fictional business sites served by the app (a roofer, a dentist, a remodeler, a bakery and a
site that blocks bots), each with a different mix of problems.

### Mock AI mode

With no `ANTHROPIC_API_KEY`, the app runs in **mock mode**: the analysis and emails come from simple
built-in templates so the whole pipeline can be tested for free. A yellow banner shows whenever it is
on. Add your key and restart both processes to use Claude.

## Configuration

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Claude for analysis, emails and quality checks |
| `AI_MODEL_SMART` / `AI_MODEL_FAST` | Models for analysis/writing and for extraction/checks |
| `AI_PRICE_*` | USD per million tokens, used for cost tracking |
| `PAGESPEED_API_KEY` | Optional Google PageSpeed Insights (mobile scores, Core Web Vitals) |
| `WORKER_CONCURRENCY` | Websites audited in parallel (default 3) |
| `ENABLE_DEMO_SITES` | Serve fictional test sites at `/demo-sites` |

Brand details (sender name, signature, postal address, opt-out line, proof points, pricing,
approval threshold, audit cache days) are edited in **Settings** in the app.

## Rules the system enforces

- **Nothing invented.** Every rule-based finding comes from something read or measured on the site.
  AI findings must quote the site; quotes are checked automatically and findings whose quote isn't on
  the site are thrown away. No rankings, traffic or speed numbers unless measured.
- **Observed vs opportunity.** A missing feature is labelled an opportunity, not a problem.
- **One prospect, one problem, one service.** The email pitches only the recommended service.
- **Human in the loop.** Nothing is sent. Emails below the accuracy threshold can't be approved
  without an explicit fact-check confirmation.
- **Compliance basics.** Every exported email includes the opt-out line and your postal address
  (set it in Settings; US CAN-SPAM requires it). Sending, suppression lists and unsubscribe handling
  arrive with phase 2.
- **Polite crawling.** Identifies itself, obeys robots.txt and crawl-delay, max pages per site, no
  bypassing of blocks. Blocked sites get a "Limited audit" and no email.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Web app |
| `pnpm worker` / `pnpm worker:dev` | Background worker (must be running) |
| `pnpm db:setup` | Migrate + create admin |
| `pnpm db:generate` | New migration after editing `src/db/schema.ts` |
| `pnpm check` | Typecheck + lint + tests |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
