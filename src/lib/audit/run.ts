import { and, desc, eq, gte, inArray, isNotNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getSettings } from "@/lib/settings";
import { logActivity } from "@/lib/activity";
import { aiProvider } from "@/lib/ai/provider";
import { analyzeSite, extractBusinessInfo } from "@/lib/ai/audit-modules";
import { SERVICE_LABEL } from "@/lib/services";
import { crawlSite, CrawlBlockedError } from "./crawl";
import { verifyQuote } from "./evidence";
import { runPageSpeed } from "./pagespeed";
import { ruleFindings, type DraftFinding, type LeadContext } from "./rules";
import { computePriority, computeScores, recommendService, SEVERITY_ORDER } from "./scoring";

/** Audit the lead's website (or reuse a recent audit of the same domain). Returns the audit id. */
export async function auditLead(leadId: string, opts: { force?: boolean } = {}): Promise<{ auditId: string; reused: boolean; limited: boolean }> {
  const lead = await db.query.leads.findFirst({ where: eq(schema.leads.id, leadId) });
  if (!lead) throw new Error(`Lead ${leadId} not found`);
  if (!lead.website || !lead.domain) throw new Error("Lead has no valid website");
  const settings = await getSettings();
  const siteKey = cacheKey(lead.website, lead.domain);

  // Cache: reuse a recent completed audit of the same site.
  if (!opts.force && settings.auditCacheDays > 0) {
    const since = new Date(Date.now() - settings.auditCacheDays * 864e5);
    const recent = await db.query.audits.findFirst({
      where: and(eq(schema.audits.domain, siteKey), gte(schema.audits.createdAt, since), inArray(schema.audits.status, ["COMPLETED", "LIMITED"])),
      orderBy: desc(schema.audits.createdAt),
    });
    if (recent) {
      await linkAuditToLead(lead.id, recent.id);
      const sibling = await db.query.leads.findFirst({ where: and(eq(schema.leads.auditId, recent.id), isNotNull(schema.leads.priority)) });
      if (sibling) {
        await db
          .update(schema.leads)
          .set({ priority: sibling.priority, priorityScore: sibling.priorityScore, priorityReason: sibling.priorityReason })
          .where(eq(schema.leads.id, lead.id));
      }
      await logActivity(lead.id, "audit_reused", `Reused audit of ${lead.domain} from ${recent.createdAt.toISOString().slice(0, 10)}`);
      return { auditId: recent.id, reused: true, limited: recent.status === "LIMITED" };
    }
  }

  const [audit] = await db
    .insert(schema.audits)
    .values({ domain: siteKey, url: lead.website, status: "RUNNING", stage: "Crawling website", aiMode: aiProvider().name })
    .returning({ id: schema.audits.id });
  const auditId = audit!.id;
  await db.update(schema.leads).set({ status: "AUDITING", auditId }).where(eq(schema.leads.id, lead.id));
  const stage = (s: string) => db.update(schema.audits).set({ stage: s }).where(eq(schema.audits.id, auditId));
  const ctx = { auditId, leadId: lead.id };
  const leadCtx: LeadContext = { companyName: lead.companyName, location: lead.location, industry: lead.industry };
  const log = logger.child(ctx);

  try {
    const e = env();
    const allowHosts = e.ENABLE_DEMO_SITES ? [new URL(e.APP_URL).host] : [];
    const isDemo = allowHosts.includes(new URL(lead.website).host);

    let crawl;
    try {
      crawl = await crawlSite(lead.website, {
        userAgent: e.CRAWL_USER_AGENT,
        timeoutMs: e.CRAWL_TIMEOUT_MS,
        maxPages: settings.maxPagesPerSite,
        delayMs: isDemo ? 20 : 700,
        allowHosts,
      });
    } catch (err) {
      if (err instanceof CrawlBlockedError) {
        await db
          .update(schema.audits)
          .set({ status: "LIMITED", stage: null, limitedReason: err.message, completedAt: new Date() })
          .where(eq(schema.audits.id, auditId));
        await db.update(schema.leads).set({ status: "AUDITED", priority: "LOW", priorityReason: "Limited audit: website could not be read" }).where(eq(schema.leads.id, lead.id));
        await logActivity(lead.id, "audit_limited", `Limited audit: ${err.message}`);
        return { auditId, reused: false, limited: true };
      }
      throw err;
    }
    await db.update(schema.audits).set({ crawl, pagesCrawled: crawl.pages.length }).where(eq(schema.audits.id, auditId));

    await stage("Measuring performance and extracting business info");
    const [psi, info] = await Promise.all([runPageSpeed(crawl.finalUrl), extractBusinessInfo(crawl, leadCtx, ctx)]);

    await stage("Running SEO, GEO and UX checks");
    const rules = ruleFindings(crawl, leadCtx, psi);

    await stage("Analysing opportunities with AI");
    const analysis = await analyzeSite(crawl, info, rules, leadCtx, ctx);

    // Anti-hallucination: keep AI findings only if their quote is really on the site.
    const aiFindings: DraftFinding[] = [];
    let dropped = 0;
    for (const f of analysis.findings) {
      const check = f.evidenceQuote ? verifyQuote(crawl, f.evidenceQuote, f.pageUrl) : { verified: false, url: null };
      if (!check.verified && (f.kind === "OBSERVED" || f.evidenceQuote)) {
        dropped++;
        continue;
      }
      aiFindings.push({
        category: f.category,
        severity: f.severity,
        kind: f.kind,
        title: f.title,
        ownerImpact: f.ownerImpact,
        evidence: f.evidenceQuote ? `${f.evidenceDescription} Quote: "${f.evidenceQuote}"` : f.evidenceDescription,
        evidenceUrl: check.url ?? f.pageUrl,
        evidenceLocation: f.evidenceLocation,
        recommendation: f.recommendation,
        confidence: check.verified ? Math.min(f.confidence, 0.95) : Math.min(f.confidence, 0.5),
        source: "ai",
        verified: check.verified,
      });
    }
    if (dropped) log.info({ dropped }, "dropped AI findings whose evidence wasn't on the site");

    await stage("Scoring and recommending a service");
    const all = [...rules, ...aiFindings].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.confidence - a.confidence);
    const scores = computeScores(all, info);
    const rec = recommendService(scores, all, info, { pagesCrawled: crawl.pages.length, limited: false });
    const prio = computePriority(scores, rec, info);

    await db.transaction(async (tx) => {
      await tx.delete(schema.auditFindings).where(eq(schema.auditFindings.auditId, auditId));
      if (all.length) {
        await tx.insert(schema.auditFindings).values(all.map((f, i) => ({ ...f, auditId, sortOrder: i })));
      }
      await tx
        .update(schema.audits)
        .set({
          status: "COMPLETED",
          stage: null,
          businessInfo: info,
          pagespeed: psi,
          scores,
          overallScore: scores.overall,
          primaryService: rec.primary,
          secondaryService: rec.secondary,
          recommendationReason: rec.reason,
          confidence: rec.confidence,
          summary: analysis.summary,
          completedAt: new Date(),
        })
        .where(eq(schema.audits.id, auditId));
    });
    await linkAuditToLead(lead.id, auditId);
    await db
      .update(schema.leads)
      .set({
        priority: prio.priority,
        priorityScore: prio.score,
        priorityReason: prio.reason,
        companyName: lead.companyName ?? info.companyName,
        industry: lead.industry ?? info.industry,
      })
      .where(eq(schema.leads.id, lead.id));
    await logActivity(lead.id, "audit_completed", `Audit completed: ${all.length} findings, opportunity score ${scores.overall}, recommended ${SERVICE_LABEL[rec.primary]}`);
    return { auditId, reused: false, limited: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.update(schema.audits).set({ status: "FAILED", stage: null, error: message.slice(0, 500) }).where(eq(schema.audits.id, auditId));
    await db.update(schema.leads).set({ status: "FAILED" }).where(eq(schema.leads.id, lead.id));
    await logActivity(lead.id, "audit_failed", `Audit failed: ${message.slice(0, 200)}`);
    throw err;
  }
}

/** Point the lead at this audit and mark it audited (unless it's already further along). */
async function linkAuditToLead(leadId: string, auditId: string) {
  await db
    .update(schema.leads)
    .set({ auditId, status: "AUDITED" })
    .where(and(eq(schema.leads.id, leadId), inArray(schema.leads.status, ["IMPORTED", "PENDING_AUDIT", "AUDITING", "AUDITED", "FAILED"])));
  await db.update(schema.leads).set({ auditId }).where(eq(schema.leads.id, leadId));
}

/** Cache key for a site: host without www, plus the path when the site lives under one (e.g. host.com/shop). */
export function cacheKey(website: string, domain: string): string {
  try {
    const path = new URL(website).pathname.replace(/\/+$/, "");
    return path && path !== "/" ? `${domain}${path}` : domain;
  } catch {
    return domain;
  }
}
