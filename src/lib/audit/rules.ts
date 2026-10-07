/**
 * Deterministic audit checks. Every finding here is backed by something we
 * actually read on the site (or measured), so it is always "verified".
 * Wording follows the house style: plain words, written for the owner.
 */
import type { Category, Severity } from "@/db/schema";
import { isWeakCta } from "./extract";
import type { CrawlSummary, PageData, PageSpeedResult } from "./types";

export interface DraftFinding {
  category: Category;
  severity: Severity;
  kind: "OBSERVED" | "OPPORTUNITY";
  title: string;
  ownerImpact: string;
  evidence: string;
  evidenceUrl: string | null;
  evidenceLocation: string | null;
  recommendation: string;
  confidence: number;
  source: "rule" | "ai" | "pagespeed";
  verified: boolean;
}

export interface LeadContext {
  companyName: string | null;
  location: string | null; // "Houston, TX"
  industry: string | null;
}

const q = (s: string | null | undefined, n = 120) => (s ? `"${s.length > n ? `${s.slice(0, n)}…` : s}"` : "(none)");

/** First word of the city, lowercased, e.g. "Houston, TX" → "houston"; "New York, NY" → "new york". */
export function cityOf(location: string | null): string | null {
  if (!location) return null;
  const city = location.split(",")[0]?.trim().toLowerCase();
  return city && city.length >= 3 ? city : null;
}

export function ruleFindings(crawl: CrawlSummary, lead: LeadContext, psi: PageSpeedResult | null): DraftFinding[] {
  const out: DraftFinding[] = [];
  const add = (f: Omit<DraftFinding, "source" | "verified" | "confidence"> & { confidence?: number }) =>
    out.push({ confidence: 0.95, source: "rule", verified: true, ...f });

  const home = crawl.pages[0]!;
  const pages = crawl.pages;
  const city = cityOf(lead.location);
  const s = crawl.signals;
  const homeTitle = home.title ?? "";
  const homeH1 = home.h1[0] ?? "";

  // ---------- SEO ----------
  if (home.robotsMeta && /noindex/i.test(home.robotsMeta)) {
    add({ category: "SEO", severity: "CRITICAL", kind: "OBSERVED", title: "Homepage is hidden from Google", ownerImpact: "Google is told not to show your homepage in search at all, so people searching for you may not find it.", evidence: `Robots meta tag on the homepage reads ${q(home.robotsMeta)}`, evidenceUrl: home.url, evidenceLocation: "<meta name=robots>", recommendation: "Remove the noindex instruction from the homepage." });
  }
  if (!homeTitle) {
    add({ category: "SEO", severity: "CRITICAL", kind: "OBSERVED", title: "Homepage has no page title", ownerImpact: "Search engines have nothing clear to show as your listing headline.", evidence: "The homepage has no <title> tag.", evidenceUrl: home.url, evidenceLocation: "<title>", recommendation: "Add a title that names your main service and city." });
  } else if (city && !homeTitle.toLowerCase().includes(city) && !homeH1.toLowerCase().includes(city)) {
    add({ category: "SEO", severity: "HIGH", kind: "OBSERVED", title: `Homepage doesn't mention ${titleCase(city)} where search engines look first`, ownerImpact: `People searching for your service "in ${titleCase(city)}" are more likely to find competitors whose pages say the city plainly.`, evidence: `Homepage title is ${q(homeTitle)} and the main heading is ${q(homeH1 || null)}. Neither mentions ${titleCase(city)}.`, evidenceUrl: home.url, evidenceLocation: "<title> and <h1>", recommendation: `Put the main service and "${titleCase(city)}" in the homepage title and main heading.` });
  }
  if (homeTitle && (homeTitle.length > 65 || homeTitle.length < 15)) {
    add({ category: "SEO", severity: "MINOR", kind: "OBSERVED", title: homeTitle.length > 65 ? "Homepage title gets cut off in Google" : "Homepage title is very short", ownerImpact: "The headline people see in search results is less clear than it could be.", evidence: `Title is ${homeTitle.length} characters: ${q(homeTitle)}`, evidenceUrl: home.url, evidenceLocation: "<title>", recommendation: "Keep the title around 50–60 characters with the service and city first." });
  }
  const noDesc = pages.filter((p) => !p.metaDescription);
  if (noDesc.length) {
    add({ category: "SEO", severity: noDesc.some((p) => p.type === "home") ? "MEDIUM" : "MINOR", kind: "OBSERVED", title: `${noDesc.length} of ${pages.length} pages have no search description`, ownerImpact: "Google writes its own snippet for these pages, which is often less convincing than one you choose.", evidence: `No meta description on: ${noDesc.map((p) => p.path).slice(0, 5).join(", ")}`, evidenceUrl: noDesc[0]!.url, evidenceLocation: "<meta name=description>", recommendation: "Write a one-sentence description for each important page that says what you do and where." });
  }
  if (!home.h1.length) {
    add({ category: "SEO", severity: "HIGH", kind: "OBSERVED", title: "Homepage has no main heading", ownerImpact: "Visitors and search engines don't get a clear one-line answer to 'what is this business?'.", evidence: "No <h1> heading found on the homepage.", evidenceUrl: home.url, evidenceLocation: "<h1>", recommendation: "Add one clear main heading that names the service and city." });
  } else if (home.h1.length > 1) {
    add({ category: "SEO", severity: "MINOR", kind: "OBSERVED", title: "Homepage has several main headings", ownerImpact: "The page's main topic is less clear to search engines.", evidence: `${home.h1.length} <h1> headings: ${home.h1.slice(0, 3).map((h) => q(h, 50)).join(", ")}`, evidenceUrl: home.url, evidenceLocation: "<h1>", recommendation: "Keep one main heading and turn the others into subheadings." });
  }
  const titles = new Map<string, string[]>();
  pages.forEach((p) => p.title && titles.set(p.title, [...(titles.get(p.title) ?? []), p.path]));
  const dupes = [...titles].filter(([, paths]) => paths.length > 1);
  if (dupes.length) {
    add({ category: "SEO", severity: "MEDIUM", kind: "OBSERVED", title: "Different pages share the same title", ownerImpact: "Search engines can't tell which page to show for which search.", evidence: dupes.map(([t, paths]) => `${q(t, 60)} used on ${paths.join(", ")}`).join("; "), evidenceUrl: home.url, evidenceLocation: "<title>", recommendation: "Give every page its own title that matches what's on it." });
  }
  const servicePages = pages.filter((p) => p.type === "services");
  if (servicePages.length === 0) {
    add({ category: "SEO", severity: "HIGH", kind: "OPPORTUNITY", title: "No dedicated service pages found", ownerImpact: "Each service a customer searches for needs its own page to show up well. Right now there's nothing focused for those searches to land on.", evidence: `Checked ${pages.length} pages (${pages.map((p) => p.path).join(", ")}). None is a page about a specific service.`, evidenceUrl: home.url, evidenceLocation: "Site navigation", recommendation: "Create one page per main service, each naming the service and city." });
  }
  if (home.wordCount < 250) {
    add({ category: "SEO", severity: "MEDIUM", kind: "OBSERVED", title: "Very little text on the homepage", ownerImpact: "There isn't much for search engines or AI tools to understand and quote about your business.", evidence: `About ${home.wordCount} words of visible text on the homepage.`, evidenceUrl: home.url, evidenceLocation: "Homepage body", recommendation: "Add clear sections on services, area served, why choose you, and FAQs." });
  }
  if (!crawl.sitemap) {
    add({ category: "SEO", severity: "MEDIUM", kind: "OBSERVED", title: "No sitemap found", ownerImpact: "Google may be slower to find new or updated pages.", evidence: `No sitemap at /sitemap.xml${crawl.robotsTxt ? " or listed in robots.txt" : ""}.`, evidenceUrl: `${new URL(crawl.finalUrl).origin}/sitemap.xml`, evidenceLocation: "/sitemap.xml", recommendation: "Publish an XML sitemap and submit it in Google Search Console." });
  }
  const imgs = pages.reduce((a, p) => a + p.imageCount, 0);
  const noAlt = pages.reduce((a, p) => a + p.imagesMissingAlt, 0);
  if (noAlt >= 5 && noAlt / Math.max(imgs, 1) > 0.3) {
    add({ category: "SEO", severity: "MINOR", kind: "OBSERVED", title: "Most images have no description", ownerImpact: "Images can't help you show up in image search, and screen-reader users miss them.", evidence: `${noAlt} of ${imgs} images have no alt text.`, evidenceUrl: home.url, evidenceLocation: "<img alt>", recommendation: "Add short descriptive alt text to images." });
  }
  if (!home.ogTitle && !home.ogImage) {
    add({ category: "SEO", severity: "MINOR", kind: "OBSERVED", title: "Links to the site look plain when shared", ownerImpact: "When someone shares your site on Facebook or in a message, it shows without a proper title or image.", evidence: "No Open Graph title or image tags on the homepage.", evidenceUrl: home.url, evidenceLocation: "<meta property=og:*>", recommendation: "Add Open Graph tags with a title and a good image." });
  }
  if (!crawl.https && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(crawl.finalUrl)) {
    add({ category: "UX", severity: "HIGH", kind: "OBSERVED", title: "Site isn't secure (no HTTPS)", ownerImpact: "Browsers show a 'Not secure' warning, which makes visitors trust the business less.", evidence: `Site loads at ${crawl.finalUrl}`, evidenceUrl: crawl.finalUrl, evidenceLocation: "Address bar", recommendation: "Turn on HTTPS (free with most hosts)." });
  }
  if (crawl.brokenLinks.length) {
    add({ category: "UX", severity: "MEDIUM", kind: "OBSERVED", title: `${crawl.brokenLinks.length} broken link${crawl.brokenLinks.length > 1 ? "s" : ""} in the menu or homepage`, ownerImpact: "Visitors who click these hit a dead end, which looks careless and loses them.", evidence: crawl.brokenLinks.map((b) => `${new URL(b.url).pathname} → ${b.status}`).join(", "), evidenceUrl: crawl.brokenLinks[0]!.url, evidenceLocation: "Homepage links", recommendation: "Fix or remove the broken links." });
  }

  // ---------- GEO (AI search) ----------
  if (!s.localBusinessSchema && !s.organizationSchema) {
    add({ category: "GEO", severity: "HIGH", kind: "OBSERVED", title: "No business details in machine-readable form", ownerImpact: "Search engines and AI assistants have to guess your name, address, hours and services instead of reading them directly. That lowers your chances of being shown or cited.", evidence: `No LocalBusiness or Organization structured data on ${pages.length} pages checked.`, evidenceUrl: home.url, evidenceLocation: "JSON-LD / schema.org", recommendation: "Add LocalBusiness structured data with name, address, phone, hours, services and area served." });
  }
  if (!s.faq) {
    add({ category: "GEO", severity: "HIGH", kind: "OPPORTUNITY", title: "No answers to common customer questions", ownerImpact: "People increasingly ask AI tools questions like 'how much does X cost' or 'who's the best X near me'. Pages that answer those questions plainly are the ones that get quoted.", evidence: `No FAQ page or question-style headings found on ${pages.length} pages checked.`, evidenceUrl: home.url, evidenceLocation: "Site-wide", recommendation: "Add an FAQ section answering the 8–10 questions customers ask most, with FAQ structured data." });
  }
  if (!pages.some((p) => p.type === "about")) {
    add({ category: "GEO", severity: "MEDIUM", kind: "OBSERVED", title: "No About page found", ownerImpact: "Customers and AI tools look for who's behind a business before trusting it.", evidence: "No About page linked from the homepage.", evidenceUrl: home.url, evidenceLocation: "Navigation", recommendation: "Add an About page with your story, experience, team and credentials." });
  }
  if (!s.testimonials && !s.reviewsWidget) {
    add({ category: "GEO", severity: "MEDIUM", kind: "OBSERVED", title: "No customer reviews or testimonials on the site", ownerImpact: "Visitors have no proof from other customers, and AI tools have fewer trust signals to go on.", evidence: `No testimonials or review widgets found on ${pages.length} pages.`, evidenceUrl: home.url, evidenceLocation: "Site-wide", recommendation: "Show a few real reviews (for example from Google) on the homepage and service pages." });
  }
  if (city && !pages.some((p) => p.text.toLowerCase().includes(city))) {
    add({ category: "GEO", severity: "HIGH", kind: "OBSERVED", title: `The site never mentions ${titleCase(city)}`, ownerImpact: `Search engines and AI tools can't easily tell that you serve ${titleCase(city)}.`, evidence: `"${titleCase(city)}" does not appear in the text of the ${pages.length} pages checked.`, evidenceUrl: home.url, evidenceLocation: "Site-wide", recommendation: "Say clearly which city and areas you serve, on the homepage and service pages." });
  }

  // ---------- UX / conversion ----------
  if (!home.hasViewport) {
    add({ category: "UX", severity: "CRITICAL", kind: "OBSERVED", title: "Site isn't set up for phones", ownerImpact: "On a phone the page shows zoomed out with tiny text. Most local customers browse on phones, and many will leave.", evidence: "No mobile viewport tag on the homepage.", evidenceUrl: home.url, evidenceLocation: "<meta name=viewport>", recommendation: "Rebuild or update the site with a mobile-friendly (responsive) layout." });
  }
  const topCtas = home.ctas.slice(0, 4);
  if (!topCtas.length) {
    add({ category: "UX", severity: "HIGH", kind: "OBSERVED", title: "No clear call-to-action button on the homepage", ownerImpact: "Visitors who are ready to call or book aren't shown an obvious next step.", evidence: "No buttons or button-style links found on the homepage.", evidenceUrl: home.url, evidenceLocation: "Homepage", recommendation: "Add a prominent button near the top like 'Get a Free Quote' or 'Book a Visit'." });
  } else if (topCtas.every(isWeakCta)) {
    add({ category: "UX", severity: "HIGH", kind: "OBSERVED", title: "Main buttons don't ask visitors to act", ownerImpact: "Buttons like 'Learn More' don't move people toward calling or booking, so fewer visitors turn into enquiries.", evidence: `Homepage buttons: ${topCtas.map((c) => q(c, 30)).join(", ")}`, evidenceUrl: home.url, evidenceLocation: "Homepage buttons", recommendation: "Use action buttons that say what happens next, like 'Get a Free Estimate'." });
  }
  const hasContactForm = pages.some((p) => p.forms.some((f) => ["contact", "quote", "booking"].includes(f.purpose)));
  if (!hasContactForm && !s.bookingTool) {
    add({ category: "UX", severity: "HIGH", kind: "OBSERVED", title: "No way to send an enquiry online", ownerImpact: "Customers who don't want to call right now have no easy way to reach you, especially after hours.", evidence: `No contact, quote or booking form found on ${pages.length} pages.`, evidenceUrl: pages.find((p) => p.type === "contact")?.url ?? home.url, evidenceLocation: "Contact page", recommendation: "Add a short enquiry form (name, phone, what you need)." });
  }
  const bigForm = pages.flatMap((p) => p.forms.map((f) => ({ p, f }))).find(({ f }) => f.fields > 8 && f.purpose !== "newsletter");
  if (bigForm) {
    add({ category: "UX", severity: "MEDIUM", kind: "OBSERVED", title: "Enquiry form asks for a lot", ownerImpact: "Long forms put people off, so some start and never send.", evidence: `A ${bigForm.f.purpose} form on ${bigForm.p.path} has ${bigForm.f.fields} fields.`, evidenceUrl: bigForm.p.url, evidenceLocation: "Form", recommendation: "Cut the form to 3–5 fields and ask the rest later." });
  }
  if (!pages.some((p) => p.telLinks > 0) && s.phoneVisible) {
    add({ category: "UX", severity: "MEDIUM", kind: "OBSERVED", title: "Phone number can't be tapped to call", ownerImpact: "Mobile visitors have to copy the number by hand, and some won't bother.", evidence: "A phone number appears in the text, but there are no tap-to-call (tel:) links.", evidenceUrl: home.url, evidenceLocation: "Header / contact section", recommendation: "Make the phone number a tap-to-call link in the header." });
  }
  if (psi?.measured) {
    if ((psi.performance ?? 100) < 50) {
      add({ category: "UX", severity: "HIGH", kind: "OBSERVED", title: "Homepage is slow on mobile", ownerImpact: "Slow pages lose visitors before they see anything.", evidence: `Google PageSpeed mobile performance score: ${psi.performance}/100${psi.lcpMs ? `, main content loads in ${(psi.lcpMs / 1000).toFixed(1)}s` : ""}.`, evidenceUrl: home.url, evidenceLocation: "PageSpeed Insights (mobile)", recommendation: "Compress images, cut heavy scripts, and use caching.", confidence: 1 });
      out[out.length - 1]!.source = "pagespeed";
    } else if ((psi.lcpMs ?? 0) > 4000) {
      add({ category: "UX", severity: "MEDIUM", kind: "OBSERVED", title: "Main content loads slowly on mobile", ownerImpact: "Visitors wait several seconds before seeing the main content.", evidence: `Largest content appears after ${((psi.lcpMs ?? 0) / 1000).toFixed(1)}s (Google PageSpeed, mobile).`, evidenceUrl: home.url, evidenceLocation: "PageSpeed Insights (mobile)", recommendation: "Optimise the hero image and above-the-fold content.", confidence: 1 });
      out[out.length - 1]!.source = "pagespeed";
    }
  }

  // ---------- Social ads ----------
  if (!s.metaPixel) {
    add({ category: "SOCIAL_ADS", severity: "MEDIUM", kind: "OPPORTUNITY", title: "Can't re-reach website visitors on Facebook or Instagram", ownerImpact: "People who visit but don't call can't be shown a reminder ad later, which is often the cheapest way to win them back.", evidence: "No Meta (Facebook) Pixel found on the pages checked.", evidenceUrl: home.url, evidenceLocation: "Page code", recommendation: "Install the Meta Pixel and set up a simple retargeting campaign." });
  }
  if (!s.googleAnalytics && !s.googleTagManager) {
    add({ category: "SOCIAL_ADS", severity: "MINOR", kind: "OBSERVED", title: "No visitor tracking found", ownerImpact: "There's no way to see which pages or ads bring in enquiries.", evidence: "No Google Analytics or Tag Manager code found.", evidenceUrl: home.url, evidenceLocation: "Page code", recommendation: "Set up Google Analytics 4 with enquiry tracking.", confidence: 0.8 });
  }

  // ---------- AI automation ----------
  if (hasContactForm && !s.chatWidget && !s.bookingTool) {
    add({ category: "AUTOMATION", severity: "MEDIUM", kind: "OPPORTUNITY", title: "Enquiries wait for a person to reply", ownerImpact: "The site has a form but no instant reply, chat or online booking. Leads that wait are more likely to call the next business.", evidence: `A form exists (${pages.flatMap((p) => p.forms).filter((f) => ["contact", "quote", "booking"].includes(f.purpose)).map((f) => f.purpose).join(", ")}) but no chat widget or booking tool was found.`, evidenceUrl: pages.find((p) => p.forms.length)?.url ?? home.url, evidenceLocation: "Contact form", recommendation: "An AI assistant could reply instantly, answer common questions and qualify or book the lead.", confidence: 0.75 });
  }
  const mentionsAppointments = pages.some((p) => /appointment|schedule (a|your)|book (a|your|now)|consultation/i.test(p.text));
  if (mentionsAppointments && !s.bookingTool) {
    add({ category: "AUTOMATION", severity: "MEDIUM", kind: "OPPORTUNITY", title: "Appointments can't be booked online", ownerImpact: "The site talks about appointments, but customers must call or wait for a reply to get one.", evidence: "Pages mention appointments or consultations, and no online booking tool was detected.", evidenceUrl: home.url, evidenceLocation: "Site-wide", recommendation: "Add online booking, or an AI booking assistant that handles it by chat or text.", confidence: 0.7 });
  }

  // ---------- Email marketing ----------
  if (!s.newsletterSignup && hasContactForm) {
    add({ category: "EMAIL", severity: "MINOR", kind: "OPPORTUNITY", title: "No way to stay in touch with visitors who aren't ready yet", ownerImpact: "Visitors who aren't ready to buy today leave with no reason to come back.", evidence: "No email sign-up or lead magnet found.", evidenceUrl: home.url, evidenceLocation: "Site-wide", recommendation: "Offer something useful (a checklist, seasonal tips) in exchange for an email, then follow up automatically.", confidence: 0.7 });
  }

  return out;
}

function titleCase(s: string) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

export const __test = { titleCase };
export type { PageData };
