import { asc, eq } from "drizzle-orm";
import { apiUser } from "@/lib/auth/server";
import { db, schema } from "@/lib/db";

/** GET /api/audits/:id — audit result with findings and evidence (JSON). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await apiUser())) return Response.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await ctx.params;
  const audit = await db.query.audits.findFirst({ where: eq(schema.audits.id, id) });
  if (!audit) return Response.json({ error: "Audit not found" }, { status: 404 });
  const findings = await db.query.auditFindings.findMany({ where: eq(schema.auditFindings.auditId, id), orderBy: asc(schema.auditFindings.sortOrder) });
  const { crawl, ...rest } = audit;
  return Response.json({ ...rest, pages: crawl?.pages.map((p) => ({ url: p.url, type: p.type, title: p.title })) ?? [], signals: crawl?.signals ?? null, findings });
}
