import Link from "next/link";
import { desc, eq, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { usageSummary } from "@/lib/usage";
import { queueCounts } from "@/lib/queue";
import { PageHeader, Progress, Stat, pct, usd } from "@/components/ui";
import { PriorityBadge, ScorePill, ServiceBadge } from "@/components/badges";
import { AutoRefresh } from "@/components/auto-refresh";

export default async function Dashboard() {
  const [c] = await db
    .select({
      leads: sql<number>`count(*)::int`,
      audited: sql<number>`count(*) filter (where ${schema.leads.auditId} is not null)::int`,
      hot: sql<number>`count(*) filter (where ${schema.leads.priority} = 'HOT')::int`,
      approved: sql<number>`count(*) filter (where ${schema.leads.status} in ('APPROVED','EXPORTED'))::int`,
      exported: sql<number>`count(*) filter (where ${schema.leads.status} = 'EXPORTED')::int`,
    })
    .from(schema.leads);
  const [e] = await db
    .select({
      generated: sql<number>`count(*) filter (where ${schema.emails.status} not in ('GENERATING','FAILED'))::int`,
      waiting: sql<number>`count(*) filter (where ${schema.emails.status} = 'AWAITING_APPROVAL')::int`,
      avgP: sql<number | null>`round(avg(${schema.emails.personalizationScore}) filter (where ${schema.emails.status} in ('APPROVED','EXPORTED','AWAITING_APPROVAL')))::int`,
      avgA: sql<number | null>`round(avg(${schema.emails.accuracyScore}) filter (where ${schema.emails.status} in ('APPROVED','EXPORTED','AWAITING_APPROVAL')))::int`,
    })
    .from(schema.emails);
  const services = await db
    .select({ service: schema.audits.primaryService, n: sql<number>`count(*)::int` })
    .from(schema.leads)
    .innerJoin(schema.audits, eq(schema.audits.id, schema.leads.auditId))
    .where(isNotNull(schema.audits.primaryService))
    .groupBy(schema.audits.primaryService);
  const hot = await db
    .select({ id: schema.leads.id, company: schema.leads.companyName, domain: schema.leads.domain, location: schema.leads.location, priority: schema.leads.priority, reason: schema.leads.priorityReason, score: schema.audits.overallScore, service: schema.audits.primaryService, override: schema.leads.serviceOverride })
    .from(schema.leads)
    .innerJoin(schema.audits, eq(schema.audits.id, schema.leads.auditId))
    .where(eq(schema.leads.priority, "HOT"))
    .orderBy(desc(schema.audits.overallScore))
    .limit(8);
  const usage = await usageSummary();
  let q = { audit: { waiting: 0, active: 0, delayed: 0, failed: 0 }, email: { waiting: 0, active: 0, delayed: 0, failed: 0 } } as Awaited<ReturnType<typeof queueCounts>>;
  try {
    q = await queueCounts();
  } catch {
    /* Redis down: dashboard still renders */
  }
  const busy = (q.audit.waiting ?? 0) + (q.audit.active ?? 0) + (q.email.waiting ?? 0) + (q.email.active ?? 0);
  const t = c ?? { leads: 0, audited: 0, hot: 0, approved: 0, exported: 0 };
  const m = e ?? { generated: 0, waiting: 0, avgP: null, avgA: null };
  const totalSvc = services.reduce((a, s) => a + s.n, 0);

  return (
    <>
      <AutoRefresh active={busy > 0} intervalMs={5000} />
      <PageHeader
        title="Dashboard"
        description="From lead list to evidence-based, approved outreach."
        actions={
          <>
            {m.waiting ? (
              <Link href="/review" className="btn-primary">
                Review {m.waiting} email{m.waiting === 1 ? "" : "s"}
              </Link>
            ) : null}
            <Link href="/import" className={m.waiting ? "btn-secondary" : "btn-primary"}>
              Import leads
            </Link>
          </>
        }
      />

      {busy ? (
        <div className="card mb-6 flex flex-wrap items-center gap-4 p-4 text-sm">
          <span className="font-medium text-ink-900">Working…</span>
          <span className="text-ink-600">
            Audits: {q.audit.active ?? 0} running, {q.audit.waiting ?? 0} waiting · Emails: {q.email.active ?? 0} writing, {q.email.waiting ?? 0} waiting
          </span>
          <Link href="/audits" className="ml-auto text-brand-600 hover:underline">
            View progress
          </Link>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total leads" value={t.leads.toLocaleString()} sub={`${t.hot} hot`} />
        <Stat label="Websites audited" value={t.audited.toLocaleString()} sub={`${pct(t.audited, t.leads)} of leads`} />
        <Stat label="Emails generated" value={m.generated.toLocaleString()} sub={`${m.waiting} waiting for review`} />
        <Stat label="Emails approved" value={t.approved.toLocaleString()} sub={`${t.exported} exported`} />
        <Stat label="Avg. personalization" value={m.avgP ?? "—"} sub="of reviewed emails" />
        <Stat label="Avg. accuracy" value={m.avgA ?? "—"} sub="claims backed by evidence" />
        <Stat label="AI spend this month" value={usd(usage.month.cost)} sub={`${usage.month.calls} calls`} />
        <Stat label="Avg. AI cost per audit" value={usd(usage.avgPerAudit)} sub="audit + email" />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_340px]">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink-900">Hot leads</h2>
            <Link href="/leads?priority=HOT" className="text-sm text-ink-500 hover:text-ink-900">
              View all
            </Link>
          </div>
          <div className="card divide-y divide-ink-100">
            {hot.length ? (
              hot.map((h) => (
                <Link key={h.id} href={`/leads/${h.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-ink-50">
                  <PriorityBadge priority={h.priority} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-ink-900">{h.company ?? h.domain}</div>
                    <div className="truncate text-xs text-ink-500">
                      {h.location ?? "—"} · {h.reason}
                    </div>
                  </div>
                  <ServiceBadge service={h.override ?? h.service} />
                  <ScorePill value={h.score} />
                </Link>
              ))
            ) : (
              <p className="px-4 py-8 text-center text-sm text-ink-500">No hot leads yet. Import and audit leads to find them.</p>
            )}
          </div>
        </section>
        <section>
          <h2 className="mb-3 text-sm font-semibold text-ink-900">Recommended services</h2>
          <div className="card space-y-3 p-4">
            {services.length ? (
              services
                .sort((a, b) => b.n - a.n)
                .map((s) => (
                  <div key={s.service}>
                    <div className="mb-1 flex justify-between text-xs">
                      <ServiceBadge service={s.service} />
                      <span className="tabular text-ink-600">{s.n}</span>
                    </div>
                    <Progress value={s.n} max={totalSvc} />
                  </div>
                ))
            ) : (
              <p className="text-sm text-ink-500">Appears after the first audits.</p>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
