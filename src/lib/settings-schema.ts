import { z } from "zod";

export const TONES = ["CONVERSATIONAL", "PROFESSIONAL", "FRIENDLY", "DIRECT", "CONSULTATIVE"] as const;
export const LENGTHS = ["SHORT", "MEDIUM", "LONG"] as const;

export const BrandSettingsSchema = z.object({
  companyName: z.string().trim().min(1).max(100),
  website: z.string().trim().url(),
  senderName: z.string().trim().max(100),
  senderTitle: z.string().trim().max(100),
  services: z.array(z.string().trim().min(1).max(100)).max(12),
  pricingStatement: z.string().trim().max(300),
  includePricing: z.boolean(),
  signature: z.string().trim().max(600),
  physicalAddress: z.string().trim().max(300),
  /** Added after the email body so every email has a simple way to opt out. */
  optOutLine: z.string().trim().max(200),
  /** Real results/case studies the AI may mention. Nothing else may be claimed. */
  proofPoints: z.array(z.string().trim().min(1).max(300)).max(10),
  defaultTone: z.enum(TONES),
  defaultLength: z.enum(LENGTHS),
  minAccuracyToApprove: z.number().int().min(0).max(100),
  auditCacheDays: z.number().int().min(0).max(365),
  maxPagesPerSite: z.number().int().min(1).max(20),
});

export type BrandSettings = z.infer<typeof BrandSettingsSchema>;

export const DEFAULT_SETTINGS: BrandSettings = {
  companyName: "Fluxverge",
  website: "https://fluxverge.com",
  senderName: "",
  senderTitle: "Digital Marketing & Growth",
  services: [
    "Brand Development",
    "Website Design & Development",
    "SEO & GEO",
    "AI Agents & Automation",
    "Email Marketing",
    "Social Media Advertising",
  ],
  pricingStatement: "Pricing is based on project complexity and scope of work.",
  includePricing: false,
  signature: "Best,\n{senderName}\nFluxverge\nDigital Marketing & Growth\nhttps://fluxverge.com",
  physicalAddress: "",
  optOutLine: "If this isn't relevant, just reply \"no thanks\" and I won't follow up.",
  proofPoints: [],
  defaultTone: "CONVERSATIONAL",
  defaultLength: "SHORT",
  minAccuracyToApprove: 80,
  auditCacheDays: 14,
  maxPagesPerSite: 10,
};
