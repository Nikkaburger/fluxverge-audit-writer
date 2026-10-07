import type { Category, Service, Severity } from "@/db/schema";
import { CATEGORY_LABEL, SERVICE_LABEL } from "@/lib/services";
import type { BusinessInfo, Scores } from "./types";

export interface ScoredFinding {
  category: Category;
  severity: Severity;
  kind: "OBSERVED" | "OPPORTUNITY";
  confidence: number;
  verified: boolean;
  title: string;
}

const SEVERITY_WEIGHT: Record<Severity, number> = { CRITICAL: 38, HIGH: 24, MEDIUM: 13, MINOR: 5 };
export const SEVERITY_ORDER: Record<Severity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, MINOR: 3 };

/** Opportunity score for one category: sum of weighted findings, soft-capped at 100. */
export function categoryScore(findings: ScoredFinding[], category: Category): number {
  const raw = findings
    .filter((f) => f.category === category && f.verified)
    .reduce((sum, f) => sum + SEVERITY_WEIGHT[f.severity] * f.confidence * (f.kind === "OPPORTUNITY" ? 0.8 : 1), 0);
  // diminishing returns: 100 * (1 - e^(-raw/60))
  return Math.round(100 * (1 - Math.exp(-raw / 60)));
}

export function computeScores(findings: ScoredFinding[], info: BusinessInfo | null): Scores {
  const ux = categoryScore(findings, "UX");
  const seo = categoryScore(findings, "SEO");
  const geo = categoryScore(findings, "GEO");
  let ads = categoryScore(findings, "SOCIAL_ADS");
  if (info?.highValueService) ads = Math.min(100, Math.round(ads * 1.25 + 10));
  const automation = categoryScore(findings, "AUTOMATION");
  const email = categoryScore(findings, "EMAIL");
  const brand = categoryScore(findings, "BRAND");
  const all = [ux, seo, geo, ads, automation, email, brand].sort((a, b) => b - a);
  const top3 = (all[0]! + all[1]! + all[2]!) / 3;
  return {
    website: ux,
    seo,
    geo,
    socialAds: ads,
    automation,
    emailMarketing: email,
    brand,
    overall: Math.round(all[0]! * 0.55 + top3 * 0.45),
  };
}

export interface Recommendation {
  primary: Service;
  secondary: Service | null;
  reason: string;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  serviceScores: Record<Service, number>;
}

/**
 * Pick the one Fluxverge service with the strongest evidence. Rules from the brief:
 * - severe UX/conversion problems → Website
 * - decent site but weak visibility → SEO & GEO
 * - high-value service + weak funnel → Social Ads (not while the site itself is broken)
 * - forms/booking/FAQ with no automation → AI Automation
 * - lead capture with no follow-up → Email Marketing
 */
export function recommendService(
  scores: Scores,
  findings: ScoredFinding[],
  info: BusinessInfo | null,
  ctx: { pagesCrawled: number; limited: boolean },
): Recommendation {
  const severeUx = findings.some((f) => f.category === "UX" && f.verified && (f.severity === "CRITICAL" || f.severity === "HIGH") && f.kind === "OBSERVED");
  const siteBroken = scores.website >= 65 && severeUx;
  const visibility = Math.max(scores.seo, scores.geo) * 0.7 + Math.min(scores.seo, scores.geo) * 0.3;

  const s: Record<Service, number> = {
    WEBSITE_DESIGN: scores.website * (severeUx ? 1.1 : 0.8),
    SEO_GEO: visibility * (siteBroken ? 0.75 : 1),
    SOCIAL_ADS: scores.socialAds * (info?.highValueService ? 1 : 0.6) * (siteBroken ? 0.6 : 1),
    AI_AUTOMATION: scores.automation * 0.9,
    EMAIL_MARKETING: scores.emailMarketing * 0.75,
    BRAND_DEVELOPMENT: scores.brand * 0.9,
  };
  const ranked = (Object.entries(s) as Array<[Service, number]>).sort((a, b) => b[1] - a[1]);
  const [primary, p] = ranked[0]!;
  const [second, sec] = ranked[1]!;
  const secondary = sec >= 30 ? second : null;

  const gap = p - sec;
  const confidence: Recommendation["confidence"] =
    ctx.limited || ctx.pagesCrawled < 2 ? "LOW" : gap >= 10 && ctx.pagesCrawled >= 3 && p >= 40 ? "HIGH" : "MEDIUM";

  const cats = SERVICE_CATEGORIES[primary];
  const top = findings
    .filter((f) => cats.includes(f.category) && f.verified)
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    .slice(0, 2)
    .map((f) => (/^[A-Z][a-z]/.test(f.title) && !/^[A-Z][a-z]+ [A-Z]/.test(f.title) ? f.title.charAt(0).toLowerCase() + f.title.slice(1) : f.title));
  const why =
    primary === "SOCIAL_ADS" && info?.highValueService
      ? `High-value service${info.mainServices[0] ? ` (${info.mainServices[0]})` : ""} with room to build a stronger paid lead funnel`
      : `Strongest evidence is in ${cats.map((c) => CATEGORY_LABEL[c]).join(" and ")}`;
  const reason = `${why}${top.length ? `: ${top.join("; ")}` : ""}.${siteBroken && primary !== "WEBSITE_DESIGN" ? " Note: the website itself has serious issues too." : ""}`;

  return { primary, secondary, reason: reason.charAt(0).toUpperCase() + reason.slice(1), confidence, serviceScores: s };
}

export const SERVICE_CATEGORIES: Record<Service, Category[]> = {
  WEBSITE_DESIGN: ["UX"],
  SEO_GEO: ["SEO", "GEO"],
  SOCIAL_ADS: ["SOCIAL_ADS"],
  AI_AUTOMATION: ["AUTOMATION"],
  EMAIL_MARKETING: ["EMAIL"],
  BRAND_DEVELOPMENT: ["BRAND"],
};

export interface Priority {
  priority: "HOT" | "WARM" | "LOW";
  score: number;
  reason: string;
}

export function computePriority(scores: Scores, rec: Recommendation, info: BusinessInfo | null): Priority {
  const conf = rec.confidence === "HIGH" ? 100 : rec.confidence === "MEDIUM" ? 70 : 35;
  const value = info?.highValueService ? 100 : 55;
  const fit = Math.min(100, rec.serviceScores[rec.primary]);
  const score = Math.round(scores.overall * 0.4 + fit * 0.25 + value * 0.2 + conf * 0.15);
  const priority = score >= 70 ? "HOT" : score >= 50 ? "WARM" : "LOW";
  const parts = [
    info?.highValueService ? "high-value service" : null,
    scores.overall >= 65 ? "clear, evidenced opportunities" : scores.overall >= 40 ? "some opportunities" : "few gaps found",
    `strong fit for ${SERVICE_LABEL[rec.primary]}`,
    rec.confidence === "LOW" ? "limited evidence" : null,
  ].filter(Boolean);
  return { priority, score, reason: parts.join(" + ") };
}
