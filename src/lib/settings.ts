import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { BrandSettingsSchema, DEFAULT_SETTINGS, type BrandSettings } from "@/lib/settings-schema";

export async function getSettings(): Promise<BrandSettings> {
  const row = await db.query.settings.findFirst({ where: eq(schema.settings.id, "default") });
  if (!row) return DEFAULT_SETTINGS;
  const parsed = BrandSettingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...row.data });
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

export async function saveSettings(data: BrandSettings) {
  await db
    .insert(schema.settings)
    .values({ id: "default", data })
    .onConflictDoUpdate({ target: schema.settings.id, set: { data, updatedAt: new Date() } });
}

/** Signature with {senderName} filled in. */
export function renderSignature(s: BrandSettings): string {
  return s.signature.replace(/\{senderName\}/g, s.senderName || "[Your name]").trim();
}
