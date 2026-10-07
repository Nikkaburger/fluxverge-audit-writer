import { gte, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";

export async function recordUsage(u: {
  provider: string;
  module: string;
  model?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  costUsd: number;
  leadId?: string | null;
  auditId?: string | null;
}) {
  await db.insert(schema.aiUsage).values({
    provider: u.provider,
    module: u.module,
    model: u.model ?? null,
    inputTokens: u.inputTokens ?? 0,
    outputTokens: u.outputTokens ?? 0,
    costUsd: u.costUsd,
    leadId: u.leadId ?? null,
    auditId: u.auditId ?? null,
  });
}

export async function usageSummary() {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const [month] = await db
    .select({
      cost: sql<number>`coalesce(sum(${schema.aiUsage.costUsd}),0)::float`,
      calls: sql<number>`count(*)::int`,
      tokens: sql<number>`coalesce(sum(${schema.aiUsage.inputTokens} + ${schema.aiUsage.outputTokens}),0)::int`,
    })
    .from(schema.aiUsage)
    .where(gte(schema.aiUsage.createdAt, start));
  const [perLead] = await db.execute<{ avg: number | null }>(sql`
    select avg(c)::float as avg from (
      select sum(cost_usd) c from ai_usage where lead_id is not null or audit_id is not null
      group by coalesce(audit_id, lead_id)
    ) x`).then((r) => r.rows);
  const byModule = await db
    .select({ module: schema.aiUsage.module, cost: sql<number>`coalesce(sum(${schema.aiUsage.costUsd}),0)::float`, calls: sql<number>`count(*)::int` })
    .from(schema.aiUsage)
    .where(gte(schema.aiUsage.createdAt, start))
    .groupBy(schema.aiUsage.module);
  return { month: month ?? { cost: 0, calls: 0, tokens: 0 }, avgPerAudit: perLead?.avg ?? 0, byModule };
}
