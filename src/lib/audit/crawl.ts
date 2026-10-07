import { fetchPage, FetchError, type FetchOptions } from "@/lib/crawler/fetcher";
import { parseRobots, type RobotsRules } from "@/lib/crawler/robots";
import { classifyPath, detectPlatform, detectSignals, extractPage, internalLinks } from "./extract";
import type { CrawlSummary, PageData, PageType } from "./types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Order in which page types are worth reading for an audit. */
const PRIORITY: PageType[] = ["about", "services", "contact", "pricing", "faq", "location", "team", "blog", "other"];
const PER_TYPE_LIMIT: Partial<Record<PageType, number>> = { services: 3, blog: 1, other: 1, location: 1 };

export class CrawlBlockedError extends Error {}

export interface CrawlOptions extends FetchOptions {
  maxPages: number;
  delayMs: number;
}

/**
 * Crawl a business site for auditing: homepage, then about / services / contact /
 * pricing / FAQ / blog pages. Respects robots.txt and stays on the same origin.
 * Throws CrawlBlockedError when the homepage itself can't be read.
 */
export async function crawlSite(startUrl: string, opts: CrawlOptions): Promise<CrawlSummary> {
  const origin = new URL(startUrl).origin;
  const skipped: string[] = [];

  // robots.txt (presence + rules + sitemap hints)
  let robots: RobotsRules = { isAllowed: () => true, crawlDelayMs: 0 };
  let robotsTxt = false;
  let sitemapUrls: string[] = [];
  try {
    const r = await fetchPage(`${origin}/robots.txt`, { ...opts, maxBytes: 300_000 }, "text");
    if (r.body.trim() && !/<html/i.test(r.body)) {
      robotsTxt = true;
      robots = parseRobots(`${origin}/robots.txt`, r.body, opts.userAgent);
      sitemapUrls = [...r.body.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]!);
    }
  } catch (e) {
    if (e instanceof FetchError && e.kind === "http" && (e.status === 401 || e.status === 403)) {
      throw new CrawlBlockedError("The site blocks automated access (robots.txt is forbidden).");
    }
  }
  if (!robots.isAllowed(startUrl)) throw new CrawlBlockedError("robots.txt does not allow crawling this site.");

  let home;
  try {
    home = await fetchPage(startUrl, opts);
  } catch (e) {
    throw new CrawlBlockedError(describe(e));
  }
  const rawHtml: string[] = [home.body];
  const pages: PageData[] = [extractPage(home.body, home.url, home.status)];
  pages[0]!.type = "home";
  const finalOrigin = new URL(home.url).origin;

  // Choose which internal pages to visit.
  const links = internalLinks(home.body, home.url).filter((l) => new URL(l.url).origin === finalOrigin);
  const byType = new Map<PageType, string[]>();
  for (const l of links) {
    const path = new URL(l.url).pathname;
    if (path === "/" || l.url === home.url) continue;
    const t = classifyPath(path, l.label);
    byType.set(t, [...(byType.get(t) ?? []), l.url]);
  }
  const queue: string[] = [];
  for (const t of PRIORITY) {
    const urls = byType.get(t) ?? [];
    queue.push(...urls.slice(0, PER_TYPE_LIMIT[t] ?? 1));
  }
  // Fill remaining slots with other service pages (most sites put the value there)
  for (const u of byType.get("services")?.slice(PER_TYPE_LIMIT.services) ?? []) queue.push(u);

  const brokenLinks: CrawlSummary["brokenLinks"] = [];
  const delay = Math.max(opts.delayMs, robots.crawlDelayMs);
  for (const url of queue) {
    if (pages.length >= opts.maxPages) break;
    if (!robots.isAllowed(url)) {
      skipped.push(`${new URL(url).pathname} (robots.txt)`);
      continue;
    }
    await sleep(delay);
    try {
      const p = await fetchPage(url, opts);
      if (pages.some((x) => x.url === p.url)) continue; // redirect to a page we already have
      rawHtml.push(p.body);
      const data = extractPage(p.body, p.url, p.status);
      pages.push(data);
    } catch (e) {
      if (e instanceof FetchError && e.kind === "http" && (e.status === 404 || e.status === 410)) {
        brokenLinks.push({ url, status: e.status!, foundOn: home.url });
      } else {
        skipped.push(`${new URL(url).pathname} (${describe(e)})`);
      }
    }
  }

  // Sitemap presence
  let sitemap = false;
  for (const sm of [...sitemapUrls, `${finalOrigin}/sitemap.xml`, `${finalOrigin}/sitemap_index.xml`].slice(0, 3)) {
    try {
      const r = await fetchPage(sm, { ...opts, maxBytes: 200_000 }, "text");
      if (/<urlset|<sitemapindex/i.test(r.body)) {
        sitemap = true;
        break;
      }
    } catch {
      /* not found */
    }
  }

  const allHtml = rawHtml.join("\n");
  const allText = pages.map((p) => p.text).join(" ").toLowerCase();
  const sig = detectSignals(allHtml);
  const schemaTypes = new Set(pages.flatMap((p) => p.schemaTypes.map((t) => t.toLowerCase())));
  const LOCAL_TYPES = /localbusiness|homeandconstructionbusiness|roofingcontractor|plumber|electrician|dentist|medicalbusiness|legalservice|attorney|restaurant|store|autorepair|beautysalon|realestateagent|professionalservice|hvacbusiness|generalcontractor|housepainter|locksmith|movingcompany|healthandbeautybusiness|financialservice|accountingservice/;

  return {
    startUrl,
    finalUrl: home.url,
    platform: detectPlatform(home.body),
    https: home.url.startsWith("https://"),
    robotsTxt,
    sitemap,
    pages,
    brokenLinks,
    skipped,
    signals: {
      ...sig,
      newsletterSignup: pages.some((p) => p.forms.some((f) => f.purpose === "newsletter")) || /subscribe to our newsletter|join our (mailing|email) list/.test(allText),
      testimonials: /testimonial|what our (clients|customers|patients) say|reviews?\b.*★|★★★|5[- ]star|google reviews/.test(allText),
      blog: pages.some((p) => p.type === "blog") || byType.has("blog"),
      faq: pages.some((p) => p.type === "faq" || p.questionHeadings.length >= 3) || schemaTypes.has("faqpage"),
      pricingPage: pages.some((p) => p.type === "pricing") || byType.has("pricing"),
      phoneVisible: pages.some((p) => p.telLinks > 0) || /\(\d{3}\)\s?\d{3}-\d{4}|\+\d[\d\s-]{8,}/.test(allText),
      emailVisible: pages.some((p) => p.mailtoLinks > 0) || /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/.test(allText),
      address: /\d{2,5}\s+\w+(\s\w+)*\s(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|suite|ste)\b/.test(allText),
      localBusinessSchema: [...schemaTypes].some((t) => LOCAL_TYPES.test(t)),
      organizationSchema: schemaTypes.has("organization") || schemaTypes.has("corporation"),
      faqSchema: schemaTypes.has("faqpage"),
    },
  };
}

function describe(e: unknown): string {
  if (e instanceof FetchError) {
    if (e.kind === "timeout") return "Website did not respond in time";
    if (e.kind === "blocked") return `Skipped for safety: ${e.message}`;
    if (e.kind === "http") return e.status === 403 || e.status === 429 || e.status === 503 ? `Website blocked automated access (HTTP ${e.status})` : `Website returned HTTP ${e.status}`;
    return `Website could not be accessed: ${e.message}`;
  }
  return e instanceof Error ? e.message : String(e);
}
