/**
 * Fluxverge Audit Writer — database schema (Drizzle ORM + Postgres).
 * After changing this file run:  pnpm db:generate && pnpm db:migrate
 */
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { BrandSettings } from "@/lib/settings-schema";
import type { BusinessInfo, CrawlSummary, PageSpeedResult, Scores } from "@/lib/audit/types";
import { CATEGORIES, SERVICES } from "@/lib/constants";
export { CATEGORIES, SERVICES };

const id = () =>
  text("id")
    .primaryKey()
    .default(sql`gen_random_uuid()::text`);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const roleEnum = pgEnum("role", ["ADMIN", "MEMBER"]);

export const LEAD_STATUSES = [
  "IMPORTED",
  "PENDING_AUDIT",
  "AUDITING",
  "AUDITED",
  "EMAIL_GENERATED",
  "AWAITING_APPROVAL",
  "APPROVED",
  "EXPORTED",
  "REJECTED",
  "SKIPPED",
  "FAILED",
] as const;
export const leadStatusEnum = pgEnum("lead_status", LEAD_STATUSES);

export const auditStatusEnum = pgEnum("audit_status", ["QUEUED", "RUNNING", "COMPLETED", "LIMITED", "FAILED"]);
export const serviceEnum = pgEnum("service", SERVICES);
export const categoryEnum = pgEnum("finding_category", CATEGORIES);
export const severityEnum = pgEnum("severity", ["CRITICAL", "HIGH", "MEDIUM", "MINOR"]);
export const findingKindEnum = pgEnum("finding_kind", ["OBSERVED", "OPPORTUNITY"]);
export const emailStatusEnum = pgEnum("email_status", ["GENERATING", "AWAITING_APPROVAL", "APPROVED", "REJECTED", "SKIPPED", "EXPORTED", "FAILED"]);
export const spamRiskEnum = pgEnum("spam_risk", ["LOW", "MEDIUM", "HIGH"]);
export const priorityEnum = pgEnum("priority", ["HOT", "WARM", "LOW"]);

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name"),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull().default("MEMBER"),
  createdAt: createdAt(),
});

/** Single-row table holding Fluxverge's brand + email settings. */
export const settings = pgTable("settings", {
  id: text("id").primaryKey().default("default"),
  data: jsonb("data").$type<BrandSettings>().notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const imports = pgTable("imports", {
  id: id(),
  fileName: text("file_name").notNull(),
  headers: text("headers").array().notNull(),
  rows: jsonb("rows").$type<Record<string, string>[]>().notNull(), // raw rows, kept until confirmed
  mapping: jsonb("mapping").$type<Record<string, string | null>>(),
  status: text("status").notNull().default("PENDING"), // PENDING | IMPORTED
  importedCount: integer("imported_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  createdById: text("created_by_id").references(() => users.id),
  createdAt: createdAt(),
});

export const leads = pgTable(
  "leads",
  {
    id: id(),
    importId: text("import_id").references(() => imports.id, { onDelete: "set null" }),
    contactName: text("contact_name"),
    email: text("email").notNull(),
    companyName: text("company_name"),
    website: text("website"),
    domain: text("domain"),
    location: text("location"),
    industry: text("industry"),
    phone: text("phone"),
    linkedinUrl: text("linkedin_url"),
    notes: text("notes"),
    status: leadStatusEnum("status").notNull().default("IMPORTED"),
    issues: text("issues").array().notNull().default(sql`'{}'::text[]`), // validation warnings
    auditId: text("audit_id"),
    priority: priorityEnum("priority"),
    priorityScore: integer("priority_score"),
    priorityReason: text("priority_reason"),
    serviceOverride: serviceEnum("service_override"), // set when a human changes the recommendation
    lastContactAt: ts("last_contact_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("leads_email_uq").on(t.email),
    index("leads_domain_idx").on(t.domain),
    index("leads_status_idx").on(t.status),
    index("leads_created_idx").on(t.createdAt),
  ],
);

/** One audit of one website. Reused across leads that share a domain (cache). */
export const audits = pgTable(
  "audits",
  {
    id: id(),
    domain: text("domain").notNull(),
    url: text("url").notNull(),
    status: auditStatusEnum("status").notNull().default("QUEUED"),
    stage: text("stage"), // human-readable current step
    limitedReason: text("limited_reason"),
    error: text("error"),
    pagesCrawled: integer("pages_crawled").notNull().default(0),
    crawl: jsonb("crawl").$type<CrawlSummary>(),
    businessInfo: jsonb("business_info").$type<BusinessInfo>(),
    pagespeed: jsonb("pagespeed").$type<PageSpeedResult>(),
    scores: jsonb("scores").$type<Scores>(),
    overallScore: integer("overall_score"),
    primaryService: serviceEnum("primary_service"),
    secondaryService: serviceEnum("secondary_service"),
    recommendationReason: text("recommendation_reason"),
    confidence: text("confidence"), // HIGH | MEDIUM | LOW
    summary: text("summary"),
    aiMode: text("ai_mode"), // anthropic | mock
    costUsd: doublePrecision("cost_usd").notNull().default(0),
    createdAt: createdAt(),
    completedAt: ts("completed_at"),
  },
  (t) => [index("audits_domain_idx").on(t.domain, t.createdAt)],
);

export const auditFindings = pgTable(
  "audit_findings",
  {
    id: id(),
    auditId: text("audit_id")
      .notNull()
      .references(() => audits.id, { onDelete: "cascade" }),
    category: categoryEnum("category").notNull(),
    severity: severityEnum("severity").notNull(),
    kind: findingKindEnum("kind").notNull(),
    title: text("title").notNull(),
    ownerImpact: text("owner_impact"), // plain-language "what it costs the owner"
    evidence: text("evidence").notNull(), // what was actually seen
    evidenceUrl: text("evidence_url"),
    evidenceLocation: text("evidence_location"), // e.g. "Homepage hero", "<title>"
    recommendation: text("recommendation"),
    confidence: doublePrecision("confidence").notNull().default(1),
    source: text("source").notNull(), // rule | ai | pagespeed
    verified: boolean("verified").notNull().default(true), // evidence matched crawled content
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("audit_findings_audit_idx").on(t.auditId)],
);

export const campaigns = pgTable("campaigns", {
  id: id(),
  name: text("name").notNull(),
  tone: text("tone").notNull().default("CONVERSATIONAL"),
  length: text("length").notNull().default("SHORT"),
  minScore: integer("min_score"),
  service: serviceEnum("service"),
  locationFilter: text("location_filter"),
  industryFilter: text("industry_filter"),
  status: text("status").notNull().default("ACTIVE"),
  createdById: text("created_by_id").references(() => users.id),
  createdAt: createdAt(),
});

export const emails = pgTable(
  "emails",
  {
    id: id(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    auditId: text("audit_id").references(() => audits.id, { onDelete: "set null" }),
    campaignId: text("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
    service: serviceEnum("service"),
    status: emailStatusEnum("status").notNull().default("GENERATING"),
    selectedVariant: text("selected_variant"), // A | B | C
    subject: text("subject"),
    body: text("body"),
    editedByUser: boolean("edited_by_user").notNull().default(false),
    personalizationScore: integer("personalization_score"),
    accuracyScore: integer("accuracy_score"),
    spamRisk: spamRiskEnum("spam_risk"),
    qualityIssues: jsonb("quality_issues").$type<string[]>(),
    note: text("note"),
    error: text("error"),
    approvedAt: ts("approved_at"),
    approvedById: text("approved_by_id").references(() => users.id),
    exportedAt: ts("exported_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("emails_lead_idx").on(t.leadId), index("emails_status_idx").on(t.status), index("emails_campaign_idx").on(t.campaignId)],
);

export const emailVariants = pgTable(
  "email_variants",
  {
    id: id(),
    emailId: text("email_id")
      .notNull()
      .references(() => emails.id, { onDelete: "cascade" }),
    label: text("label").notNull(), // A | B | C
    style: text("style").notNull(), // direct | consultative | curiosity
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    findingIds: text("finding_ids").array().notNull().default(sql`'{}'::text[]`),
    personalizationScore: integer("personalization_score"),
    accuracyScore: integer("accuracy_score"),
    spamRisk: spamRiskEnum("spam_risk"),
    issues: jsonb("issues").$type<string[]>(),
  },
  (t) => [index("email_variants_email_idx").on(t.emailId)],
);

export const activity = pgTable(
  "activity",
  {
    id: id(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    message: text("message").notNull(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("activity_lead_idx").on(t.leadId, t.createdAt)],
);

/** Every AI / paid API call, for cost tracking per lead, audit and month. */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: id(),
    provider: text("provider").notNull(), // anthropic | mock | pagespeed
    module: text("module").notNull(), // business_intel | site_analyzer | email_writer | email_quality ...
    model: text("model"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costUsd: doublePrecision("cost_usd").notNull().default(0),
    leadId: text("lead_id").references(() => leads.id, { onDelete: "set null" }),
    auditId: text("audit_id").references(() => audits.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("ai_usage_created_idx").on(t.createdAt), index("ai_usage_audit_idx").on(t.auditId)],
);

export const leadsRelations = relations(leads, ({ one, many }) => ({
  audit: one(audits, { fields: [leads.auditId], references: [audits.id] }),
  emails: many(emails),
  activity: many(activity),
}));
export const auditsRelations = relations(audits, ({ many }) => ({ findings: many(auditFindings) }));
export const auditFindingsRelations = relations(auditFindings, ({ one }) => ({
  audit: one(audits, { fields: [auditFindings.auditId], references: [audits.id] }),
}));
export const emailsRelations = relations(emails, ({ one, many }) => ({
  lead: one(leads, { fields: [emails.leadId], references: [leads.id] }),
  variants: many(emailVariants),
  campaign: one(campaigns, { fields: [emails.campaignId], references: [campaigns.id] }),
}));
export const emailVariantsRelations = relations(emailVariants, ({ one }) => ({
  email: one(emails, { fields: [emailVariants.emailId], references: [emails.id] }),
}));
export const activityRelations = relations(activity, ({ one }) => ({
  lead: one(leads, { fields: [activity.leadId], references: [leads.id] }),
}));

export type Lead = typeof leads.$inferSelect;
export type Audit = typeof audits.$inferSelect;
export type AuditFinding = typeof auditFindings.$inferSelect;
export type NewFinding = typeof auditFindings.$inferInsert;
export type Email = typeof emails.$inferSelect;
export type EmailVariant = typeof emailVariants.$inferSelect;
export type Campaign = typeof campaigns.$inferSelect;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export type Service = (typeof SERVICES)[number];
export type Category = (typeof CATEGORIES)[number];
export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "MINOR";
