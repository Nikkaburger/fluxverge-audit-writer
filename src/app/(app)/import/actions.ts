"use server";

import { eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/server";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { auditQueue } from "@/lib/queue";
import { detectMapping, ImportError, LEAD_FIELDS, parseUpload, validateRows, type Mapping } from "@/lib/import/parse";

export type UploadState = { error?: string };

export async function uploadAction(_prev: UploadState, form: FormData): Promise<UploadState> {
  const user = await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV or XLSX file." };
  const maxBytes = env().MAX_UPLOAD_MB * 1024 * 1024;
  if (file.size > maxBytes) return { error: `File is too large (max ${env().MAX_UPLOAD_MB} MB).` };
  if (!/\.(csv|xlsx|txt)$/i.test(file.name)) return { error: "Only .csv and .xlsx files are supported." };

  let id: string;
  try {
    const sheet = await parseUpload(file.name, Buffer.from(await file.arrayBuffer()), env().MAX_ROWS_PER_IMPORT);
    const [row] = await db
      .insert(schema.imports)
      .values({ fileName: file.name.slice(0, 200), headers: sheet.headers, rows: sheet.rows, mapping: detectMapping(sheet.headers), createdById: user.sub })
      .returning({ id: schema.imports.id });
    id = row!.id;
  } catch (e) {
    return { error: e instanceof ImportError ? e.message : "Couldn't read that file. Check it's a valid CSV or XLSX." };
  }
  redirect(`/import/${id}`);
}

const MappingSchema = z.record(z.string(), z.string().nullable());

/** Save mapping changes (re-renders the preview). */
export async function updateMappingAction(importId: string, form: FormData) {
  await requireUser();
  const mapping: Mapping = {};
  for (const f of LEAD_FIELDS) {
    const v = form.get(f.key);
    mapping[f.key] = typeof v === "string" && v ? v : null;
  }
  MappingSchema.parse(mapping);
  await db.update(schema.imports).set({ mapping }).where(eq(schema.imports.id, importId));
  revalidatePath(`/import/${importId}`);
}

export async function confirmImportAction(importId: string, form: FormData) {
  await requireUser();
  const imp = await db.query.imports.findFirst({ where: eq(schema.imports.id, importId) });
  if (!imp || imp.status !== "PENDING") redirect("/leads");
  const mapping = (imp.mapping ?? {}) as Mapping;
  if (!mapping.email || !mapping.website) redirect(`/import/${importId}?error=mapping`);

  const emails = imp.rows.map((r) => (r[mapping.email!] ?? "").trim().toLowerCase()).filter(Boolean);
  const existing = emails.length
    ? await db.select({ email: schema.leads.email }).from(schema.leads).where(inArray(schema.leads.email, emails))
    : [];
  const preview = validateRows(imp.rows, mapping, new Set(existing.map((e) => e.email)));
  const ok = preview.filter((p) => p.errors.length === 0);

  const inserted = ok.length
    ? await db
        .insert(schema.leads)
        .values(
          ok.map((p) => ({
            importId,
            contactName: p.values.contactName || null,
            email: p.values.email,
            companyName: p.values.companyName || null,
            website: p.website,
            domain: p.domain,
            location: p.values.location || null,
            industry: p.values.industry || null,
            phone: p.values.phone || null,
            linkedinUrl: p.values.linkedinUrl || null,
            notes: p.values.notes || null,
            issues: p.warnings,
            status: "IMPORTED" as const,
          })),
        )
        .onConflictDoNothing()
        .returning({ id: schema.leads.id })
    : [];

  await db
    .update(schema.imports)
    .set({ status: "IMPORTED", importedCount: inserted.length, skippedCount: preview.length - inserted.length, rows: [] }) // drop raw rows once imported
    .where(eq(schema.imports.id, importId));

  if (form.get("startAudit") === "on" && inserted.length) {
    const generateEmail = form.get("generateEmail") === "on";
    await db.update(schema.leads).set({ status: "PENDING_AUDIT" }).where(inArray(schema.leads.id, inserted.map((l) => l.id)));
    await auditQueue().addBulk(inserted.map((l) => ({ name: "audit", data: { leadId: l.id, generateEmail }, opts: { jobId: `audit__${l.id}__${Date.now()}` } })));
    redirect(`/audits?import=${importId}`);
  }
  redirect(`/leads?import=${importId}`);
}
