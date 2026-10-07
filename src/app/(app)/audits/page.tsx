import Link from "next/link";
import { desc, eq, inArray, sql, and, gte } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { queueCounts } from "@/lib/queue";
import { AutoRefresh } from "@/components/auto-refresh";
import { PageHeader, Progress, timeAgo } from "@/components/ui";
import { ScorePill, ServiceBadge } from "@/components/badges";

export const metadata = { title: "Audits" };

export default async function AuditsPage({ searchParams }: { searchParams: Promise<{ import?: string }> }) {
  const { import: importId } = await searchParams;
  const scope = importId ? eq(schema.leads.importId, importId) : gte(schema.leads.updatedAt, new Date(Date.now() - 24 * 3600e3));
  const [c] = await db
    .select({
      total: sql<number>`count(*)::int`,
      queued: sql<number>`count(*) filter (where ${schema.leads.status} = 'PENDING_AUDIT')::int`,
      running: sql<number>`count(*) filter (where ${schema.leads.status} = 'AUDITING')::int`,
      failed: sql<number>`count(*) filter (where ${schema.leads.status} = 'FAILED')::int`,
    })
    .from(schema.leads)
    .where(scope);
  const total = c?.total ?? 0;
  const done = total - (c?.queued ?? 0) - (c?.running ?? 0);
  const running = await db
    .select({ id: schema.leads.id, company: schema.leads.companyName, domain: schema.leads.domain, stage: schema.audits.stage })
    .from(schema.leads)
    .innerJoin(schema.audits, eq(schema.audits.id, schema.leads.auditId))
    .where(and(eq(schema.leads.status, "AUDITING"), eq(schema.audits.status, "RUNNING")))
    .limit(10);
  const recent = await db
    .select({
      id: schema.audits.id,
      domain: schema.audits.domain,
      status: schema.audits.status,
      score: schema.audits.overallScore,
      service: schema.audits.primaryService,
      pages: schema.audits.pagesCrawled,
      reason: sql<string | null>`coalesce(${schema.audits.limitedReason}, ${schema.audits.error})`,
      createdAt: schema.audits.createdAt,
      completedAt: schema.audits.completedAt,
      leadId: sql<string | null>`(select id from leads where leads.audit_id = ${schema.audits.id} limit 1)`,
    })
    .from(schema.audits)
    .where(inArray(schema.audits.status, ["COMPLETED", "LIMITED", "FAILED"]))
    .orderBy(desc(schema.audits.createdAt))
    .limit(30);
  // Rough ETA from recent audit durations
  const durations = recent.filter((r) => r.completedAt).map((r) => r.completedAt!.getTime() - r.createdAt.getTime());
  const avgMs = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 45_000;
  let q;
  try {
    q = await queueCounts();
  } catch {
    q = null;
  }
  const concurrency = Number(process.env.WORKER_CONCURRENCY ?? 3) || 3;
  const remaining = (c?.queued ?? 0) + (c?.running ?? 0);
  const etaMin = Math.ceil((remaining * avgMs) / concurrency / 60000);
  const active = remaining > 0 || (q?.email.active ?? 0) + (q?.email.waiting ?? 0) > 0;

  return (
    <>
      <AutoRefresh active={active} />
      <PageHeader title="Website audits" description={importId ? "Progress for this import." : "Leads updated in the last 24 hours."} />
      <section className="card mb-6 p-5">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <div className="tabular text-2xl font-semibold text-ink-900">
            {done} / {total} <span className="text-sm font-normal text-ink-500">completed</span>
          </div>
          <div className="text-sm text-ink-500">
            {remaining ? `About ${etaMin} min remaining` : "All done"}
            {c?.failed ? ` · ${c.failed} failed` : ""}
            {q ? ` · emails: ${q.email.active} writing, ${q.email.waiting} waiting` : " · queue unavailable (is Redis running?)"}
          </div>
        </div>
        <Progress value={done} max={total} />
        {running.length ? (
          <ul className="mt-4 space-y-1 text-sm">
            {running.map((r) => (
              <li key={r.id} className="flex gap-2">
                <span className="font-medium text-ink-900">{r.company ?? r.domain}</span>
                <span className="text-ink-500">{r.stage ?? "Starting"}…</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <h2 className="mb-3 text-sm font-semibold text-ink-900">Recent audits</h2>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-ink-200 text-left text-xs font-medium text-ink-500">
              <th className="px-4 py-2.5">Website</th>
              <th className="px-4 py-2.5">Result</th>
              <th className="px-4 py-2.5 text-center">Score</th>
              <th className="px-4 py-2.5">Recommended</th>
              <th className="px-4 py-2.5">Pages</th>
              <th className="px-4 py-2.5">When</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {recent.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2.5">{r.leadId ? <Link href={`/leads/${r.leadId}`} className="font-medium text-ink-900 hover:underline">{r.domain}</Link> : r.domain}</td>
                <td className="max-w-[300px] px-4 py-2.5 text-xs">
                  {r.status === "COMPLETED" ? <span className="text-emerald-700">Completed</span> : <span className={r.status === "FAILED" ? "text-rose-700" : "text-amber-700"}>{r.status === "LIMITED" ? "Limited" : "Failed"}: {r.reason}</span>}
                </td>
                <td className="px-4 py-2.5 text-center">
                  <ScorePill value={r.score} />
                </td>
                <td className="px-4 py-2.5">
                  <ServiceBadge service={r.service} />
                </td>
                <td className="tabular px-4 py-2.5">{r.pages}</td>
                <td className="px-4 py-2.5 text-ink-500">{timeAgo(r.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
