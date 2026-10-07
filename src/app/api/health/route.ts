import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { redisConnection } from "@/lib/queue";

export const dynamic = "force-dynamic";

/** Liveness check for hosting platforms: database + Redis. */
export async function GET() {
  const checks: Record<string, "ok" | "error"> = {};
  try {
    await db.execute(sql`select 1`);
    checks.database = "ok";
  } catch {
    checks.database = "error";
  }
  try {
    checks.redis = (await redisConnection().ping()) === "PONG" ? "ok" : "error";
  } catch {
    checks.redis = "error";
  }
  const ok = Object.values(checks).every((v) => v === "ok");
  return Response.json({ ok, checks }, { status: ok ? 200 : 503 });
}
