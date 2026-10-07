import { z } from "zod/v4";
import { CATEGORIES } from "@/db/schema";
import type { DraftFinding, LeadContext } from "@/lib/audit/rules";
import { crawlDigest } from "@/lib/audit/evidence";
import type { BusinessInfo, CrawlSummary } from "@/lib/audit/types";
import { aiProvider } from "./provider";
import { ANTI_HALLUCINATION, HOUSE_STYLE } from "./style";

const nullStr = z.string().max(300).nullable();

// ---------------------------------------------------------------------------
// 1. Business Intelligence Extractor
// ---------------------------------------------------------------------------
export const BusinessInfoSchema = z.object({
  companyName: nullStr,
  industry: nullStr,
  mainServices: z.array(z.string().max(80)).max(10),
  location: nullStr,
  serviceAreas: z.array(z.string().max(60)).max(15),
  targetCustomers: nullStr,
  primaryOffer: nullStr,
  usp: nullStr,
  pricingInfo: nullStr,
  callsToAction: z.array(z.string().max(60)).max(8),
  contactMethods: z.array(z.string().max(40)).max(8),
  phone: z.string().max(40).nullable(),
  email: z.string().max(120).nullable(),
  testimonialsPresent: z.boolean(),
  certificationsOrAwards: z.array(z.string().max(120)).max(8),
  yearsInBusiness: z.string().max(60).nullable(),
  teamInfo: nullStr,
  highValueService: z.boolean().describe("true if the main service typically sells for $1,000+ per customer or has high lifetime value (e.g. remodeling, roofing, legal, dental implants, HVAC install, med spa)"),
}) satisfies z.ZodType<BusinessInfo>;

const HIGH_VALUE = /remodel|renovat|roof|hvac|air condition|solar|pool|kitchen|bathroom|foundation|siding|window|flooring|construction|contractor|landscap|attorney|lawyer|law firm|injury|dental implant|orthodont|cosmetic|plastic surg|med ?spa|real estate|realtor|mortgage|wedding|interior design|custom home|insurance|financial advis|accounting|cpa|chiropract|physiotherap|veterinar/i;

export async function extractBusinessInfo(crawl: CrawlSummary, lead: LeadContext, ctx: { auditId: string; leadId: string }): Promise<BusinessInfo> {
  return aiProvider().json({
    module: "business_intel",
    tier: "fast",
    toolName: "save_business_info",
    toolDescription: "Save facts about the business extracted from its website.",
    schema: BusinessInfoSchema,
    maxTokens: 1500,
    temperature: 0,
    ctx,
    system: `You extract facts about a business from its website content for a sales researcher.
${ANTI_HALLUCINATION}
- Use null or [] when the site does not say. Do not infer years in business, awards or prices that aren't written.
- Keep each value short (a phrase, not a paragraph).`,
    input: `Lead details from our spreadsheet (may be incomplete): company=${lead.companyName ?? "unknown"}, location=${lead.location ?? "unknown"}, industry=${lead.industry ?? "unknown"}

WEBSITE CONTENT:
${crawlDigest(crawl, { homeChars: 3000, pageChars: 1500 })}`,
    mock: () => mockBusinessInfo(crawl, lead),
  });
}

export function mockBusinessInfo(crawl: CrawlSummary, lead: LeadContext): BusinessInfo {
  const home = crawl.pages[0]!;
  const fromTitle = home.title?.split(/\s[|\-–:]\s/)[0]?.trim() ?? null;
  const services = [
    ...new Set(
      crawl.pages
        .filter((p) => p.type === "services")
        .flatMap((p) => [...p.h1, ...p.h2])
        .concat(home.h2)
        .filter((h) => h.length > 3 && h.length < 60 && !/\?|contact|about|why|testimon|review|call|faq/i.test(h)),
    ),
  ].slice(0, 6);
  const all = crawl.pages.map((p) => p.text).join(" ");
  const phone = all.match(/\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/)?.[0] ?? null;
  const email = all.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0] ?? null;
  const years = all.match(/(since \d{4}|\d{1,3}\+? years (of experience|in business|serving))/i)?.[0] ?? null;
  const industry = lead.industry ?? home.h1[0] ?? null;
  return {
    companyName: lead.companyName ?? fromTitle,
    industry,
    mainServices: services,
    location: lead.location,
    serviceAreas: [],
    targetCustomers: null,
    primaryOffer: all.match(/free (estimate|quote|inspection|consultation)[^.]{0,40}/i)?.[0] ?? null,
    usp: null,
    pricingInfo: null,
    callsToAction: home.ctas.slice(0, 5),
    contactMethods: [phone ? "phone" : null, crawl.pages.some((p) => p.forms.length) ? "form" : null, email ? "email" : null].filter((x): x is string => Boolean(x)),
    phone,
    email,
    testimonialsPresent: crawl.signals.testimonials,
    certificationsOrAwards: [],
    yearsInBusiness: years,
    teamInfo: null,
    highValueService: HIGH_VALUE.test(`${industry ?? ""} ${services.join(" ")} ${home.title ?? ""}`),
  };
}

// ---------------------------------------------------------------------------
// 2. Website Analyzer (UX, SEO, GEO, Social Ads, Automation, Email, Brand)
// ---------------------------------------------------------------------------
const AiFindingSchema = z.object({
  category: z.enum(CATEGORIES),
  severity: z.enum(["CRITICAL", "HIGH", "MEDIUM", "MINOR"]),
  kind: z.enum(["OBSERVED", "OPPORTUNITY"]),
  title: z.string().min(5).max(110).describe("Short plain-language title, written for the owner"),
  ownerImpact: z.string().max(300).describe("What this costs the owner, in plain words, no invented numbers"),
  evidenceQuote: z
    .string()
    .max(240)
    .nullable()
    .describe("EXACT text copied from the website content that proves this (verbatim, a short sentence or phrase). null only for OPPORTUNITY findings based on something being absent."),
  evidenceDescription: z.string().max(300).describe("What you saw and where, e.g. 'The homepage mentions storm damage repair but there is no page for it'"),
  pageUrl: z.string().max(500).nullable(),
  evidenceLocation: z.string().max(80).nullable().describe("e.g. 'Homepage hero', 'Services page', 'Navigation'"),
  recommendation: z.string().max(300),
  confidence: z.number().min(0).max(1),
});

const AnalyzerSchema = z.object({
  findings: z.array(AiFindingSchema).max(10),
  summary: z.string().max(600).describe("2-3 sentence plain summary of the biggest opportunity for this business"),
});
export type AnalyzerOutput = z.infer<typeof AnalyzerSchema>;

export async function analyzeSite(
  crawl: CrawlSummary,
  info: BusinessInfo,
  ruleFindings: DraftFinding[],
  lead: LeadContext,
  ctx: { auditId: string; leadId: string },
): Promise<AnalyzerOutput> {
  const known = ruleFindings.map((f) => `- [${f.category}/${f.severity}] ${f.title}`).join("\n");
  return aiProvider().json({
    module: "site_analyzer",
    tier: "smart",
    toolName: "save_audit_findings",
    toolDescription: "Save additional evidence-backed audit findings and a short summary.",
    schema: AnalyzerSchema,
    maxTokens: 3500,
    temperature: 0.2,
    ctx,
    system: `You are a senior digital marketing strategist at Fluxverge auditing a local business website to find real, specific sales opportunities.

Automated checks have already found the technical issues listed by the user. DO NOT repeat them. Add what only a careful human reviewer would notice from the content, for example:
- UX/conversion: confusing or generic messaging, buried or vague offer, weak trust on key pages, a poor path from interest to enquiry, important services mentioned but not explained.
- SEO: high-intent services or locations mentioned but with no dedicated page, service pages that are thin or generic, content gaps versus what customers search.
- GEO (AI search visibility): unclear "who/what/where" entity information, no direct answers to the questions customers ask, weak expertise signals.
- SOCIAL_ADS: a high-value service or strong offer that would suit a lead-generation funnel, but the site sends visitors to a generic page.
- AUTOMATION: repetitive enquiries (quotes, bookings, FAQs) handled manually.
- EMAIL: lead capture with no follow-up path.
- BRAND: inconsistent naming, unclear positioning, no clear difference from competitors.

Rank by what most hides the business from customers first, then what makes visitors leave, then what stops them acting.

${ANTI_HALLUCINATION}
- Every OBSERVED finding MUST include evidenceQuote: text copied EXACTLY from the website content below (we verify it automatically and discard findings whose quote isn't on the site).
- You cannot see images, colours or layout. Do not comment on visual design.
- Return at most 8 findings. Quality over quantity. Return fewer if the site is genuinely strong.

${HOUSE_STYLE}`,
    input: `BUSINESS: ${info.companyName ?? lead.companyName ?? "unknown"} | industry: ${info.industry ?? lead.industry ?? "unknown"} | location: ${lead.location ?? info.location ?? "unknown"}
Main services: ${info.mainServices.join(", ") || "unknown"} | high-value: ${info.highValueService}

ALREADY FOUND BY AUTOMATED CHECKS (do not repeat):
${known || "(none)"}

WEBSITE CONTENT:
${crawlDigest(crawl)}`,
    mock: () => mockAnalyze(crawl, info, ruleFindings, lead),
  });
}

/** Offline heuristic analyzer so the full pipeline works without an API key. */
export function mockAnalyze(crawl: CrawlSummary, info: BusinessInfo, rules: DraftFinding[], lead: LeadContext): AnalyzerOutput {
  const findings: AnalyzerOutput["findings"] = [];
  const home = crawl.pages[0]!;
  const sentences = home.text.split(/(?<=[.!?])\s+/);
  const pagePaths = crawl.pages.map((p) => p.path.toLowerCase()).join(" ");
  const KEY_SERVICES = /(storm damage|emergency|roof replacement|roof repair|implants?|invisalign|teeth whitening|kitchen remodel\w*|bathroom remodel\w*|water heater|drain cleaning|ac repair|furnace|personal injury|estate planning|catering|wedding cakes?)/i;
  for (const s of sentences) {
    const m = s.match(KEY_SERVICES);
    if (!m) continue;
    const slug = m[1]!.toLowerCase().split(" ")[0]!;
    if (pagePaths.includes(slug)) continue;
    findings.push({
      category: "SEO",
      severity: "HIGH",
      kind: "OPPORTUNITY",
      title: `"${capitalize(m[1]!)}" is mentioned but has no page of its own`,
      ownerImpact: `People searching specifically for ${m[1]!.toLowerCase()}${lead.location ? ` in ${lead.location.split(",")[0]}` : ""} have no focused page to land on.`,
      evidenceQuote: s.trim().slice(0, 200),
      evidenceDescription: `The homepage mentions ${m[1]!.toLowerCase()}, but none of the pages checked is dedicated to it.`,
      pageUrl: home.url,
      evidenceLocation: "Homepage text",
      recommendation: `Create a dedicated ${m[1]!.toLowerCase()} page with the city in the title, clear pricing guidance and FAQs.`,
      confidence: 0.75,
    });
    break;
  }
  const contactCta = home.ctas.find((c) => /contact|get in touch|quote|estimate/i.test(c));
  if (info.highValueService && contactCta && !crawl.signals.metaPixel) {
    findings.push({
      category: "SOCIAL_ADS",
      severity: "HIGH",
      kind: "OPPORTUNITY",
      title: "High-value service with a generic enquiry path",
      ownerImpact: "Visitors interested in a big-ticket job are sent to a general contact step, and there's no way to bring back the ones who leave.",
      evidenceQuote: contactCta,
      evidenceDescription: `The main homepage action is "${contactCta}" and there is no dedicated landing page or retargeting pixel.`,
      pageUrl: home.url,
      evidenceLocation: "Homepage buttons",
      recommendation: "A focused landing page with one offer, paired with a Meta Ads lead campaign and retargeting.",
      confidence: 0.7,
    });
  }
  const top = rules[0];
  return {
    findings,
    summary: top
      ? `The biggest gap is ${top.title.toLowerCase()}. ${findings[0] ? `There is also a clear opportunity: ${findings[0].title.toLowerCase()}.` : ""}`.trim()
      : "The site covers the basics well. Opportunities are smaller and mostly about growth rather than fixes.",
  };
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
