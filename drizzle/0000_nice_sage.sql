CREATE TYPE "public"."audit_status" AS ENUM('QUEUED', 'RUNNING', 'COMPLETED', 'LIMITED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."finding_category" AS ENUM('UX', 'SEO', 'GEO', 'SOCIAL_ADS', 'AUTOMATION', 'EMAIL', 'BRAND');--> statement-breakpoint
CREATE TYPE "public"."email_status" AS ENUM('GENERATING', 'AWAITING_APPROVAL', 'APPROVED', 'REJECTED', 'SKIPPED', 'EXPORTED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."finding_kind" AS ENUM('OBSERVED', 'OPPORTUNITY');--> statement-breakpoint
CREATE TYPE "public"."lead_status" AS ENUM('IMPORTED', 'PENDING_AUDIT', 'AUDITING', 'AUDITED', 'EMAIL_GENERATED', 'AWAITING_APPROVAL', 'APPROVED', 'EXPORTED', 'REJECTED', 'SKIPPED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."priority" AS ENUM('HOT', 'WARM', 'LOW');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('ADMIN', 'MEMBER');--> statement-breakpoint
CREATE TYPE "public"."service" AS ENUM('WEBSITE_DESIGN', 'SEO_GEO', 'SOCIAL_ADS', 'AI_AUTOMATION', 'EMAIL_MARKETING', 'BRAND_DEVELOPMENT');--> statement-breakpoint
CREATE TYPE "public"."severity" AS ENUM('CRITICAL', 'HIGH', 'MEDIUM', 'MINOR');--> statement-breakpoint
CREATE TYPE "public"."spam_risk" AS ENUM('LOW', 'MEDIUM', 'HIGH');--> statement-breakpoint
CREATE TABLE "activity" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"lead_id" text NOT NULL,
	"type" text NOT NULL,
	"message" text NOT NULL,
	"user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_usage" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"provider" text NOT NULL,
	"module" text NOT NULL,
	"model" text,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cost_usd" double precision DEFAULT 0 NOT NULL,
	"lead_id" text,
	"audit_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_findings" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"audit_id" text NOT NULL,
	"category" "finding_category" NOT NULL,
	"severity" "severity" NOT NULL,
	"kind" "finding_kind" NOT NULL,
	"title" text NOT NULL,
	"owner_impact" text,
	"evidence" text NOT NULL,
	"evidence_url" text,
	"evidence_location" text,
	"recommendation" text,
	"confidence" double precision DEFAULT 1 NOT NULL,
	"source" text NOT NULL,
	"verified" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audits" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"domain" text NOT NULL,
	"url" text NOT NULL,
	"status" "audit_status" DEFAULT 'QUEUED' NOT NULL,
	"stage" text,
	"limited_reason" text,
	"error" text,
	"pages_crawled" integer DEFAULT 0 NOT NULL,
	"crawl" jsonb,
	"business_info" jsonb,
	"pagespeed" jsonb,
	"scores" jsonb,
	"overall_score" integer,
	"primary_service" "service",
	"secondary_service" "service",
	"recommendation_reason" text,
	"confidence" text,
	"summary" text,
	"ai_mode" text,
	"cost_usd" double precision DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"name" text NOT NULL,
	"tone" text DEFAULT 'CONVERSATIONAL' NOT NULL,
	"length" text DEFAULT 'SHORT' NOT NULL,
	"min_score" integer,
	"service" "service",
	"location_filter" text,
	"industry_filter" text,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_variants" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"email_id" text NOT NULL,
	"label" text NOT NULL,
	"style" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"finding_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"personalization_score" integer,
	"accuracy_score" integer,
	"spam_risk" "spam_risk",
	"issues" jsonb
);
--> statement-breakpoint
CREATE TABLE "emails" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"lead_id" text NOT NULL,
	"audit_id" text,
	"campaign_id" text,
	"service" "service",
	"status" "email_status" DEFAULT 'GENERATING' NOT NULL,
	"selected_variant" text,
	"subject" text,
	"body" text,
	"edited_by_user" boolean DEFAULT false NOT NULL,
	"personalization_score" integer,
	"accuracy_score" integer,
	"spam_risk" "spam_risk",
	"quality_issues" jsonb,
	"note" text,
	"error" text,
	"approved_at" timestamp with time zone,
	"approved_by_id" text,
	"exported_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "imports" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"file_name" text NOT NULL,
	"headers" text[] NOT NULL,
	"rows" jsonb NOT NULL,
	"mapping" jsonb,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"imported_count" integer DEFAULT 0 NOT NULL,
	"skipped_count" integer DEFAULT 0 NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"import_id" text,
	"contact_name" text,
	"email" text NOT NULL,
	"company_name" text,
	"website" text,
	"domain" text,
	"location" text,
	"industry" text,
	"phone" text,
	"linkedin_url" text,
	"notes" text,
	"status" "lead_status" DEFAULT 'IMPORTED' NOT NULL,
	"issues" text[] DEFAULT '{}'::text[] NOT NULL,
	"audit_id" text,
	"priority" "priority",
	"priority_score" integer,
	"priority_reason" text,
	"service_override" "service",
	"last_contact_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"password_hash" text NOT NULL,
	"role" "role" DEFAULT 'MEMBER' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_audit_id_audits_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."audits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_findings" ADD CONSTRAINT "audit_findings_audit_id_audits_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."audits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_variants" ADD CONSTRAINT "email_variants_email_id_emails_id_fk" FOREIGN KEY ("email_id") REFERENCES "public"."emails"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_audit_id_audits_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."audits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emails" ADD CONSTRAINT "emails_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_lead_idx" ON "activity" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_usage_created_idx" ON "ai_usage" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ai_usage_audit_idx" ON "ai_usage" USING btree ("audit_id");--> statement-breakpoint
CREATE INDEX "audit_findings_audit_idx" ON "audit_findings" USING btree ("audit_id");--> statement-breakpoint
CREATE INDEX "audits_domain_idx" ON "audits" USING btree ("domain","created_at");--> statement-breakpoint
CREATE INDEX "email_variants_email_idx" ON "email_variants" USING btree ("email_id");--> statement-breakpoint
CREATE INDEX "emails_lead_idx" ON "emails" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "emails_status_idx" ON "emails" USING btree ("status");--> statement-breakpoint
CREATE INDEX "emails_campaign_idx" ON "emails" USING btree ("campaign_id");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_email_uq" ON "leads" USING btree ("email");--> statement-breakpoint
CREATE INDEX "leads_domain_idx" ON "leads" USING btree ("domain");--> statement-breakpoint
CREATE INDEX "leads_status_idx" ON "leads" USING btree ("status");--> statement-breakpoint
CREATE INDEX "leads_created_idx" ON "leads" USING btree ("created_at");