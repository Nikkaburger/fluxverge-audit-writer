import type { CrawlSummary, PageData } from "./types";

/** Lowercase, unify quotes/dashes, strip most punctuation, collapse whitespace. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’‛`´]/g, "'")
    .replace(/[“”„"]/g, "")
    .replace(/[–—−]/g, "-")
    .replace(/&amp;/g, "&")
    .replace(/[^\p{L}\p{N}'&$%@.\-\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pageHaystack(p: PageData): string {
  return normalize(
    [p.title, p.metaDescription, p.ogTitle, ...p.h1, ...p.h2, ...p.ctas, ...p.questionHeadings, p.text].filter(Boolean).join(" \n "),
  );
}

/**
 * Was this quote really on the site? Each fragment (split on "..." / "…") of 8+
 * characters must appear verbatim (after normalisation) on the cited page, or on
 * any crawled page when the page can't be matched.
 */
export function verifyQuote(crawl: CrawlSummary, quote: string, pageUrl?: string | null): { verified: boolean; url: string | null } {
  const parts = quote
    .split(/\.\.\.|…/)
    .map(normalize)
    .filter((p) => p.length >= 8);
  if (!parts.length) return { verified: false, url: null };
  const pages = crawl.pages;
  const cited = pageUrl ? pages.find((p) => samePage(p.url, pageUrl)) : undefined;
  const order = cited ? [cited, ...pages.filter((p) => p !== cited)] : pages;
  for (const p of order) {
    const hay = pageHaystack(p);
    if (parts.every((part) => hay.includes(part))) return { verified: true, url: p.url };
  }
  return { verified: false, url: null };
}

function samePage(a: string, b: string) {
  try {
    const x = new URL(a);
    const y = new URL(b, a);
    return x.host.replace(/^www\./, "") === y.host.replace(/^www\./, "") && x.pathname.replace(/\/$/, "") === y.pathname.replace(/\/$/, "");
  } catch {
    return false;
  }
}

/** Compact, token-friendly view of the crawl for the AI modules. */
export function crawlDigest(crawl: CrawlSummary, opts: { homeChars?: number; pageChars?: number } = {}): string {
  const homeChars = opts.homeChars ?? 2500;
  const pageChars = opts.pageChars ?? 1200;
  const lines: string[] = [];
  lines.push(`SITE: ${crawl.finalUrl}${crawl.platform ? ` (built with ${crawl.platform})` : ""}`);
  const sig = crawl.signals;
  lines.push(
    `DETECTED: metaPixel=${sig.metaPixel} googleAnalytics=${sig.googleAnalytics || sig.googleTagManager} chat=${sig.chatWidget ?? "none"} booking=${sig.bookingTool ?? "none"} newsletter=${sig.newsletterSignup} testimonials=${sig.testimonials || sig.reviewsWidget} faq=${sig.faq} blog=${sig.blog} localBusinessSchema=${sig.localBusinessSchema} sitemap=${crawl.sitemap}`,
  );
  crawl.pages.forEach((p, i) => {
    lines.push("");
    lines.push(`=== PAGE ${i + 1}: ${p.url} [${p.type}] ===`);
    lines.push(`TITLE: ${p.title ?? "(none)"}`);
    lines.push(`META DESCRIPTION: ${p.metaDescription ?? "(none)"}`);
    lines.push(`H1: ${p.h1.join(" | ") || "(none)"}`);
    if (p.h2.length) lines.push(`H2: ${p.h2.slice(0, 12).join(" | ")}`);
    if (p.ctas.length) lines.push(`BUTTONS/CTAs (in order): ${p.ctas.slice(0, 10).join(" | ")}`);
    if (p.forms.length) lines.push(`FORMS: ${p.forms.map((f) => `${f.purpose} (${f.fields} fields)`).join(", ")}`);
    lines.push(`TEXT: ${p.text.slice(0, i === 0 ? homeChars : pageChars)}`);
  });
  return lines.join("\n");
}
