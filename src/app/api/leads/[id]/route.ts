import { desc, eq } from "drizzle-orm";
import { apiUser } from "@/lib/auth/server";
import { db, schema } from "@/lib/db";

/** GET /api/leads/:id — lead with its latest emails (JSON). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await apiUser())) return Response.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await ctx.params;
  const lead = await db.query.leads.findFirst({ where: eq(schema.leads.id, id) });
  if (!lead) return Response.json({ error: "Lead not found" }, { status: 404 });
  const emails = await db.query.emails.findMany({ where: eq(schema.emails.leadId, id), orderBy: desc(schema.emails.createdAt), with: { variants: true }, limit: 5 });
  return Response.json({ lead, emails });
}
