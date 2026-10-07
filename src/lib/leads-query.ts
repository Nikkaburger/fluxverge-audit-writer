import { and, desc, eq, gte, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { LEAD_STATUSES, SERVICES, type LeadStatus, type Service } from "@/db/schema";

export interface LeadFilters {
  q?: string;
  status?: LeadStatus;
  service?: Service;
  priority?: "HOT" | "WARM" | "LOW";
  minScore?: number;
  importId?: string;
  location?: string;
  industry?: string;
  campaignId?: string;
}

export function parseLeadFilters(sp: Record<string, string | undefined>): LeadFilters {
  const pick = <T extends string>(v: string | undefined, allowed: readonly T[]) => (v && (allowed as readonly string[]).includes(v) ? (v as T) : undefined);
  const min = Number(sp.minScore);
  return {
    q: sp.q?.slice(0, 100) || undefined,
    status: pick(sp.status, LEAD_STATUSES),
    service: pick(sp.service, SERVICES),
    priority: pick(sp.priority, ["HOT", "WARM", "LOW"] as const),
    minScore: Number.isFinite(min) && min > 0 ? Math.min(min, 100) : undefined,
    importId: sp.import || undefined,
    location: sp.location?.slice(0, 100) || undefined,
    industry: sp.industry?.slice(0, 100) || undefined,
    campaignId: sp.campaign || undefined,
  };
}

const esc = (s: string) => `%${s.replace(/[%_\\]/g, "\\$&")}%`;

export async function listLeads(f: LeadFilters, limit = 500) {
  const l = schema.leads;
  const a = schema.audits;
  const conds: SQL[] = [];
  if (f.q) conds.push(or(ilike(l.contactName, esc(f.q)), ilike(l.companyName, esc(f.q)), ilike(l.email, esc(f.q)), ilike(l.domain, esc(f.q)))!);
  if (f.status) conds.push(eq(l.status, f.status));
  if (f.service) conds.push(or(eq(l.serviceOverride, f.service), and(sql`${l.serviceOverride} is null`, eq(a.primaryService, f.service)))!);
  if (f.priority) conds.push(eq(l.priority, f.priority));
  if (f.minScore) conds.push(gte(a.overallScore, f.minScore));
  if (f.importId) conds.push(eq(l.importId, f.importId));
  if (f.location) conds.push(ilike(l.location, esc(f.location)));
  if (f.industry) conds.push(ilike(l.industry, esc(f.industry)));
  if (f.campaignId) conds.push(inArray(l.id, db.select({ id: schema.emails.leadId }).from(schema.emails).where(eq(schema.emails.campaignId, f.campaignId))));

  const latestEmail = db
    .select({
      leadId: schema.emails.leadId,
      personalization: sql<number | null>`(array_agg(${schema.emails.personalizationScore} order by ${schema.emails.createdAt} desc))[1]`.as("personalization"),
      accuracy: sql<number | null>`(array_agg(${schema.emails.accuracyScore} order by ${schema.emails.createdAt} desc))[1]`.as("accuracy"),
      emailStatus: sql<string | null>`(array_agg(${schema.emails.status} order by ${schema.emails.createdAt} desc))[1]`.as("email_status"),
    })
    .from(schema.emails)
    .groupBy(schema.emails.leadId)
    .as("le");

  return db
    .select({
      id: l.id,
      contactName: l.contactName,
      companyName: l.companyName,
      email: l.email,
      website: l.website,
      domain: l.domain,
      location: l.location,
      industry: l.industry,
      status: l.status,
      priority: l.priority,
      priorityReason: l.priorityReason,
      serviceOverride: l.serviceOverride,
      issues: l.issues,
      auditStatus: a.status,
      overallScore: a.overallScore,
      primaryService: a.primaryService,
      personalization: latestEmail.personalization,
      accuracy: latestEmail.accuracy,
      emailStatus: latestEmail.emailStatus,
      createdAt: l.createdAt,
    })
    .from(l)
    .leftJoin(a, eq(a.id, l.auditId))
    .leftJoin(latestEmail, eq(latestEmail.leadId, l.id))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(sql`case ${l.priority} when 'HOT' then 0 when 'WARM' then 1 when 'LOW' then 2 else 3 end`, desc(a.overallScore), desc(l.createdAt))
    .limit(limit);
}

export type LeadListRow = Awaited<ReturnType<typeof listLeads>>[number];
