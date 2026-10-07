"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/server";
import { db, schema } from "@/lib/db";
import { SERVICES } from "@/db/schema";
import { auditQueue, emailQueue } from "@/lib/queue";
import { logActivity } from "@/lib/activity";
import { buildBrief, scoreEmail } from "@/lib/email/generate";
import { getSettings, saveSettings } from "@/lib/settings";
import { BrandSettingsSchema, LENGTHS, TONES } from "@/lib/settings-schema";
import { SERVICE_LABEL } from "@/lib/services";

const Ids = z.array(z.string().min(1).max(64)).min(1).max(5000);

/** Queue website audits for leads. */
export async function startAuditsAction(leadIds: string[], opts: { force?: boolean; generateEmail?: boolean } = {}) {
  await requireUser();
  const ids = Ids.parse(leadIds);
  const leads = await db.select({ id: schema.leads.id, website: schema.leads.website }).from(schema.leads).where(inArray(schema.leads.id, ids));
  const auditable = leads.filter((l) => l.website);
  if (!auditable.length) return { queued: 0 };
  await db.update(schema.leads).set({ status: "PENDING_AUDIT" }).where(inArray(schema.leads.id, auditable.map((l) => l.id)));
  const stamp = Date.now();
  await auditQueue().addBulk(
    auditable.map((l) => ({ name: "audit", data: { leadId: l.id, force: opts.force, generateEmail: opts.generateEmail }, opts: { jobId: `audit__${l.id}__${stamp}` } })),
  );
  revalidatePath("/leads");
  revalidatePath("/audits");
  return { queued: auditable.length };
}

/** Queue email generation for audited leads. */
export async function generateEmailsAction(leadIds: string[], campaignId?: string | null) {
  await requireUser();
  const ids = Ids.parse(leadIds);
  const leads = await db
    .select({ id: schema.leads.id, auditId: schema.leads.auditId })
    .from(schema.leads)
    .where(and(inArray(schema.leads.id, ids)));
  const ready = leads.filter((l) => l.auditId);
  const stamp = Date.now();
  if (ready.length) {
    await emailQueue().addBulk(ready.map((l) => ({ name: "email", data: { leadId: l.id, campaignId: campaignId ?? null }, opts: { jobId: `email__${l.id}__${stamp}` } })));
  }
  revalidatePath("/leads");
  return { queued: ready.length, skipped: ids.length - ready.length };
}

export async function deleteLeadsAction(leadIds: string[]) {
  await requireUser();
  await db.delete(schema.leads).where(inArray(schema.leads.id, Ids.parse(leadIds)));
  revalidatePath("/leads");
}

const ServiceSchema = z.enum(SERVICES);

/** Human overrides the recommended service, then a new email is written for it. */
export async function changeServiceAction(leadId: string, service: string) {
  const user = await requireUser();
  const s = ServiceSchema.parse(service);
  await db.update(schema.leads).set({ serviceOverride: s }).where(eq(schema.leads.id, leadId));
  await logActivity(leadId, "service_changed", `Service changed to ${SERVICE_LABEL[s]}`, user.sub);
  await emailQueue().add("email", { leadId, regenerate: true }, { jobId: `email__${leadId}__${Date.now()}` });
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/review");
}

// ----------------------------------------------------------------- emails --

async function emailOrThrow(emailId: string) {
  const email = await db.query.emails.findFirst({ where: eq(schema.emails.id, emailId) });
  if (!email) throw new Error("Email not found");
  return email;
}

export async function selectVariantAction(emailId: string, label: string) {
  await requireUser();
  const email = await emailOrThrow(emailId);
  const v = await db.query.emailVariants.findFirst({ where: and(eq(schema.emailVariants.emailId, emailId), eq(schema.emailVariants.label, label)) });
  if (!v) return;
  await db
    .update(schema.emails)
    .set({
      selectedVariant: v.label,
      subject: v.subject,
      body: v.body,
      editedByUser: false,
      personalizationScore: v.personalizationScore,
      accuracyScore: v.accuracyScore,
      spamRisk: v.spamRisk,
      qualityIssues: v.issues,
    })
    .where(eq(schema.emails.id, emailId));
  revalidatePath("/review");
  revalidatePath(`/leads/${email.leadId}`);
}

const EditSchema = z.object({ subject: z.string().trim().min(3).max(150), body: z.string().trim().min(20).max(5000) });

/** Save a human edit and re-run the quality checks on the new text. */
export async function saveEmailEditAction(emailId: string, input: { subject: string; body: string }) {
  const user = await requireUser();
  const { subject, body } = EditSchema.parse(input);
  const email = await emailOrThrow(emailId);
  const lead = await db.query.leads.findFirst({ where: eq(schema.leads.id, email.leadId) });
  if (!lead) throw new Error("Lead not found");
  const { brief } = await buildBrief(lead, { campaignId: email.campaignId });
  const q = await scoreEmail(subject, body, brief, { leadId: lead.id, auditId: email.auditId });
  await db
    .update(schema.emails)
    .set({ subject, body, editedByUser: true, personalizationScore: q.personalizationScore, accuracyScore: q.accuracyScore, spamRisk: q.spamRisk, qualityIssues: q.issues })
    .where(eq(schema.emails.id, emailId));
  await logActivity(lead.id, "email_edited", "Email edited by reviewer", user.sub);
  revalidatePath("/review");
  revalidatePath(`/leads/${lead.id}`);
  return q;
}

export async function approveEmailAction(emailId: string, opts: { override?: boolean } = {}) {
  const user = await requireUser();
  const email = await emailOrThrow(emailId);
  const settings = await getSettings();
  if ((email.accuracyScore ?? 0) < settings.minAccuracyToApprove && !opts.override) {
    return { ok: false as const, error: `Accuracy ${email.accuracyScore ?? 0} is below your approval threshold (${settings.minAccuracyToApprove}). Edit the email, or confirm you've checked every fact yourself.` };
  }
  await db.update(schema.emails).set({ status: "APPROVED", approvedAt: new Date(), approvedById: user.sub }).where(eq(schema.emails.id, emailId));
  await db.update(schema.leads).set({ status: "APPROVED" }).where(eq(schema.leads.id, email.leadId));
  await logActivity(email.leadId, "email_approved", `Email approved${opts.override ? " (accuracy override, facts checked by reviewer)" : ""}`, user.sub);
  revalidatePath("/review");
  revalidatePath(`/leads/${email.leadId}`);
  return { ok: true as const };
}

export async function rejectEmailAction(emailId: string, note?: string) {
  const user = await requireUser();
  const email = await emailOrThrow(emailId);
  await db.update(schema.emails).set({ status: "REJECTED", note: note?.slice(0, 1000) ?? email.note }).where(eq(schema.emails.id, emailId));
  await db.update(schema.leads).set({ status: "REJECTED" }).where(eq(schema.leads.id, email.leadId));
  await logActivity(email.leadId, "email_rejected", `Email rejected${note ? `: ${note.slice(0, 120)}` : ""}`, user.sub);
  revalidatePath("/review");
}

export async function skipEmailAction(emailId: string) {
  const user = await requireUser();
  const email = await emailOrThrow(emailId);
  await db.update(schema.emails).set({ status: "SKIPPED" }).where(eq(schema.emails.id, emailId));
  await db.update(schema.leads).set({ status: "SKIPPED" }).where(eq(schema.leads.id, email.leadId));
  await logActivity(email.leadId, "email_skipped", "Lead skipped", user.sub);
  revalidatePath("/review");
}

export async function addNoteAction(emailId: string, note: string) {
  await requireUser();
  const email = await emailOrThrow(emailId);
  await db.update(schema.emails).set({ note: note.trim().slice(0, 1000) || null }).where(eq(schema.emails.id, emailId));
  revalidatePath("/review");
  revalidatePath(`/leads/${email.leadId}`);
}

export async function regenerateEmailAction(emailId: string, instructions?: string) {
  const user = await requireUser();
  const email = await emailOrThrow(emailId);
  await emailQueue().add(
    "email",
    { leadId: email.leadId, campaignId: email.campaignId, regenerate: true, instructions: instructions?.trim().slice(0, 500) || null },
    { jobId: `email__${email.leadId}__${Date.now()}` },
  );
  await logActivity(email.leadId, "email_regenerate", `Regeneration requested${instructions ? `: ${instructions.slice(0, 120)}` : ""}`, user.sub);
  revalidatePath("/review");
}

// -------------------------------------------------------------- campaigns --

const CampaignSchema = z.object({
  name: z.string().trim().min(2).max(120),
  tone: z.enum(TONES),
  length: z.enum(LENGTHS),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
  service: z.union([z.enum(SERVICES), z.literal("")]).optional(),
  locationFilter: z.string().trim().max(100).optional(),
  industryFilter: z.string().trim().max(100).optional(),
  strategy: z.enum(["AUDIT_FIRST", "HIGH_INTENT", "SERVICE"]),
});

export type CampaignState = { error?: string };

export async function createCampaignAction(_prev: CampaignState, form: FormData): Promise<CampaignState> {
  const user = await requireUser();
  const parsed = CampaignSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form" };
  const d = parsed.data;
  if (d.strategy === "SERVICE" && !d.service) return { error: "Pick a service for a service-specific campaign." };
  const [c] = await db
    .insert(schema.campaigns)
    .values({
      name: d.name,
      tone: d.tone,
      length: d.length,
      minScore: d.strategy === "HIGH_INTENT" ? (d.minScore ?? 70) : (d.minScore ?? null),
      service: d.service || null,
      locationFilter: d.locationFilter || null,
      industryFilter: d.industryFilter || null,
      createdById: user.sub,
    })
    .returning({ id: schema.campaigns.id });
  redirect(`/campaigns/${c!.id}`);
}

/** Write emails for every lead matching the campaign filters (audits first where needed). */
export async function runCampaignAction(campaignId: string) {
  await requireUser();
  const { matchCampaignLeads } = await import("@/lib/campaigns");
  const { audited, unaudited } = await matchCampaignLeads(campaignId);
  const stamp = Date.now();
  if (audited.length) {
    await emailQueue().addBulk(audited.map((id) => ({ name: "email", data: { leadId: id, campaignId }, opts: { jobId: `email__${id}__${stamp}` } })));
  }
  if (unaudited.length) {
    await db.update(schema.leads).set({ status: "PENDING_AUDIT" }).where(inArray(schema.leads.id, unaudited));
    await auditQueue().addBulk(unaudited.map((id) => ({ name: "audit", data: { leadId: id, generateEmail: true, campaignId }, opts: { jobId: `audit__${id}__${stamp}` } })));
  }
  revalidatePath(`/campaigns/${campaignId}`);
  return { emails: audited.length, audits: unaudited.length };
}

// --------------------------------------------------------------- settings --

export type SettingsState = { ok?: boolean; error?: string };

export async function saveSettingsAction(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const user = await requireUser();
  if (user.role !== "ADMIN") return { error: "Only admins can change settings." };
  const lines = (k: string) =>
    String(form.get(k) ?? "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  const parsed = BrandSettingsSchema.safeParse({
    companyName: form.get("companyName"),
    website: form.get("website"),
    senderName: form.get("senderName"),
    senderTitle: form.get("senderTitle"),
    services: lines("services"),
    pricingStatement: form.get("pricingStatement"),
    includePricing: form.get("includePricing") === "on",
    signature: form.get("signature"),
    physicalAddress: form.get("physicalAddress"),
    optOutLine: form.get("optOutLine"),
    proofPoints: lines("proofPoints"),
    defaultTone: form.get("defaultTone"),
    defaultLength: form.get("defaultLength"),
    minAccuracyToApprove: Number(form.get("minAccuracyToApprove")),
    auditCacheDays: Number(form.get("auditCacheDays")),
    maxPagesPerSite: Number(form.get("maxPagesPerSite")),
  });
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    return { error: `${i?.path.join(".")}: ${i?.message}` };
  }
  await saveSettings(parsed.data);
  revalidatePath("/settings");
  return { ok: true };
}
