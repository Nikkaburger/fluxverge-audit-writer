import { describe, expect, it } from "vitest";
import { checkEmail } from "./checks";
import { mockWriteEmails, type EmailBrief } from "@/lib/ai/email-modules";
import { DEFAULT_SETTINGS } from "@/lib/settings-schema";

const base = {
  contactName: "John Smith",
  companyName: "ABC Roofing",
  location: "Houston, TX",
  length: "SHORT" as const,
  includePricing: false,
  agencyName: "Fluxverge",
  evidenceText: "ABC Roofing Houston storm damage repair mentioned on homepage but no dedicated page",
};

const GOOD = `Hi John,

I was looking through ABC Roofing's website and noticed your storm damage repair service is mentioned on the homepage, but there doesn't seem to be a page dedicated to it.

That could leave people searching for storm damage repair in Houston without a focused page to land on.

This is the kind of SEO and GEO work we do at Fluxverge. Want me to send over the 3 things I'd prioritize?`;

describe("deterministic email checks", () => {
  it("passes a specific, human email", () => {
    const r = checkEmail({ ...base, subject: "Quick idea for ABC Roofing", body: GOOD });
    expect(r.issues).toEqual([]);
    expect(r.spamRisk).toBe("LOW");
    expect(r.accuracyCap).toBe(100);
    expect(r.personalizationHints).toBeGreaterThanOrEqual(3);
  });

  it("flags generic, spammy, invented and off-style content", () => {
    const bad = `Dear Business Owner,

I hope this email finds you well! We are a leading agency that will leverage cutting-edge SEO to get you to the first page of Google — guaranteed. Our clients see 300% more leads. Act now: https://a.com https://b.com

Thanks`;
    const r = checkEmail({ ...base, subject: "AMAZING OFFER!!!", body: bad });
    const all = r.issues.join(" | ");
    expect(all).toMatch(/first name/);
    expect(all).toMatch(/buzzword/);
    expect(all).toMatch(/cliché/);
    expect(all).toMatch(/Spam-trigger/);
    expect(all).toMatch(/em dash/);
    expect(all).toMatch(/300%/);
    expect(all).toMatch(/links/);
    expect(all).toMatch(/call to action/);
    expect(r.spamRisk).toBe("HIGH");
    expect(r.accuracyCap).toBeLessThanOrEqual(55);
  });

  it("catches an invented greeting name when the lead has none", () => {
    const r = checkEmail({ ...base, contactName: null, subject: "Hi", body: GOOD.replace("Hi John,", "Hi Michael,") });
    expect(r.issues.join(" ")).toMatch(/invented/);
    expect(r.accuracyCap).toBeLessThanOrEqual(50);
  });

  it("blocks prices unless pricing is enabled", () => {
    const body = `${GOOD}\n\nPackages start at $499.`;
    expect(checkEmail({ ...base, subject: "x idea", body }).issues.join(" ")).toMatch(/pricing in emails is turned off/);
  });
});

describe("mock email writer", () => {
  const brief: EmailBrief = {
    contactName: null,
    companyName: "Harbor Remodeling",
    location: "Tampa, FL",
    industry: "Remodeling",
    website: "https://harbor.example",
    businessFacts: [],
    service: "SOCIAL_ADS",
    serviceReason: "High-value service",
    evidence: [
      {
        ref: "F1",
        findingId: "f1",
        category: "SOCIAL_ADS",
        severity: "HIGH",
        kind: "OPPORTUNITY",
        title: "High-value service with a generic enquiry path",
        ownerImpact: "Visitors interested in a big-ticket job are sent to a general contact step.",
        evidence: 'The main homepage action is "Contact Us".',
        location: "Homepage buttons",
        url: null,
        recommendation: null,
      },
    ],
    tone: "CONVERSATIONAL",
    length: "SHORT",
    settings: { ...DEFAULT_SETTINGS, senderName: "Seun" },
  };

  it("writes 3 distinct variants that pass the checks without inventing a name", () => {
    const out = mockWriteEmails(brief);
    expect(out.variants.map((v) => v.label)).toEqual(["A", "B", "C"]);
    for (const v of out.variants) {
      expect(v.body.startsWith("Hi Harbor Remodeling team,")).toBe(true);
      const r = checkEmail({
        subject: v.subject,
        body: v.body,
        contactName: null,
        companyName: brief.companyName,
        location: brief.location,
        length: "SHORT",
        includePricing: false,
        agencyName: "Fluxverge",
        evidenceText: brief.evidence[0]!.evidence,
      });
      expect(r.issues.filter((i) => !/Very short/.test(i)), `${v.label}: ${r.issues.join("; ")}`).toEqual([]);
    }
    expect(new Set(out.variants.map((v) => v.body)).size).toBe(3);
  });
});
