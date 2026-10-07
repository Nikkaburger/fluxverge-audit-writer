import { z } from "zod/v4";
import type { Service } from "@/db/schema";
import type { BrandSettings } from "@/lib/settings-schema";
import { SERVICE_LABEL } from "@/lib/services";
import { aiProvider } from "./provider";
import { ANTI_HALLUCINATION, HOUSE_STYLE } from "./style";

export interface EvidenceItem {
  ref: string; // F1, F2...
  findingId: string;
  category: string;
  severity: string;
  kind: string;
  title: string;
  ownerImpact: string | null;
  evidence: string;
  location: string | null;
  url: string | null;
  recommendation: string | null;
}

export interface EmailBrief {
  contactName: string | null;
  companyName: string | null;
  location: string | null;
  industry: string | null;
  website: string;
  businessFacts: string[]; // verified facts from the site (services, offer, CTA text...)
  service: Service;
  serviceReason: string;
  evidence: EvidenceItem[]; // strongest first, for the chosen service
  tone: string;
  length: "SHORT" | "MEDIUM" | "LONG";
  settings: BrandSettings;
  previousSubjects?: string[];
  instructions?: string | null;
}

const VariantSchema = z.object({
  label: z.enum(["A", "B", "C"]),
  style: z.enum(["direct", "consultative", "curiosity"]),
  subject: z.string().min(3).max(80),
  body: z.string().min(40).max(2000).describe("Greeting + body + CTA. NO signature, NO sign-off name, NO opt-out line (added automatically)."),
  evidenceRefs: z.array(z.string().max(5)).max(4).describe("Which evidence refs (F1, F2...) the email relies on"),
});
const WriterSchema = z.object({ variants: z.array(VariantSchema).length(3) });
export type WriterOutput = z.infer<typeof WriterSchema>;

const LENGTH_GUIDE = { SHORT: "60-110 words", MEDIUM: "110-170 words", LONG: "170-250 words" } as const;

export function briefToPrompt(b: EmailBrief): string {
  const ev = b.evidence
    .map((e) => `${e.ref} [${e.category}, ${e.severity}, ${e.kind}] ${e.title}\n   Seen: ${e.evidence}${e.location ? `\n   Where: ${e.location}` : ""}${e.url ? ` (${e.url})` : ""}\n   Why it matters: ${e.ownerImpact ?? "-"}\n   Fix: ${e.recommendation ?? "-"}`)
    .join("\n");
  return `PROSPECT
- Contact name: ${b.contactName ?? `(unknown, so use a neutral greeting such as 'Hi there' or 'Hi ${b.companyName ?? "there"} team'; never invent a name)`}
- Company: ${b.companyName ?? "(unknown, refer to 'your business')"}
- Location: ${b.location ?? "(unknown, don't mention a city)"}
- Industry: ${b.industry ?? "(unknown)"}
- Website: ${b.website}

VERIFIED FACTS FROM THEIR WEBSITE
${b.businessFacts.map((f) => `- ${f}`).join("\n") || "- (none)"}

SERVICE TO PITCH: ${SERVICE_LABEL[b.service]}
Why: ${b.serviceReason}

EVIDENCE (use 1, at most 2; F1 is strongest)
${ev || "(none)"}

SENDER: ${b.settings.senderName || "(sender)"} at ${b.settings.companyName}
${b.settings.proofPoints.length ? `PROOF POINTS YOU MAY MENTION (only these, word for word facts):\n${b.settings.proofPoints.map((p) => `- ${p}`).join("\n")}` : "PROOF POINTS: none. Do not claim any results, client numbers or case studies."}
PRICING: ${b.settings.includePricing ? `You may say: "${b.settings.pricingStatement}"` : "Do not mention prices or pricing."}
TONE: ${b.tone.toLowerCase()} | LENGTH: ${LENGTH_GUIDE[b.length]} each
${b.previousSubjects?.length ? `Avoid these previous subject lines: ${b.previousSubjects.join(" | ")}` : ""}
${b.instructions ? `EXTRA INSTRUCTIONS FROM THE REVIEWER: ${b.instructions}` : ""}`.trim();
}

export async function writeEmails(brief: EmailBrief, ctx: { leadId: string; auditId: string | null }): Promise<WriterOutput> {
  return aiProvider().json({
    module: "email_writer",
    tier: "smart",
    toolName: "save_email_variants",
    toolDescription: "Save three cold email variants.",
    schema: WriterSchema,
    maxTokens: 2500,
    temperature: 0.7,
    ctx,
    system: `You write cold emails for ${brief.settings.companyName}, a digital marketing agency, as if a strategist personally reviewed the prospect's website. The email is the output of a real audit: one prospect, one problem, one opportunity, one relevant ${brief.settings.companyName} service.

Write THREE variants:
- A (direct): short and to the point.
- B (consultative): explains why the issue matters, helpful and expert.
- C (curiosity): opens with the observation in a way that makes them want to know more.

EVERY variant must:
- Open (first sentence after the greeting) with a specific, real observation from the evidence, ideally naming the page or the exact wording seen. This proves someone actually looked.
- Explain in one or two sentences why it could matter to them, in plain words.
- Introduce ${brief.settings.companyName} naturally, once, tied to that one service. Never list all the agency's services.
- End with a low-pressure question CTA, e.g. "Want me to send over the 3 things I'd fix first?" or "If useful, I can send the quick audit I put together." Do not push for a meeting.
- Subject: specific, lowercase-friendly, no clickbait, under 50 characters. Examples: "Quick idea for ABC Roofing", "Noticed this on your website", "ABC Roofing's local search opportunity".

NEVER: generic compliments, flattery, "I hope this finds you well", "we are a leading agency", fake familiarity, fear tactics, overpromising, invented results, invented names, links.

${ANTI_HALLUCINATION}
- Every factual claim about their business must come from the evidence or verified facts. If you mention a quote from their site, copy it exactly.

${HOUSE_STYLE}`,
    input: briefToPrompt(brief),
    mock: () => mockWriteEmails(brief),
  });
}

// ---------------------------------------------------------------------------
// Email Quality Agent
// ---------------------------------------------------------------------------
const QualitySchema = z.object({
  personalizationScore: z.number().int().min(0).max(100),
  accuracyScore: z.number().int().min(0).max(100).describe("100 = every factual claim is supported by the evidence; deduct heavily for any unsupported claim"),
  spamRisk: z.enum(["LOW", "MEDIUM", "HIGH"]),
  unsupportedClaims: z.array(z.string().max(200)).max(10),
  issues: z.array(z.string().max(200)).max(10),
});
export type QualityOutput = z.infer<typeof QualitySchema>;

export async function reviewEmailQuality(
  email: { subject: string; body: string },
  brief: EmailBrief,
  heuristic: { hints: number; issues: string[] },
  ctx: { leadId: string; auditId: string | null },
): Promise<QualityOutput> {
  return aiProvider().json({
    module: "email_quality",
    tier: "fast",
    toolName: "save_quality_review",
    toolDescription: "Save the quality review of a cold email.",
    schema: QualitySchema,
    maxTokens: 800,
    temperature: 0,
    ctx,
    system: `You are a strict reviewer checking a cold email before a human approves it. Check:
1. Is every factual claim about the prospect supported by the EVIDENCE / FACTS / PROSPECT data? List any that aren't in unsupportedClaims.
2. Are the company name, person's name and location correct (match the prospect data exactly)?
3. Is the pitched service relevant to the evidence?
4. Does it sound like a human who looked at the site (specific), not a template?
5. Is it short, clear, low-pressure, with a clear question CTA, mentioning the agency naturally once?
6. Any spammy, salesy, fear-based or overpromising language?
Scores: personalizationScore (how specific to this business), accuracyScore (100 only if every claim is supported). Be strict and concise.`,
    input: `${briefToPrompt(brief)}\n\nEMAIL TO REVIEW\nSubject: ${email.subject}\n\n${email.body}`,
    mock: () => ({
      personalizationScore: Math.min(95, 45 + heuristic.hints * 15),
      accuracyScore: 92,
      spamRisk: "LOW",
      unsupportedClaims: [],
      issues: [],
    }),
  });
}

// ---------------------------------------------------------------------------
// Mock writer (no API key): builds real, evidence-based emails from templates.
// ---------------------------------------------------------------------------
export function mockWriteEmails(b: EmailBrief): WriterOutput {
  const first = b.contactName?.trim().split(/\s+/)[0];
  const hi = first ? `Hi ${first},` : `Hi ${b.companyName ? `${b.companyName} team` : "there"},`;
  const company = b.companyName ?? "your business";
  const city = b.location?.split(",")[0]?.trim();
  const e1 = b.evidence[0];
  const e2 = b.evidence[1];
  const agency = b.settings.companyName;
  const service = SERVICE_LABEL[b.service];
  const obs = e1 ? lowerFirst(e1.title) : "a few things on your website";
  const why = e1?.ownerImpact ?? "It could be making it harder for new customers to find and contact you.";
  const where = e1?.location ? ` (${e1.location.toLowerCase()})` : "";
  const refs = [e1?.ref, e2?.ref].filter((x): x is string => Boolean(x));

  return {
    variants: [
      {
        label: "A",
        style: "direct",
        subject: `Quick idea for ${company}`.slice(0, 60),
        body: `${hi}\n\nI was looking through ${company}'s website and noticed ${obs}${where}.\n\n${why}\n\nThis is the kind of ${service.toLowerCase()} work we do at ${agency}. Want me to send over the 3 things I'd fix first?`,
        evidenceRefs: refs.slice(0, 1),
      },
      {
        label: "B",
        style: "consultative",
        subject: (b.service === "SEO_GEO" && city ? `${company}'s ${city} search opportunity` : SUBJECT_B[b.service](company)).slice(0, 60),
        body: `${hi}\n\nI spent a few minutes on ${company}'s site${city ? ` while looking at ${b.industry ? b.industry.toLowerCase() : "local businesses"} in ${city}` : ""}. One thing stood out: ${obs}.\n\n${why}${e2 ? ` I also noticed ${lowerFirst(e2.title)}.` : ""}\n\nAt ${agency} we help businesses fix exactly this through ${service.toLowerCase()}. Would it help if I sent over the short audit I put together?`,
        evidenceRefs: refs,
      },
      {
        label: "C",
        style: "curiosity",
        subject: "Noticed this on your website",
        body: `${hi}\n\nSomething on ${company}'s website caught my eye: ${obs}.\n\nIt's an easy thing to miss, and it's usually one of the first places new customers slip away.\n\nI'm with ${agency}, and I jotted down a couple of ideas for it. Would you like me to send them over?`,
        evidenceRefs: refs.slice(0, 1),
      },
    ],
  };
}

const SUBJECT_B: Record<EmailBrief["service"], (c: string) => string> = {
  WEBSITE_DESIGN: (c) => `One idea for ${c}'s website`,
  SEO_GEO: (c) => `${c}'s search opportunity`,
  SOCIAL_ADS: (c) => `More enquiries for ${c}`,
  AI_AUTOMATION: (c) => `Faster replies for ${c}`,
  EMAIL_MARKETING: (c) => `Staying in touch with ${c}'s visitors`,
  BRAND_DEVELOPMENT: (c) => `A thought on ${c}'s brand`,
};

const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) && !/^[A-Z][a-z]+ [A-Z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
