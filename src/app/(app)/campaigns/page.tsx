import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { PageHeader, timeAgo } from "@/components/ui";
import { ServiceBadge } from "@/components/badges";
import { NewCampaignForm } from "./new-campaign-form";

export const metadata = { title: "Campaigns" };

export default async function CampaignsPage() {
  const rows = await db
    .select({
      c: schema.campaigns,
      emails: sql<number>`(select count(*)::int from emails e where e.campaign_id = ${schema.campaigns.id} and e.status <> 'SKIPPED')`,
      approved: sql<number>`(select count(*)::int from emails e where e.campaign_id = ${schema.campaigns.id} and e.status in ('APPROVED','EXPORTED'))`,
    })
    .from(schema.campaigns)
    .orderBy(desc(schema.campaigns.createdAt));
  const settings = await getSettings();
  return (
    <>
      <PageHeader title="Campaigns" description="Group leads by filters, choose the tone, and write emails for all of them." />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-ink-200 text-left text-xs font-medium text-ink-500">
                <th className="px-4 py-2.5">Campaign</th>
                <th className="px-4 py-2.5">Filters</th>
                <th className="px-4 py-2.5 text-right">Emails</th>
                <th className="px-4 py-2.5 text-right">Approved</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {rows.length ? (
                rows.map(({ c, emails, approved }) => (
                  <tr key={c.id} className="hover:bg-ink-50/60">
                    <td className="px-4 py-2.5">
                      <Link href={`/campaigns/${c.id}`} className="font-medium text-ink-900 hover:underline">
                        {c.name}
                      </Link>
                      <div className="text-xs text-ink-500">
                        {c.tone.toLowerCase()} · {c.length.toLowerCase()} · {timeAgo(c.createdAt)}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-ink-600">
                      <div className="flex flex-wrap items-center gap-1">
                        {c.service ? <ServiceBadge service={c.service} /> : null}
                        {c.minScore != null ? <span>score ≥ {c.minScore}</span> : null}
                        {c.locationFilter ? <span>· {c.locationFilter}</span> : null}
                        {c.industryFilter ? <span>· {c.industryFilter}</span> : null}
                        {!c.service && c.minScore == null && !c.locationFilter && !c.industryFilter ? <span>All leads</span> : null}
                      </div>
                    </td>
                    <td className="tabular px-4 py-2.5 text-right">{emails}</td>
                    <td className="tabular px-4 py-2.5 text-right">{approved}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-ink-500">
                    No campaigns yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="card p-5">
          <h2 className="mb-3 text-sm font-semibold text-ink-900">New campaign</h2>
          <NewCampaignForm defaultTone={settings.defaultTone} defaultLength={settings.defaultLength} />
        </div>
      </div>
    </>
  );
}
