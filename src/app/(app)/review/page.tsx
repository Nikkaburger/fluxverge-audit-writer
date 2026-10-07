import Link from "next/link";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { composeFinal } from "@/lib/email/generate";
import { SERVICE_LABEL } from "@/lib/services";
import { AutoRefresh } from "@/components/auto-refresh";
import { Badge, PageHeader } from "@/components/ui";
import { PriorityBadge, ScoreBar, ServiceBadge } from "@/components/badges";
import { FindingCard } from "@/components/findings";
import { ReviewEditor } from "./review-editor";

export const metadata = { title: "Review" };

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const sp = await searchParams;
  const queue = await db
    .select({ id: schema.emails.id, leadId: schema.emails.leadId, priority: schema.leads.priority, company: schema.leads.companyName, domain: schema.leads.domain })
    .from(schema.emails)
    .innerJoin(schema.leads, eq(schema.leads.id, schema.emails.leadId))
    .where(eq(schema.emails.status, "AWAITING_APPROVAL"))
    .orderBy(asc(schema.leads.priority), desc(schema.emails.createdAt))
    .limit(500);
  const generating = await db.$count(schema.emails, eq(schema.emails.status, "GENERATING"));

  const currentId = sp.email ?? queue[0]?.id;
  const email = currentId ? await db.query.emails.findFirst({ where: eq(schema.emails.id, currentId), with: { variants: true } }) : null;

  if (!email) {
    return (
      <>
        <AutoRefresh active={generating > 0} intervalMs={4000} />
        <PageHeader title="Review" description="Approve, edit or reject AI-written emails before they go anywhere." />
        <div className="card px-6 py-14 text-center">
          <p className="text-sm font-medium text-ink-900">{generating ? `Writing ${generating} email${generating === 1 ? "" : "s"}…` : "Nothing waiting for review"}</p>
          <p className="mt-1 text-sm text-ink-500">Emails appear here after an audit finishes and an email is written.</p>
          <Link href="/leads" className="btn-secondary mt-4">
            Go to leads
          </Link>
        </div>
      </>
    );
  }

  const lead = (await db.query.leads.findFirst({ where: eq(schema.leads.id, email.leadId) }))!;
  const audit = email.auditId ? await db.query.audits.findFirst({ where: eq(schema.audits.id, email.auditId) }) : null;
  const usedIds = [...new Set(email.variants.flatMap((v) => v.findingIds))];
  const used = usedIds.length ? await db.query.auditFindings.findMany({ where: and(inArray(schema.auditFindings.id, usedIds)), orderBy: asc(schema.auditFindings.sortOrder) }) : [];
  const settings = await getSettings();
  const idx = queue.findIndex((q) => q.id === email.id);
  const next = queue[idx + 1]?.id ?? (idx > 0 ? queue[0]?.id : undefined);
  const prev = idx > 0 ? queue[idx - 1]?.id : undefined;
  const variants = [...email.variants].sort((a, b) => a.label.localeCompare(b.label));

  return (
    <>
      <AutoRefresh active={generating > 0 && queue.length === 0} intervalMs={4000} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink-900">Review</h1>
          <p className="text-sm text-ink-500">
            {queue.length ? `${idx + 1 > 0 ? idx + 1 : "—"} of ${queue.length} waiting` : "Not in the queue"}
            {generating ? ` · ${generating} being written` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          {prev ? (
            <Link href={`/review?email=${prev}`} className="btn-secondary">
              ← Previous
            </Link>
          ) : null}
          {next && next !== email.id ? (
            <Link href={`/review?email=${next}`} className="btn-secondary">
              Next →
            </Link>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* LEFT: lead + why this email */}
        <div className="min-w-0 space-y-4">
          <section className="card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/leads/${lead.id}`} className="text-base font-semibold text-ink-900 hover:underline">
                {lead.companyName ?? lead.domain}
              </Link>
              <PriorityBadge priority={lead.priority} reason={lead.priorityReason} />
            </div>
            <p className="mt-1 text-sm text-ink-600">
              {lead.contactName ?? "No contact name"} · {lead.email}
            </p>
            <p className="text-sm text-ink-600">
              {lead.location ?? "No location"}
              {lead.industry ? ` · ${lead.industry}` : ""} ·{" "}
              <a href={lead.website ?? "#"} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-600 hover:underline">
                {lead.domain}
              </a>
            </p>
          </section>

          {audit ? (
            <section className="card p-4">
              <h2 className="text-sm font-semibold text-ink-900">Why this email was written</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-ink-500">Primary opportunity:</span> <ServiceBadge service={email.service} />
                {email.service !== audit.primaryService && audit.primaryService ? (
                  <span className="text-xs text-amber-700">(audit suggested {SERVICE_LABEL[audit.primaryService]})</span>
                ) : null}
                <Badge tone={audit.confidence === "HIGH" ? "green" : audit.confidence === "MEDIUM" ? "amber" : "red"}>{audit.confidence?.toLowerCase()} confidence</Badge>
              </div>
              <p className="mt-2 text-sm text-ink-700">{audit.recommendationReason}</p>
              {audit.scores ? (
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
                  <ScoreBar label="Overall" value={audit.overallScore} />
                  <ScoreBar label="Website" value={audit.scores.website} />
                  <ScoreBar label="SEO" value={audit.scores.seo} />
                  <ScoreBar label="GEO" value={audit.scores.geo} />
                  <ScoreBar label="Social ads" value={audit.scores.socialAds} />
                  <ScoreBar label="Automation" value={audit.scores.automation} />
                </div>
              ) : null}
            </section>
          ) : null}

          <section>
            <h2 className="mb-2 text-sm font-semibold text-ink-900">Evidence the email relies on</h2>
            <div className="space-y-2">
              {used.length ? used.map((f) => <FindingCard key={f.id} f={f} compact />) : <p className="text-sm text-ink-500">No linked findings.</p>}
            </div>
          </section>
        </div>

        {/* RIGHT: email editor */}
        <ReviewEditor
          key={`${email.id}-${email.updatedAt.getTime()}`}
          email={{
            id: email.id,
            leadId: email.leadId,
            status: email.status,
            subject: email.subject ?? "",
            body: email.body ?? "",
            selectedVariant: email.selectedVariant,
            editedByUser: email.editedByUser,
            personalizationScore: email.personalizationScore,
            accuracyScore: email.accuracyScore,
            spamRisk: email.spamRisk,
            issues: email.qualityIssues ?? [],
            note: email.note,
            service: email.service,
          }}
          variants={variants.map((v) => ({ label: v.label, style: v.style, subject: v.subject, personalizationScore: v.personalizationScore, accuracyScore: v.accuracyScore, spamRisk: v.spamRisk }))}
          finalPreviewSuffix={composeFinal("", settings).trim()}
          threshold={settings.minAccuracyToApprove}
          nextId={next && next !== email.id ? next : null}
        />
      </div>
    </>
  );
}
