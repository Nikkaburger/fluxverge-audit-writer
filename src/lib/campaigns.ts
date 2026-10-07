import { and, eq, gte, ilike, inArray, isNull, notInArray, or, type SQL } from "drizzle-orm";
import { db, schema } from "@/lib/db";

/** Leads matching a campaign's filters, split into those ready for email and those needing an audit first. */
export async function matchCampaignLeads(campaignId: string) {
  const c = await db.query.campaigns.findFirst({ where: eq(schema.campaigns.id, campaignId) });
  if (!c) throw new Error("Campaign not found");
  const l = schema.leads;
  const a = schema.audits;
  const base: SQL[] = [notInArray(l.status, ["APPROVED", "EXPORTED", "REJECTED", "SKIPPED", "AWAITING_APPROVAL", "AUDITING", "PENDING_AUDIT"])];
  if (c.locationFilter) base.push(ilike(l.location, `%${esc(c.locationFilter)}%`));
  if (c.industryFilter) base.push(or(ilike(l.industry, `%${esc(c.industryFilter)}%`), ilike(l.companyName, `%${esc(c.industryFilter)}%`))!);

  const auditedConds: SQL[] = [...base, eq(a.status, "COMPLETED")];
  if (c.minScore != null) auditedConds.push(gte(a.overallScore, c.minScore));
  if (c.service) auditedConds.push(or(eq(a.primaryService, c.service), eq(l.serviceOverride, c.service))!);
  const audited = await db
    .select({ id: l.id })
    .from(l)
    .innerJoin(a, eq(a.id, l.auditId))
    .where(and(...auditedConds));

  // Not yet audited: audit first. The email step re-checks the score/service filters afterwards.
  const unaudited = await db
    .select({ id: l.id })
    .from(l)
    .where(and(...base, isNull(l.auditId), inArray(l.status, ["IMPORTED", "FAILED"])));
  return { audited: audited.map((r) => r.id), unaudited: unaudited.map((r) => r.id) };
}

const esc = (s: string) => s.replace(/[%_\\]/g, "\\$&");
