import { and, eq, inArray, type SQL } from "drizzle-orm";
import { apiUser } from "@/lib/auth/server";
import { db, schema } from "@/lib/db";
import { composeFinal } from "@/lib/email/generate";
import { getSettings } from "@/lib/settings";
import { SERVICE_LABEL } from "@/lib/services";

/** Escape a CSV cell and neutralise spreadsheet formula injection. */
function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * GET /api/emails/export?campaign=<id>&include=approved|exported|all&mark=1
 * CSV of approved emails, ready for Instantly / Smartlead / a mail merge.
 * By default marks the exported emails (and leads) as EXPORTED.
 */
export async function GET(req: Request) {
  const user = await apiUser();
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
  const url = new URL(req.url);
  const campaign = url.searchParams.get("campaign");
  const include = url.searchParams.get("include") ?? "approved";
  const mark = url.searchParams.get("mark") !== "0";

  const statuses: Array<"APPROVED" | "EXPORTED"> = include === "all" ? ["APPROVED", "EXPORTED"] : include === "exported" ? ["EXPORTED"] : ["APPROVED"];
  const conds: SQL[] = [inArray(schema.emails.status, statuses)];
  if (campaign) conds.push(eq(schema.emails.campaignId, campaign));

  const rows = await db
    .select({ e: schema.emails, l: schema.leads, a: schema.audits })
    .from(schema.emails)
    .innerJoin(schema.leads, eq(schema.leads.id, schema.emails.leadId))
    .leftJoin(schema.audits, eq(schema.audits.id, schema.emails.auditId))
    .where(and(...conds));

  const settings = await getSettings();
  const header = ["Email", "First Name", "Full Name", "Company", "Website", "Location", "Industry", "Subject", "Body", "Service", "Opportunity Score", "Personalization", "Accuracy", "Priority", "Approved At"];
  const lines = [header.map(cell).join(",")];
  for (const { e, l, a } of rows) {
    lines.push(
      [
        l.email,
        l.contactName?.split(/\s+/)[0] ?? "",
        l.contactName,
        l.companyName,
        l.website,
        l.location,
        l.industry,
        e.subject,
        composeFinal(e.body ?? "", settings),
        e.service ? SERVICE_LABEL[e.service] : "",
        a?.overallScore,
        e.personalizationScore,
        e.accuracyScore,
        l.priority,
        e.approvedAt?.toISOString(),
      ]
        .map(cell)
        .join(","),
    );
  }

  if (mark && rows.length) {
    const ids = rows.filter((r) => r.e.status === "APPROVED").map((r) => r.e.id);
    if (ids.length) {
      await db.update(schema.emails).set({ status: "EXPORTED", exportedAt: new Date() }).where(inArray(schema.emails.id, ids));
      await db
        .update(schema.leads)
        .set({ status: "EXPORTED", lastContactAt: new Date() })
        .where(inArray(schema.leads.id, rows.filter((r) => r.e.status === "APPROVED").map((r) => r.l.id)));
      await db.insert(schema.activity).values(rows.filter((r) => r.e.status === "APPROVED").map((r) => ({ leadId: r.l.id, type: "email_exported", message: "Approved email exported to CSV", userId: user.sub })));
    }
  }

  const name = `fluxverge-emails-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response("﻿" + lines.join("\r\n") + "\r\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
}
