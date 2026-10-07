/** Enum values shared by the database schema and client components (no server imports here). */
export const SERVICES = ["WEBSITE_DESIGN", "SEO_GEO", "SOCIAL_ADS", "AI_AUTOMATION", "EMAIL_MARKETING", "BRAND_DEVELOPMENT"] as const;
export const CATEGORIES = ["UX", "SEO", "GEO", "SOCIAL_ADS", "AUTOMATION", "EMAIL", "BRAND"] as const;
export type Service = (typeof SERVICES)[number];
export type Category = (typeof CATEGORIES)[number];
