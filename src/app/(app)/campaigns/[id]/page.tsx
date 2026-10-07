import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { matchCampaignLeads } from "@/lib/campaigns";
import { SERVICE_LABEL } from "@/lib/services";
import { AutoRefresh } from "@/components/auto-refresh";
import { ActionButton } from "@/components/action-button";
import { Stat, timeAgo } from "@/components/ui";
import { ScorePill, ServiceBadge } from "@/components/badges";
import { runCampaignAction } from "../../actions";

export const metadata = { title: "Campaign" };

export default async function CampaignDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await db.query.campaigns.findFirst({ where: eq(schema.campaigns.id, id) });
  if (!c) notFound();
  const match = await matchCampaignLeads(id);
  const [n] = await db
    .select({
      generating: sql<number>`count(*) filter (where status = 'GENERATING')::int`,
      waiting: sql<number>`count(*) filter (where status = 'AWAITING_APPROVAL')::int`,
      approved: sql<number>`count(*) filter (where status = 'APPROVED')::int`,
      exported: sql<number>`count(*) filter (where status = 'EXPORTED')::int`,
      rejected: sql<number>`count(*) filter (where status in ('REJECTED','SKIPPED'))::int`,
    })
    .from(schema.emails)
    .where(eq(schema.emails.campaignId, id));
  const emails = await db
    .select({ e: schema.emails, company: schema.leads.companyName, domain: schema.leads.domain })
    .from(schema.emails)
    .innerJoin(schema.leads, eq(schema.leads.id, schema.emails.leadId))
    .where(eq(schema.emails.campaignId, id))
    .orderBy(desc(schema.emails.createdAt))
    .limit(200);
  const s = n ?? { generating: 0, waiting: 0, approved: 0, exported: 0, rejected: 0 };

  return (
    <>
      <AutoRefresh active={s.generating > 0} />
      <Link href="/campaigns" className="text-xs font-medium text-ink-500 hover:text-ink-900">
        ← Campaigns
      </Link>
      <div className="mt-1 mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink-900">{c.name}</h1>
          <p className="mt-1 text-sm text-ink-500">
            {c.service ? SERVICE_LABEL[c.service] : "Each lead's recommended service"}
            {c.minScore != null ? ` · score ≥ ${c.minScore}` : ""}
            {c.locationFilter ? ` · location: ${c.locationFilter}` : ""}
            {c.industryFilter ? ` · industry: ${c.industryFilter}` : ""} · {c.tone.toLowerCase()}, {c.length.toLowerCase()}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ActionButton
            action={runCampaignAction.bind(null, id)}
            className="btn-primary"
            confirm={`Write emails for ${match.audited.length} audited lead(s)${match.unaudited.length ? ` and audit ${match.unaudited.length} more first` : ""}? Nothing is sent. Every email waits for your approval.`}
            done="Queued"
          >
            Write emails ({match.audited.length + match.unaudited.length})
          </ActionButton>
          {s.approved ? (
            <a href={`/api/emails/export?campaign=${id}`} className="btn-secondary">
              Export {s.approved} approved
            </a>
          ) : null}
          {s.exported ? (
            <a href={`/api/emails/export?campaign=${id}&include=exported&mark=0`} className="btn-ghost">
              Re-download exported
            </a>
          ) : null}
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Matching leads" value={match.audited.length + match.unaudited.length} sub={`${match.unaudited.length} need an audit first`} />
        <Stat label="Waiting for review" value={s.waiting} sub={s.generating ? `${s.generating} being written` : undefined} />
        <Stat label="Approved" value={s.approved} />
        <Stat label="Exported" value={s.exported} />
        <Stat label="Rejected / skipped" value={s.rejected} />
      </div>
      {s.waiting ? (
        <Link href="/review" className="btn-primary mb-6">
          Review {s.waiting} email{s.waiting === 1 ? "" : "s"}
        </Link>
      ) : null}

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-ink-200 text-left text-xs font-medium text-ink-500">
              <th className="px-4 py-2.5">Lead</th>
              <th className="px-4 py-2.5">Subject</th>
              <th className="px-4 py-2.5">Service</th>
              <th className="px-4 py-2.5 text-center">Pers.</th>
              <th className="px-4 py-2.5 text-center">Acc.</th>
              <th className="px-4 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {emails.length ? (
              emails.map(({ e, company, domain }) => (
                <tr key={e.id}>
                  <td className="px-4 py-2.5">
                    <Link href={`/leads/${e.leadId}`} className="font-medium text-ink-900 hover:underline">
                      {company ?? domain}
                    </Link>
                  </td>
                  <td className="max-w-[320px] truncate px-4 py-2.5 text-ink-700">{e.subject ?? (e.error ? <span className="text-rose-700">{e.error}</span> : "…")}</td>
                  <td className="px-4 py-2.5">
                    <ServiceBadge service={e.service} />
                  </td>
                  <td className="px-4 py-2.5 text-center">
                    <ScorePill value={e.personalizationScore} invert />
                  </td>
                  <td className="px-4 py-2.5 text-center">
                    <ScorePill value={e.accuracyScore} invert />
                  </td>
                  <td className="px-4 py-2.5 text-xs text-ink-600">
                    {e.status === "AWAITING_APPROVAL" ? (
                      <Link href={`/review?email=${e.id}`} className="font-medium text-amber-700 hover:underline">
                        Needs review
                      </Link>
                    ) : (
                      e.status.toLowerCase().replace("_", " ")
                    )}{" "}
                    · {timeAgo(e.createdAt)}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-ink-500">
                  No emails yet. Press “Write emails” to start.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
