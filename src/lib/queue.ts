import { Queue, type ConnectionOptions } from "bullmq";
import IORedis from "ioredis";

export const AUDIT_QUEUE = "audit";
export const EMAIL_QUEUE = "email";

export interface AuditJobData {
  leadId: string;
  force?: boolean; // ignore cached audit
  generateEmail?: boolean; // write the email right after the audit
  campaignId?: string | null;
}
export interface EmailJobData {
  leadId: string;
  campaignId?: string | null;
  regenerate?: boolean;
  instructions?: string | null; // optional human note for a regeneration
}

const g = globalThis as unknown as { redis?: IORedis; auditQ?: Queue<AuditJobData>; emailQ?: Queue<EmailJobData> };

export function redisConnection(): IORedis {
  g.redis ??= new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null });
  return g.redis;
}

const defaults = {
  attempts: 3,
  backoff: { type: "exponential" as const, delay: 20_000 },
  removeOnComplete: { age: 7 * 24 * 3600 },
  removeOnFail: { age: 30 * 24 * 3600 },
};

export function auditQueue(): Queue<AuditJobData> {
  g.auditQ ??= new Queue<AuditJobData>(AUDIT_QUEUE, { connection: redisConnection() as ConnectionOptions, defaultJobOptions: defaults });
  return g.auditQ;
}

export function emailQueue(): Queue<EmailJobData> {
  g.emailQ ??= new Queue<EmailJobData>(EMAIL_QUEUE, { connection: redisConnection() as ConnectionOptions, defaultJobOptions: defaults });
  return g.emailQ;
}

export async function queueCounts() {
  const [a, e] = await Promise.all([
    auditQueue().getJobCounts("waiting", "active", "delayed", "failed"),
    emailQueue().getJobCounts("waiting", "active", "delayed", "failed"),
  ]);
  return { audit: a, email: e };
}
