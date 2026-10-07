import type { Category, Service } from "@/lib/constants";

export const SERVICE_LABEL: Record<Service, string> = {
  WEBSITE_DESIGN: "Website Design & Development",
  SEO_GEO: "SEO & GEO",
  SOCIAL_ADS: "Social Media Advertising",
  AI_AUTOMATION: "AI Agents & Automation",
  EMAIL_MARKETING: "Email Marketing",
  BRAND_DEVELOPMENT: "Brand Development",
};

export const SERVICE_SHORT: Record<Service, string> = {
  WEBSITE_DESIGN: "Website",
  SEO_GEO: "SEO & GEO",
  SOCIAL_ADS: "Social Ads",
  AI_AUTOMATION: "AI Automation",
  EMAIL_MARKETING: "Email Mktg",
  BRAND_DEVELOPMENT: "Brand",
};

export const CATEGORY_LABEL: Record<Category, string> = {
  UX: "Website design & UX",
  SEO: "SEO",
  GEO: "AI search (GEO)",
  SOCIAL_ADS: "Social ads",
  AUTOMATION: "AI automation",
  EMAIL: "Email marketing",
  BRAND: "Brand",
};

/** Which service each finding category points to. */
export const CATEGORY_SERVICE: Record<Category, Service> = {
  UX: "WEBSITE_DESIGN",
  SEO: "SEO_GEO",
  GEO: "SEO_GEO",
  SOCIAL_ADS: "SOCIAL_ADS",
  AUTOMATION: "AI_AUTOMATION",
  EMAIL: "EMAIL_MARKETING",
  BRAND: "BRAND_DEVELOPMENT",
};
