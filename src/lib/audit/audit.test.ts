import { describe, expect, it } from "vitest";
import { classifyPath, detectPlatform, detectSignals, extractPage, isWeakCta } from "./extract";
import { verifyQuote, normalize } from "./evidence";
import { ruleFindings } from "./rules";
import { computePriority, computeScores, recommendService } from "./scoring";
import type { CrawlSummary } from "./types";
import { mockAnalyze, mockBusinessInfo } from "@/lib/ai/audit-modules";

const HOME = `<!doctype html><html lang="en"><head><title>ABC Roofing | Quality Roofing</title>
<script type="application/ld+json">{"@type":"Organization","name":"ABC"}</script></head>
<body><h1>Quality Roofing You Can Trust</h1><p>We handle roof repair and storm damage repair for homeowners.</p>
<a class="btn" href="/about">Learn More</a><a href="tel:5551234567">Call</a>
<form><input name="name"><textarea name="message"></textarea><button>Send</button></form>
<img src="a.jpg"><img src="b.jpg" alt="Roof"></body></html>`;

function crawlOf(html: string, extra: Partial<CrawlSummary["signals"]> = {}): CrawlSummary {
  const home = extractPage(html, "https://abcroofing.com/", 200);
  home.type = "home";
  return {
    startUrl: "https://abcroofing.com",
    finalUrl: "https://abcroofing.com/",
    platform: null,
    https: true,
    robotsTxt: false,
    sitemap: false,
    pages: [home],
    brokenLinks: [],
    skipped: [],
    signals: {
      metaPixel: false,
      googleAnalytics: false,
      googleTagManager: false,
      chatWidget: null,
      bookingTool: null,
      newsletterSignup: false,
      testimonials: false,
      reviewsWidget: false,
      blog: false,
      faq: false,
      pricingPage: false,
      phoneVisible: true,
      emailVisible: false,
      address: false,
      localBusinessSchema: false,
      organizationSchema: true,
      faqSchema: false,
      ...extra,
    },
  };
}

describe("page extraction", () => {
  it("extracts SEO, CTA, form and schema data", () => {
    const p = extractPage(HOME, "https://abcroofing.com/", 200);
    expect(p.title).toBe("ABC Roofing | Quality Roofing");
    expect(p.h1).toEqual(["Quality Roofing You Can Trust"]);
    expect(p.metaDescription).toBeNull();
    expect(p.hasViewport).toBe(false);
    expect(p.schemaTypes).toContain("Organization");
    expect(p.ctas).toContain("Learn More");
    expect(p.forms[0]!.purpose).toBe("contact");
    expect(p.imagesMissingAlt).toBe(1);
    expect(p.telLinks).toBe(1);
  });
  it("classifies pages and detects platforms/signals", () => {
    expect(classifyPath("/about-us")).toBe("about");
    expect(classifyPath("/services/roof-repair")).toBe("services");
    expect(classifyPath("/contact")).toBe("contact");
    expect(detectPlatform('<link href="/wp-content/themes/x.css">')).toBe("WordPress");
    expect(detectSignals("<script>fbq('init','123')</script><script src='https://connect.facebook.net/en_US/fbevents.js'></script>").metaPixel).toBe(true);
    expect(detectSignals('<a href="https://calendly.com/x">').bookingTool).toBe("Calendly");
    expect(isWeakCta("Learn More")).toBe(true);
    expect(isWeakCta("Get a Free Inspection")).toBe(false);
  });
});

describe("evidence verification", () => {
  const crawl = crawlOf(HOME);
  it("accepts quotes that are really on the page (case/quote/punctuation-insensitive)", () => {
    expect(verifyQuote(crawl, "We handle roof repair and storm damage repair for homeowners.").verified).toBe(true);
    expect(verifyQuote(crawl, "“quality roofing you can trust”").verified).toBe(true);
    expect(verifyQuote(crawl, "We handle roof repair … for homeowners").verified).toBe(true);
  });
  it("rejects invented quotes", () => {
    expect(verifyQuote(crawl, "Voted #1 roofer in Houston three years running").verified).toBe(false);
    expect(verifyQuote(crawl, "ok").verified).toBe(false);
  });
  it("normalises text", () => {
    expect(normalize("  It’s   GREAT — “really”  ")).toBe("it's great - really");
  });
});

describe("rule checks", () => {
  it("finds evidence-backed issues and never invents metrics", () => {
    const f = ruleFindings(crawlOf(HOME), { companyName: "ABC Roofing", location: "Houston, TX", industry: "Roofing" }, null);
    const titles = f.map((x) => x.title);
    expect(titles).toContain("Site isn't set up for phones");
    expect(titles.some((t) => t.includes("Houston"))).toBe(true);
    expect(titles).toContain("Main buttons don't ask visitors to act");
    expect(titles).toContain("No dedicated service pages found");
    expect(titles).toContain("No answers to common customer questions");
    expect(f.every((x) => x.verified && x.evidence.length > 10)).toBe(true);
    expect(f.some((x) => x.source === "pagespeed")).toBe(false); // nothing measured, nothing claimed
    expect(f.find((x) => x.title.includes("buttons"))!.evidence).toContain('"Learn More"');
  });
  it("adds PageSpeed findings only from measured data", () => {
    const f = ruleFindings(crawlOf(HOME), { companyName: null, location: null, industry: null }, { measured: true, performance: 31, lcpMs: 6200 });
    const slow = f.find((x) => x.source === "pagespeed")!;
    expect(slow.evidence).toContain("31/100");
  });
});

describe("scoring and recommendation", () => {
  const ctx = { pagesCrawled: 5, limited: false };
  const F = (category: "UX" | "SEO" | "GEO" | "SOCIAL_ADS" | "AUTOMATION", severity: "CRITICAL" | "HIGH" | "MEDIUM" | "MINOR", kind: "OBSERVED" | "OPPORTUNITY" = "OBSERVED") => ({
    category,
    severity,
    kind,
    confidence: 0.95,
    verified: true,
    title: `${category} ${severity}`,
  });

  it("recommends Website Design when the site itself is badly broken", () => {
    const fs = [F("UX", "CRITICAL"), F("UX", "HIGH"), F("UX", "HIGH"), F("SEO", "MEDIUM")];
    const s = computeScores(fs, null);
    expect(recommendService(s, fs, null, ctx).primary).toBe("WEBSITE_DESIGN");
  });
  it("recommends SEO & GEO for a decent site with weak visibility", () => {
    const fs = [F("SEO", "HIGH"), F("SEO", "HIGH"), F("GEO", "HIGH"), F("GEO", "MEDIUM"), F("UX", "MINOR")];
    const r = recommendService(computeScores(fs, null), fs, null, ctx);
    expect(r.primary).toBe("SEO_GEO");
    expect(r.confidence).toBe("HIGH");
  });
  it("recommends Social Ads for a high-value service with a weak funnel", () => {
    const info = { ...mockBusinessInfo(crawlOf(HOME), { companyName: null, location: null, industry: "Kitchen remodeling" }), highValueService: true };
    const fs = [F("SOCIAL_ADS", "HIGH", "OPPORTUNITY"), F("SOCIAL_ADS", "MEDIUM", "OPPORTUNITY"), F("SEO", "MINOR"), F("UX", "MINOR")];
    expect(recommendService(computeScores(fs, info), fs, info, ctx).primary).toBe("SOCIAL_ADS");
  });
  it("recommends AI Automation when that's where the evidence is", () => {
    const fs = [F("AUTOMATION", "HIGH", "OPPORTUNITY"), F("AUTOMATION", "MEDIUM", "OPPORTUNITY"), F("SEO", "MINOR")];
    expect(recommendService(computeScores(fs, null), fs, null, ctx).primary).toBe("AI_AUTOMATION");
  });
  it("ignores unverified findings and lowers confidence on thin evidence", () => {
    const fs = [{ ...F("UX", "CRITICAL"), verified: false }, F("SEO", "MEDIUM")];
    const s = computeScores(fs, null);
    expect(s.website).toBe(0);
    expect(recommendService(s, fs, null, { pagesCrawled: 1, limited: false }).confidence).toBe("LOW");
  });
  it("prioritises hot leads", () => {
    const fs = [F("UX", "CRITICAL"), F("UX", "HIGH"), F("SEO", "HIGH"), F("GEO", "HIGH")];
    const s = computeScores(fs, null);
    const rec = recommendService(s, fs, null, ctx);
    const p = computePriority(s, rec, { ...mockBusinessInfo(crawlOf(HOME), { companyName: null, location: null, industry: null }), highValueService: true });
    expect(p.priority).toBe("HOT");
  });
});

describe("mock analyzer", () => {
  it("only produces findings with quotes from the page", () => {
    const crawl = crawlOf(HOME);
    const info = mockBusinessInfo(crawl, { companyName: "ABC Roofing", location: "Houston, TX", industry: "Roofing" });
    const out = mockAnalyze(crawl, info, [], { companyName: "ABC Roofing", location: "Houston, TX", industry: "Roofing" });
    expect(out.findings.length).toBeGreaterThan(0);
    for (const f of out.findings) expect(verifyQuote(crawl, f.evidenceQuote!).verified).toBe(true);
  });
});
