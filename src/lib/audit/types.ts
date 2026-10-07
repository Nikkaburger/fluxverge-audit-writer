/** Shapes stored in the audits table (jsonb columns). */

export interface PageData {
  url: string;
  path: string;
  type: PageType;
  status: number;
  title: string | null;
  metaDescription: string | null;
  canonical: string | null;
  robotsMeta: string | null;
  lang: string | null;
  hasViewport: boolean;
  h1: string[];
  h2: string[];
  ogTitle: string | null;
  ogImage: string | null;
  schemaTypes: string[];
  wordCount: number;
  imageCount: number;
  imagesMissingAlt: number;
  internalLinks: number;
  forms: FormInfo[];
  ctas: string[]; // button / prominent link texts, in page order
  heroText: string | null; // first ~300 chars of visible text
  questionHeadings: string[]; // headings phrased as questions (FAQ-like)
  telLinks: number;
  mailtoLinks: number;
  text: string; // visible text, trimmed to a few thousand chars (used as evidence source)
}

export type PageType = "home" | "about" | "services" | "contact" | "blog" | "pricing" | "faq" | "team" | "location" | "other";

export interface FormInfo {
  purpose: "contact" | "quote" | "booking" | "newsletter" | "search" | "other";
  fields: number;
}

export interface CrawlSummary {
  startUrl: string;
  finalUrl: string;
  platform: string | null; // WordPress, Shopify, Wix, Squarespace, Webflow, ...
  https: boolean;
  robotsTxt: boolean;
  sitemap: boolean;
  pages: PageData[];
  brokenLinks: Array<{ url: string; status: number | string; foundOn: string }>;
  signals: {
    metaPixel: boolean;
    googleAnalytics: boolean;
    googleTagManager: boolean;
    chatWidget: string | null;
    bookingTool: string | null;
    newsletterSignup: boolean;
    testimonials: boolean;
    reviewsWidget: boolean;
    blog: boolean;
    faq: boolean;
    pricingPage: boolean;
    phoneVisible: boolean;
    emailVisible: boolean;
    address: boolean;
    localBusinessSchema: boolean;
    organizationSchema: boolean;
    faqSchema: boolean;
  };
  skipped: string[]; // pages not crawled + reason (robots, errors)
}

export interface BusinessInfo {
  companyName: string | null;
  industry: string | null;
  mainServices: string[];
  location: string | null;
  serviceAreas: string[];
  targetCustomers: string | null;
  primaryOffer: string | null;
  usp: string | null;
  pricingInfo: string | null;
  callsToAction: string[];
  contactMethods: string[];
  phone: string | null;
  email: string | null;
  testimonialsPresent: boolean;
  certificationsOrAwards: string[];
  yearsInBusiness: string | null;
  teamInfo: string | null;
  highValueService: boolean;
}

export interface PageSpeedResult {
  measured: boolean;
  reason?: string; // why not measured
  strategy?: "mobile";
  performance?: number | null; // 0-100
  accessibility?: number | null;
  bestPractices?: number | null;
  seo?: number | null;
  lcpMs?: number | null;
  cls?: number | null;
  tbtMs?: number | null;
  fetchedAt?: string;
}

/** Opportunity scores: higher = bigger opportunity for Fluxverge (= more problems / gaps). */
export interface Scores {
  website: number;
  seo: number;
  geo: number;
  socialAds: number;
  automation: number;
  emailMarketing: number;
  brand: number;
  overall: number;
}
