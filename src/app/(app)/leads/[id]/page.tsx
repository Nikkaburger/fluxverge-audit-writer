import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { SERVICES } from "@/db/schema";
import { SERVICE_LABEL } from "@/lib/services";
import { getSettings } from "@/lib/settings";
import { AutoRefresh } from "@/components/auto-refresh";
import { ActionButton } from "@/components/action-button";
import { Badge, timeAgo, usd } from "@/components/ui";
import { LeadStatusBadge, PriorityBadge, ScoreBar, ScorePill, ServiceBadge, SpamBadge } from "@/components/badges";
import { FindingsByCategory } from "@/components/findings";
import { changeServiceAction, generateEmailsAction, startAuditsAction } from "../../actions";
import { sql } from "drizzle-orm";

export const metadata = { title: "Lead" };

export default async function LeadDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lead = await db.query.leads.findFirst({ where: eq(schema.leads.id, id) });
  if (!lead) notFound();
  const audit = lead.auditId ? await db.query.audits.findFirst({ where: eq(schema.audits.id, lead.auditId) }) : null;
  const findings = audit ? await db.query.auditFindings.findMany({ where: eq(schema.auditFindings.auditId, audit.id), orderBy: asc(schema.auditFindings.sortOrder) }) : [];
  const emails = await db.query.emails.findMany({ where: eq(schema.emails.leadId, id), orderBy: desc(schema.emails.createdAt), with: { variants: true }, limit: 5 });
  const activity = await db.query.activity.findMany({ where: eq(schema.activity.leadId, id), orderBy: desc(schema.activity.createdAt), limit: 30 });
  const [cost] = audit
    ? await db.select({ c: sql<number>`coalesce(sum(cost_usd),0)::float` }).from(schema.aiUsage).where(eq(schema.aiUsage.auditId, audit.id))
    : [{ c: 0 }];
  const settings = await getSettings();
  const running = lead.status === "AUDITING" || lead.status === "PENDING_AUDIT" || emails.some((e) => e.status === "GENERATING");
  const info = audit?.businessInfo;
  const s = audit?.scores;
  const service = lead.serviceOverride ?? audit?.primaryService ?? null;
  const ageDays = audit ? Math.floor((Date.now() - audit.createdAt.getTime()) / 864e5) : 0;
  const latest = emails[0];

  return (
    <>
      <AutoRefresh active={running} />
      <Link href="/leads" className="text-xs font-medium text-ink-500 hover:text-ink-900">
        ← Leads
      </Link>
      <div className="mt-1 mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-ink-900">{lead.companyName ?? lead.domain ?? lead.email}</h1>
            <LeadStatusBadge status={lead.status} />
            <PriorityBadge priority={lead.priority} reason={lead.priorityReason} />
          </div>
          <p className="mt-1 text-sm text-ink-600">
            {lead.contactName ?? "No contact name"} · {lead.email} · {lead.location ?? "No location"}
            {lead.website ? (
              <>
                {" · "}
                <a href={lead.website} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-600 hover:underline">
                  {lead.domain}
                </a>
              </>
            ) : null}
          </p>
          {lead.priorityReason ? <p className="mt-1 text-xs text-ink-500">Priority: {lead.priorityReason}</p> : null}
          {lead.issues.length ? <p className="mt-1 text-xs text-amber-700">Import notes: {lead.issues.join(" · ")}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {latest?.status === "AWAITING_APPROVAL" ? (
            <Link href={`/review?email=${latest.id}`} className="btn-primary">
              Review email
            </Link>
          ) : null}
          {audit?.status === "COMPLETED" ? (
            <ActionButton action={generateEmailsAction.bind(null, [lead.id], null)} done="Writing…">
              {emails.length ? "Write new email" : "Write email"}
            </ActionButton>
          ) : null}
          <ActionButton action={startAuditsAction.bind(null, [lead.id], { force: Boolean(audit) })} done="Queued">
            {audit ? "Refresh audit" : "Audit website"}
          </ActionButton>
        </div>
      </div>

      {!audit ? (
        <div className="card px-6 py-10 text-center text-sm text-ink-600">This lead hasn&apos;t been audited yet.</div>
      ) : audit.status === "RUNNING" || audit.status === "QUEUED" ? (
        <div className="card px-6 py-10 text-center text-sm text-ink-600">
          <div className="font-medium text-ink-900">Audit in progress…</div>
          <div className="mt-1">{audit.stage ?? "Starting"}</div>
        </div>
      ) : audit.status === "FAILED" ? (
        <div role="alert" className="card border-rose-200 bg-rose-50 px-6 py-6 text-sm text-rose-800">
          <strong>Audit failed:</strong> {audit.error}
        </div>
      ) : audit.status === "LIMITED" ? (
        <div className="card border-amber-200 bg-amber-50 px-6 py-6 text-sm text-amber-900">
          <strong>Limited audit.</strong> {audit.limitedReason} Without reading the site there&apos;s no real evidence to personalise an email, so no email is written for this lead.
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <div className="min-w-0 space-y-6">
            <section className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-ink-500">Overall opportunity</div>
                  <div className="tabular text-4xl font-semibold tracking-tight text-ink-900">
                    {audit.overallScore}
                    <span className="text-lg text-ink-400">/100</span>
                  </div>
                </div>
                <div className="text-right text-xs text-ink-500">
                  Audited {timeAgo(audit.createdAt)}
                  {ageDays >= 1 ? ` (${ageDays} day${ageDays === 1 ? "" : "s"} old)` : ""} · {audit.pagesCrawled} pages · {audit.aiMode === "mock" ? "mock AI" : "Claude"} · {usd(cost?.c ?? 0)}
                  {audit.crawl?.platform ? <div>Built with {audit.crawl.platform}</div> : null}
                </div>
              </div>
              {audit.summary ? <p className="mt-3 text-sm text-ink-700">{audit.summary}</p> : null}
              {s ? (
                <div className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                  <ScoreBar label="Website & UX" value={s.website} />
                  <ScoreBar label="SEO" value={s.seo} />
                  <ScoreBar label="AI search (GEO)" value={s.geo} />
                  <ScoreBar label="Social ads" value={s.socialAds} />
                  <ScoreBar label="AI automation" value={s.automation} />
                  <ScoreBar label="Email marketing" value={s.emailMarketing} />
                </div>
              ) : null}
              <p className="mt-3 text-xs text-ink-400">Higher score = bigger, better-evidenced opportunity for Fluxverge.</p>
            </section>

            <section>
              <h2 className="mb-3 text-sm font-semibold text-ink-900">What we found ({findings.length})</h2>
              <FindingsByCategory findings={findings} />
            </section>
          </div>

          <aside className="space-y-4">
            <section className="card p-4">
              <h2 className="text-sm font-semibold text-ink-900">Recommendation</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <ServiceBadge service={service} />
                {audit.secondaryService ? (
                  <span className="text-xs text-ink-500">
                    then <ServiceBadge service={audit.secondaryService} muted />
                  </span>
                ) : null}
                <Badge tone={audit.confidence === "HIGH" ? "green" : audit.confidence === "MEDIUM" ? "amber" : "red"}>{audit.confidence?.toLowerCase()} confidence</Badge>
              </div>
              <p className="mt-2 text-sm text-ink-700">{audit.recommendationReason}</p>
              {lead.serviceOverride && lead.serviceOverride !== audit.primaryService ? (
                <p className="mt-1 text-xs text-amber-700">Changed by reviewer (audit suggested {SERVICE_LABEL[audit.primaryService!]}).</p>
              ) : null}
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-medium text-ink-600">Change service</summary>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SERVICES.filter((x) => x !== service).map((x) => (
                    <ActionButton key={x} action={changeServiceAction.bind(null, lead.id, x)} className="btn-ghost border border-ink-200 px-2 py-1 text-xs" done="Rewriting email…">
                      {SERVICE_LABEL[x]}
                    </ActionButton>
                  ))}
                </div>
              </details>
            </section>

            {info ? (
              <section className="card p-4 text-sm">
                <h2 className="font-semibold text-ink-900">Business information</h2>
                <dl className="mt-2 space-y-1.5 text-ink-700">
                  <Row k="Industry" v={info.industry} />
                  <Row k="Services" v={info.mainServices.join(", ")} />
                  <Row k="Offer" v={info.primaryOffer} />
                  <Row k="Service areas" v={info.serviceAreas.join(", ")} />
                  <Row k="Customers" v={info.targetCustomers} />
                  <Row k="Stands out for" v={info.usp} />
                  <Row k="Experience" v={info.yearsInBusiness} />
                  <Row k="Credentials" v={info.certificationsOrAwards.join(", ")} />
                  <Row k="Contact" v={[info.phone, info.email, ...info.contactMethods].filter(Boolean).join(" · ")} />
                  <Row k="High-value service" v={info.highValueService ? "Yes" : "No"} />
                </dl>
              </section>
            ) : null}

            <section className="card p-4 text-sm">
              <h2 className="font-semibold text-ink-900">Performance</h2>
              {audit.pagespeed?.measured ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {(
                    [
                      ["Performance", audit.pagespeed.performance],
                      ["Accessibility", audit.pagespeed.accessibility],
                      ["Best practices", audit.pagespeed.bestPractices],
                      ["SEO", audit.pagespeed.seo],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between rounded-md bg-ink-50 px-2 py-1.5">
                      <span className="text-xs text-ink-600">{k}</span>
                      <ScorePill value={v ?? null} invert />
                    </div>
                  ))}
                  {audit.pagespeed.lcpMs ? <p className="col-span-2 text-xs text-ink-500">Largest content paint: {(audit.pagespeed.lcpMs / 1000).toFixed(1)}s (mobile, Google PageSpeed)</p> : null}
                </div>
              ) : (
                <p className="mt-1 text-ink-500">Not measured: {audit.pagespeed?.reason ?? "unknown"}.</p>
              )}
            </section>

            <section className="card p-4 text-sm">
              <h2 className="font-semibold text-ink-900">Pages checked</h2>
              <ul className="mt-2 space-y-1">
                {audit.crawl?.pages.map((p) => (
                  <li key={p.url} className="flex justify-between gap-2">
                    <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="truncate text-brand-600 hover:underline">
                      {p.path}
                    </a>
                    <span className="shrink-0 text-xs text-ink-400">{p.type}</span>
                  </li>
                ))}
              </ul>
              {audit.crawl?.skipped.length ? <p className="mt-2 text-xs text-ink-500">Skipped: {audit.crawl.skipped.join("; ")}</p> : null}
            </section>
          </aside>
        </div>
      )}

      {emails.length ? (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-semibold text-ink-900">Emails</h2>
          <div className="space-y-3">
            {emails.map((e) => (
              <div key={e.id} className="card p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone={e.status === "APPROVED" || e.status === "EXPORTED" ? "green" : e.status === "AWAITING_APPROVAL" ? "amber" : e.status === "FAILED" || e.status === "REJECTED" ? "red" : "neutral"}>
                    {e.status.replace("_", " ").toLowerCase()}
                  </Badge>
                  <ServiceBadge service={e.service} />
                  {e.selectedVariant ? <span className="text-ink-500">Variant {e.selectedVariant}</span> : null}
                  <span className="text-ink-500">Personalization</span> <ScorePill value={e.personalizationScore} invert />
                  <span className="text-ink-500">Accuracy</span> <ScorePill value={e.accuracyScore} invert />
                  <SpamBadge risk={e.spamRisk} />
                  <span className="ml-auto text-ink-400">{timeAgo(e.createdAt)}</span>
                </div>
                {e.subject ? (
                  <>
                    <div className="mt-2 text-sm font-medium text-ink-900">{e.subject}</div>
                    <pre className="mt-1 font-sans text-sm whitespace-pre-wrap text-ink-700">{e.body}</pre>
                  </>
                ) : e.error ? (
                  <p className="mt-2 text-sm text-rose-700">{e.error}</p>
                ) : (
                  <p className="mt-2 text-sm text-ink-500">Writing…</p>
                )}
                {e.note ? <p className="mt-2 text-xs text-ink-500">Note: {e.note}</p> : null}
                {e.status === "AWAITING_APPROVAL" ? (
                  <Link href={`/review?email=${e.id}`} className="mt-2 inline-block text-sm font-medium text-brand-600 hover:underline">
                    Review →
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-8">
        <h2 className="mb-3 text-sm font-semibold text-ink-900">Activity</h2>
        <ol className="card divide-y divide-ink-100">
          {activity.length ? (
            activity.map((a) => (
              <li key={a.id} className="flex justify-between gap-4 px-4 py-2 text-sm">
                <span className="text-ink-700">{a.message}</span>
                <span className="shrink-0 text-xs text-ink-400">{timeAgo(a.createdAt)}</span>
              </li>
            ))
          ) : (
            <li className="px-4 py-3 text-sm text-ink-500">Imported {timeAgo(lead.createdAt)}.</li>
          )}
        </ol>
      </section>
      <p className="mt-4 text-xs text-ink-400">Approval threshold: accuracy ≥ {settings.minAccuracyToApprove}.</p>
    </>
  );
}

function Row({ k, v }: { k: string; v: string | null | undefined }) {
  if (!v) return null;
  return (
    <div className="grid grid-cols-[110px_1fr] gap-2">
      <dt className="text-ink-500">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}
