import { env } from "@/lib/env";
import type { PageSpeedResult } from "./types";

/**
 * Google PageSpeed Insights (Lighthouse) for the homepage, mobile strategy.
 * Returns measured=false with a reason instead of inventing numbers.
 */
export async function runPageSpeed(url: string): Promise<PageSpeedResult> {
  const key = env().PAGESPEED_API_KEY;
  if (!key) return { measured: false, reason: "PageSpeed API key not configured" };
  if (/localhost|127\.0\.0\.1/.test(url)) return { measured: false, reason: "Local/demo site, not measurable" };

  const api = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  api.searchParams.set("url", url);
  api.searchParams.set("strategy", "mobile");
  api.searchParams.set("key", key);
  for (const c of ["performance", "accessibility", "best-practices", "seo"]) api.searchParams.append("category", c);

  try {
    const res = await fetch(api, { signal: AbortSignal.timeout(90_000) });
    if (!res.ok) return { measured: false, reason: `PageSpeed returned HTTP ${res.status}` };
    const data = (await res.json()) as {
      lighthouseResult?: {
        categories?: Record<string, { score: number | null }>;
        audits?: Record<string, { numericValue?: number }>;
      };
    };
    const lr = data.lighthouseResult;
    if (!lr?.categories) return { measured: false, reason: "PageSpeed returned no results" };
    const score = (k: string) => (lr.categories?.[k]?.score == null ? null : Math.round(lr.categories[k]!.score! * 100));
    return {
      measured: true,
      strategy: "mobile",
      performance: score("performance"),
      accessibility: score("accessibility"),
      bestPractices: score("best-practices"),
      seo: score("seo"),
      lcpMs: lr.audits?.["largest-contentful-paint"]?.numericValue ?? null,
      cls: lr.audits?.["cumulative-layout-shift"]?.numericValue ?? null,
      tbtMs: lr.audits?.["total-blocking-time"]?.numericValue ?? null,
      fetchedAt: new Date().toISOString(),
    };
  } catch (e) {
    return { measured: false, reason: e instanceof Error && e.name === "TimeoutError" ? "PageSpeed timed out" : "PageSpeed request failed" };
  }
}
