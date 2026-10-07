import * as cheerio from "cheerio";
import type { FormInfo, PageData, PageType } from "./types";

const PAGE_TYPE_RULES: Array<[PageType, RegExp]> = [
  ["contact", /contact|get-?in-?touch|reach-?us|enquir|inquir|book-?(now|online|appointment)|request-?(a-)?quote|free-?(quote|estimate)/i],
  ["about", /about|our-?story|who-?we-?are|company|history/i],
  ["pricing", /pric|cost|rates|plans|packages/i],
  ["faq", /faq|questions|help-?center/i],
  ["team", /team|staff|people|meet|doctors|attorneys|leadership/i],
  ["blog", /blog|news|articles|insights|resources|tips|guides/i],
  ["location", /locations?|areas?-?we-?serve|service-?areas?|cities/i],
  ["services", /services?|what-?we-?do|solutions|treatments|practice-?areas|offerings|products|menu|repair|install|replacement|cleaning|remodel/i],
];

export function classifyPath(path: string, label = ""): PageType {
  if (path === "/" || path === "") return "home";
  const s = `${path} ${label}`;
  for (const [type, re] of PAGE_TYPE_RULES) if (re.test(s)) return type;
  return "other";
}

const CTA_SELECTORS = "button, a.btn, a.button, a[class*='btn'], a[class*='button'], a[class*='cta'], input[type=submit], [role=button]";
const WEAK_CTA = /^(learn more|read more|click here|more|submit|send|go|view more|see more|details|continue)$/i;
export const isWeakCta = (t: string) => WEAK_CTA.test(t.trim());

function formPurpose($: cheerio.CheerioAPI, el: Parameters<cheerio.CheerioAPI>[0]): FormInfo["purpose"] {
  const f = $(el);
  const text = `${f.attr("id") ?? ""} ${f.attr("class") ?? ""} ${f.attr("action") ?? ""} ${f.text()}`.toLowerCase();
  const inputs = f.find("input, textarea, select");
  const types = inputs.map((_, i) => `${$(i).attr("type") ?? ""} ${$(i).attr("name") ?? ""}`.toLowerCase()).get().join(" ");
  if (/search/.test(types) && inputs.length <= 2) return "search";
  if (/newsletter|subscribe|mailchimp|klaviyo/.test(text) || (inputs.length <= 2 && /email/.test(types) && !/message|textarea/.test(types))) return "newsletter";
  if (/book|appointment|schedule|date|time/.test(text + types)) return "booking";
  if (/quote|estimate/.test(text)) return "quote";
  if (/contact|message|enquir|inquir|name/.test(text + types) || f.find("textarea").length) return "contact";
  return "other";
}

/** Pull everything the audit needs out of one HTML page. */
export function extractPage(html: string, url: string, status: number): PageData {
  const $ = cheerio.load(html);
  const u = new URL(url);

  const schemaTypes = new Set<string>();
  $("script[type='application/ld+json']").each((_, el) => {
    try {
      const walk = (n: unknown): void => {
        if (!n || typeof n !== "object") return;
        if (Array.isArray(n)) return n.forEach(walk);
        const o = n as Record<string, unknown>;
        const t = o["@type"];
        if (typeof t === "string") schemaTypes.add(t);
        else if (Array.isArray(t)) t.forEach((x) => typeof x === "string" && schemaTypes.add(x));
        Object.values(o).forEach(walk);
      };
      walk(JSON.parse($(el).text()));
    } catch {
      /* ignore invalid JSON-LD */
    }
  });
  $("[itemtype]").each((_, el) => {
    const t = ($(el).attr("itemtype") ?? "").split("/").pop();
    if (t) schemaTypes.add(t);
  });

  const forms: FormInfo[] = $("form")
    .map((_, el) => ({ purpose: formPurpose($, el), fields: $(el).find("input:not([type=hidden]):not([type=submit]), textarea, select").length }))
    .get();

  const ctas: string[] = [];
  $(CTA_SELECTORS).each((_, el) => {
    const t = ($(el).text() || $(el).attr("value") || $(el).attr("aria-label") || "").replace(/\s+/g, " ").trim();
    if (t && t.length <= 60 && !ctas.includes(t)) ctas.push(t);
  });

  const images = $("img");
  const imagesMissingAlt = images.filter((_, el) => !($(el).attr("alt") ?? "").trim() && $(el).attr("role") !== "presentation").length;
  let internalLinks = 0;
  $("a[href]").each((_, el) => {
    try {
      if (new URL($(el).attr("href")!, u).origin === u.origin) internalLinks++;
    } catch {
      /* ignore */
    }
  });

  const headings = $("h1, h2, h3")
    .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
    .get()
    .filter(Boolean);
  const h1 = $("h1").map((_, el) => $(el).text().replace(/\s+/g, " ").trim()).get().filter(Boolean);
  const h2 = $("h2").map((_, el) => $(el).text().replace(/\s+/g, " ").trim()).get().filter(Boolean).slice(0, 25);
  const telLinks = $("a[href^='tel:' i]").length;
  const mailtoLinks = $("a[href^='mailto:' i]").length;

  $("script, style, noscript, svg, template, iframe").remove();
  const text = ($("body").text() || $.root().text()).replace(/\s+/g, " ").trim();
  const mainText = ($("main").text() || text).replace(/\s+/g, " ").trim();

  return {
    url,
    path: u.pathname || "/",
    type: classifyPath(u.pathname),
    status,
    title: $("title").first().text().replace(/\s+/g, " ").trim() || null,
    metaDescription: $("meta[name='description' i]").attr("content")?.trim() || null,
    canonical: $("link[rel='canonical' i]").attr("href")?.trim() || null,
    robotsMeta: $("meta[name='robots' i]").attr("content")?.trim() || null,
    lang: $("html").attr("lang") ?? null,
    hasViewport: $("meta[name='viewport' i]").length > 0,
    h1,
    h2,
    ogTitle: $("meta[property='og:title' i]").attr("content")?.trim() || null,
    ogImage: $("meta[property='og:image' i]").attr("content")?.trim() || null,
    schemaTypes: [...schemaTypes],
    wordCount: text ? text.split(" ").length : 0,
    imageCount: images.length,
    imagesMissingAlt,
    internalLinks,
    forms,
    ctas: ctas.slice(0, 15),
    heroText: mainText.slice(0, 300) || null,
    questionHeadings: headings.filter((h) => h.endsWith("?") || /^(how|what|why|when|where|who|can|do|does|is|are|should)\b/i.test(h)).slice(0, 15),
    telLinks,
    mailtoLinks,
    text: text.slice(0, 6000),
  };
}

/** Same-origin links from a page, labelled with their anchor text. */
export function internalLinks(html: string, pageUrl: string): Array<{ url: string; label: string }> {
  const $ = cheerio.load(html);
  const base = new URL(pageUrl);
  const out = new Map<string, string>();
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    if (/^(mailto|tel|javascript|sms|whatsapp):/i.test(href) || href.startsWith("#")) return;
    try {
      const u = new URL(href, base);
      if (u.origin !== base.origin) return;
      if (/\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|mp4|mp3)$/i.test(u.pathname)) return;
      if (/\/(wp-admin|wp-login|cart|checkout|account|login|signin|tag|author|feed)\b/i.test(u.pathname)) return;
      u.hash = "";
      u.search = "";
      const key = u.toString();
      if (!out.has(key)) out.set(key, $(el).text().replace(/\s+/g, " ").trim().slice(0, 80));
    } catch {
      /* ignore */
    }
  });
  return [...out].map(([url, label]) => ({ url, label }));
}

/** Detect the site builder / CMS from the raw HTML. */
export function detectPlatform(html: string): string | null {
  const h = html.toLowerCase();
  if (h.includes("wp-content") || h.includes("wp-includes")) return "WordPress";
  if (h.includes("cdn.shopify.com") || h.includes("shopify.theme")) return "Shopify";
  if (h.includes("static.wixstatic.com") || h.includes("wix.com")) return "Wix";
  if (h.includes("squarespace.com") || h.includes("static1.squarespace")) return "Squarespace";
  if (h.includes("webflow.com") || h.includes("data-wf-page")) return "Webflow";
  if (h.includes("godaddy") && h.includes("website builder")) return "GoDaddy Website Builder";
  if (h.includes("duda") || h.includes("dudamobile")) return "Duda";
  if (h.includes("__next") || h.includes("_next/static")) return "Next.js (custom)";
  return null;
}

/** Marketing / tooling signals from the raw HTML of all crawled pages. */
export function detectSignals(html: string) {
  const h = html.toLowerCase();
  const chat = [
    ["Intercom", "intercom"],
    ["Drift", "drift.com"],
    ["Tawk.to", "tawk.to"],
    ["Crisp", "crisp.chat"],
    ["Tidio", "tidio"],
    ["LiveChat", "livechatinc"],
    ["HubSpot chat", "hs-scripts"],
    ["Zendesk", "zdassets"],
    ["Facebook Messenger", "fb-customerchat"],
    ["WhatsApp", "wa.me/"],
  ].find(([, k]) => h.includes(k!))?.[0];
  const booking = [
    ["Calendly", "calendly.com"],
    ["Acuity", "acuityscheduling"],
    ["Square Appointments", "squareup.com/appointments"],
    ["Housecall Pro", "housecallpro"],
    ["Jobber", "getjobber"],
    ["ServiceTitan", "servicetitan"],
    ["Booksy", "booksy"],
    ["Vagaro", "vagaro"],
    ["OpenTable", "opentable"],
    ["Zocdoc", "zocdoc"],
  ].find(([, k]) => h.includes(k!))?.[0];
  return {
    metaPixel: /connect\.facebook\.net\/[^"']*fbevents|fbq\(\s*['"]init/.test(h),
    googleAnalytics: /gtag\(|google-analytics\.com|googletagmanager\.com\/gtag/.test(h),
    googleTagManager: /googletagmanager\.com\/gtm\.js|gtm-[a-z0-9]{5,}/.test(h),
    chatWidget: chat ?? null,
    bookingTool: booking ?? null,
    reviewsWidget: /elfsight|trustindex|birdeye|podium|reviews\.io|trustpilot|yotpo|grade\.us|embedsocial/.test(h),
  };
}
