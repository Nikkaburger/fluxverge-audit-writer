import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { AuditFinding, Lead, Service } from "@/db/schema";
import { getSettings, renderSignature } from "@/lib/settings";
import type { BrandSettings } from "@/lib/settings-schema";
import { logActivity } from "@/lib/activity";
import { reviewEmailQuality, writeEmails, type EmailBrief, type EvidenceItem } from "@/lib/ai/email-modules";
import { SERVICE_CATEGORIES } from "@/lib/audit/scoring";
import { SERVICE_LABEL } from "@/lib/services";
import { checkEmail } from "./checks";

export class EmailGenerationError extends Error {}

/** Build the evidence pack for the chosen service (strongest verified findings first). */
export function buildEvidence(findings: AuditFinding[], service: Service): EvidenceItem[] {
  const cats = SERVICE_CATEGORIES[service] as string[];
  const verified = findings.filter((f) => f.verified);
  const primary = verified.filter((f) => cats.includes(f.category));
  const others = verified.filter((f) => !cats.includes(f.category));
  return [...primary.slice(0, 4), ...others.slice(0, 1)].map((f, i) => ({
    ref: `F${i + 1}`,
    findingId: f.id,
    category: f.category,
    severity: f.severity,
    kind: f.kind,
    title: f.title,
    ownerImpact: f.ownerImpact,
    evidence: f.evidence,
    location: f.evidenceLocation,
    url: f.evidenceUrl,
    recommendation: f.recommendation,
  }));
}

export async function buildBrief(lead: Lead, opts: { campaignId?: string | null; instructions?: string | null; settings?: BrandSettings }) {
  if (!lead.auditId) throw new EmailGenerationError("Audit this lead before writing an email.");
  const audit = await db.query.audits.findFirst({ where: eq(schema.audits.id, lead.auditId) });
  if (!audit) throw new EmailGenerationError("Audit not found.");
  if (audit.status === "LIMITED") throw new EmailGenerationError(`Limited audit (${audit.limitedReason ?? "site could not be read"}). There isn't enough real evidence to personalise an email.`);
  if (audit.status !== "COMPLETED" || !audit.primaryService) throw new EmailGenerationError("The audit hasn't finished yet.");

  const settings = opts.settings ?? (await getSettings());
  const campaign = opts.campaignId ? await db.query.campaigns.findFirst({ where: eq(schema.campaigns.id, opts.campaignId) }) : null;
  if (campaign) {
    if (campaign.minScore != null && (audit.overallScore ?? 0) < campaign.minScore) {
      throw new EmailGenerationError(`Opportunity score ${audit.overallScore} is below this campaign's minimum (${campaign.minScore}).`);
    }
    if (campaign.service && audit.primaryService !== campaign.service && lead.serviceOverride !== campaign.service) {
      throw new EmailGenerationError(`Recommended service doesn't match this campaign (${SERVICE_LABEL[campaign.service]}).`);
    }
  }
  const service = lead.serviceOverride ?? campaign?.service ?? audit.primaryService;
  const findings = await db.query.auditFindings.findMany({ where: eq(schema.auditFindings.auditId, audit.id), orderBy: asc(schema.auditFindings.sortOrder) });
  const evidence = buildEvidence(findings, service);
  if (!evidence.length) throw new EmailGenerationError("No verified findings to base an email on.");

  const info = audit.businessInfo;
  const facts = [
    info?.mainServices.length ? `Services listed on the site: ${info.mainServices.join(", ")}` : null,
    info?.primaryOffer ? `Offer on the site: ${info.primaryOffer}` : null,
    info?.callsToAction.length ? `Buttons on the homepage: ${info.callsToAction.slice(0, 4).map((c) => `"${c}"`).join(", ")}` : null,
    info?.yearsInBusiness ? `Experience stated on the site: ${info.yearsInBusiness}` : null,
    info?.usp ? `How they describe themselves: ${info.usp}` : null,
    audit.crawl?.platform ? `Website built with ${audit.crawl.platform}` : null,
  ].filter((x): x is string => Boolean(x));

  const previous = await db
    .select({ subject: schema.emails.subject })
    .from(schema.emails)
    .where(and(eq(schema.emails.leadId, lead.id)));

  const brief: EmailBrief = {
    contactName: lead.contactName,
    companyName: lead.companyName ?? info?.companyName ?? null,
    location: lead.location,
    industry: lead.industry ?? info?.industry ?? null,
    website: lead.website ?? audit.url,
    businessFacts: facts,
    service,
    serviceReason: lead.serviceOverride && lead.serviceOverride !== audit.primaryService ? `Chosen by the reviewer (audit suggested ${SERVICE_LABEL[audit.primaryService]}).` : (audit.recommendationReason ?? ""),
    evidence,
    tone: campaign?.tone ?? settings.defaultTone,
    length: (campaign?.length ?? settings.defaultLength) as EmailBrief["length"],
    settings,
    previousSubjects: previous.map((p) => p.subject).filter((s): s is string => Boolean(s)),
    instructions: opts.instructions ?? null,
  };
  return { brief, audit, campaign };
}

function evidenceText(brief: EmailBrief) {
  return [brief.companyName, brief.location, brief.industry, ...brief.businessFacts, ...brief.evidence.map((e) => `${e.title} ${e.evidence} ${e.ownerImpact ?? ""}`), ...brief.settings.proofPoints].join("\n");
}

/** Score one subject/body with deterministic checks + the AI quality agent. */
export async function scoreEmail(subject: string, body: string, brief: EmailBrief, ctx: { leadId: string; auditId: string | null }) {
  const det = checkEmail({
    subject,
    body,
    contactName: brief.contactName,
    companyName: brief.companyName,
    location: brief.location,
    length: brief.length,
    includePricing: brief.settings.includePricing,
    agencyName: brief.settings.companyName,
    evidenceText: evidenceText(brief),
  });
  const ai = await reviewEmailQuality({ subject, body }, brief, { hints: det.personalizationHints, issues: det.issues }, ctx);
  const risk = [det.spamRisk, ai.spamRisk].includes("HIGH") ? "HIGH" : [det.spamRisk, ai.spamRisk].includes("MEDIUM") ? "MEDIUM" : "LOW";
  const unsupported = ai.unsupportedClaims.map((c) => `Unsupported claim: ${c}`);
  return {
    personalizationScore: Math.min(ai.personalizationScore, det.personalizationHints === 0 ? 40 : 100),
    accuracyScore: Math.min(ai.accuracyScore, det.accuracyCap, unsupported.length ? 60 : 100),
    spamRisk: risk as "LOW" | "MEDIUM" | "HIGH",
    issues: [
      ...new Set([
        ...unsupported,
        ...det.issues,
        ...ai.issues,
        ...(brief.settings.senderName ? [] : ["Sender name isn't set, so the signature says [Your name]. Add it in Settings."]),
      ]),
    ].slice(0, 12),
  };
}

/** Full body as it will be sent: body + opt-out line + signature (+ address). */
export function composeFinal(body: string, settings: BrandSettings): string {
  const parts = [body.trim()];
  if (settings.optOutLine) parts.push(settings.optOutLine);
  parts.push(renderSignature(settings));
  if (settings.physicalAddress) parts.push(settings.physicalAddress);
  return parts.join("\n\n");
}

/** Write 3 variants for a lead, quality-check each, pick the best, save for approval. */
export async function generateEmailForLead(leadId: string, opts: { campaignId?: string | null; instructions?: string | null } = {}) {
  const lead = await db.query.leads.findFirst({ where: eq(schema.leads.id, leadId) });
  if (!lead) throw new EmailGenerationError("Lead not found.");
  const { brief, audit, campaign } = await buildBrief(lead, opts);
  const ctx = { leadId: lead.id, auditId: audit.id };

  // Supersede earlier drafts that are still waiting.
  await db
    .update(schema.emails)
    .set({ status: "SKIPPED", note: "Replaced by a newer draft" })
    .where(and(eq(schema.emails.leadId, lead.id), inArray(schema.emails.status, ["AWAITING_APPROVAL", "GENERATING", "FAILED"])));

  const [email] = await db
    .insert(schema.emails)
    .values({ leadId: lead.id, auditId: audit.id, campaignId: campaign?.id ?? opts.campaignId ?? null, service: brief.service, status: "GENERATING" })
    .returning({ id: schema.emails.id });
  const emailId = email!.id;

  try {
    const out = await writeEmails(brief, ctx);
    const refToId = new Map(brief.evidence.map((e) => [e.ref, e.findingId]));
    const scored = [];
    for (const v of out.variants) {
      const q = await scoreEmail(v.subject, v.body, brief, ctx);
      scored.push({ v, q });
    }
    await db.insert(schema.emailVariants).values(
      scored.map(({ v, q }) => ({
        emailId,
        label: v.label,
        style: v.style,
        subject: v.subject,
        body: v.body,
        findingIds: v.evidenceRefs.map((r) => refToId.get(r)).filter((x): x is string => Boolean(x)),
        personalizationScore: q.personalizationScore,
        accuracyScore: q.accuracyScore,
        spamRisk: q.spamRisk,
        issues: q.issues,
      })),
    );
    const riskRank = { LOW: 0, MEDIUM: 1, HIGH: 2 } as const;
    const best = [...scored].sort(
      (a, b) => riskRank[a.q.spamRisk] - riskRank[b.q.spamRisk] || b.q.accuracyScore - a.q.accuracyScore || b.q.personalizationScore - a.q.personalizationScore,
    )[0]!;
    await db
      .update(schema.emails)
      .set({
        status: "AWAITING_APPROVAL",
        selectedVariant: best.v.label,
        subject: best.v.subject,
        body: best.v.body,
        personalizationScore: best.q.personalizationScore,
        accuracyScore: best.q.accuracyScore,
        spamRisk: best.q.spamRisk,
        qualityIssues: best.q.issues,
      })
      .where(eq(schema.emails.id, emailId));
    await db.update(schema.leads).set({ status: "AWAITING_APPROVAL" }).where(and(eq(schema.leads.id, lead.id), ne(schema.leads.status, "EXPORTED")));
    await logActivity(lead.id, "email_generated", `3 email variants written for ${SERVICE_LABEL[brief.service]} (best: ${best.v.label}, accuracy ${best.q.accuracyScore})`);
    return emailId;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.update(schema.emails).set({ status: "FAILED", error: message.slice(0, 500) }).where(eq(schema.emails.id, emailId));
    await logActivity(lead.id, "email_failed", `Email generation failed: ${message.slice(0, 200)}`);
    throw err;
  }
}
