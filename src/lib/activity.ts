import { db, schema } from "@/lib/db";

export async function logActivity(leadId: string, type: string, message: string, userId?: string | null) {
  await db.insert(schema.activity).values({ leadId, type, message, userId: userId ?? null });
}
