/**
 * Background worker. Run alongside the web app:  pnpm worker
 * Queues: "audit" (crawl + analyse + score) and "email" (write + quality-check).
 */
import { Worker, type ConnectionOptions, type Job } from "bullmq";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { env, integrations } from "@/lib/env";
import { logger } from "@/lib/logger";
import { AUDIT_QUEUE, EMAIL_QUEUE, emailQueue, redisConnection, type AuditJobData, type EmailJobData } from "@/lib/queue";
import { auditLead } from "@/lib/audit/run";
import { generateEmailForLead, EmailGenerationError } from "@/lib/email/generate";
import { AIError } from "@/lib/ai/provider";

const e = env();
const connection = redisConnection() as ConnectionOptions;

/** Retry only transient failures (AI rate limits, network); fail fast on everything else. */
function shouldRetry(err: unknown) {
  return err instanceof AIError ? err.retryable : false;
}
function isFinal(job: Job) {
  return job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
}

const auditWorker = new Worker<AuditJobData>(
  AUDIT_QUEUE,
  async (job) => {
    try {
      const res = await auditLead(job.data.leadId, { force: job.data.force });
      if (job.data.generateEmail && !res.limited) {
        await emailQueue().add("email", { leadId: job.data.leadId, campaignId: job.data.campaignId ?? null }, { jobId: `email__${job.data.leadId}__${Date.now()}` });
      }
      return res;
    } catch (err) {
      if (shouldRetry(err) && !isFinal(job)) throw err;
      logger.error({ leadId: job.data.leadId, err: err instanceof Error ? err.message : String(err) }, "audit failed");
      // auditLead already marked the audit/lead as FAILED with the reason
    }
  },
  { connection, concurrency: e.WORKER_CONCURRENCY },
);

const emailWorker = new Worker<EmailJobData>(
  EMAIL_QUEUE,
  async (job) => {
    try {
      return await generateEmailForLead(job.data.leadId, { campaignId: job.data.campaignId, instructions: job.data.instructions });
    } catch (err) {
      if (err instanceof EmailGenerationError) {
        await db.update(schema.leads).set({ status: "AUDITED" }).where(eq(schema.leads.id, job.data.leadId));
        logger.warn({ leadId: job.data.leadId, reason: err.message }, "email not generated");
        return;
      }
      if (shouldRetry(err) && !isFinal(job)) throw err;
      logger.error({ leadId: job.data.leadId, err: err instanceof Error ? err.message : String(err) }, "email generation failed");
    }
  },
  { connection, concurrency: e.WORKER_CONCURRENCY },
);

for (const w of [auditWorker, emailWorker]) {
  w.on("failed", (job, err) => logger.warn({ queue: w.name, jobId: job?.id, attempts: job?.attemptsMade, err: err.message }, "job attempt failed"));
  w.on("error", (err) => logger.error({ queue: w.name, err: err.message }, "worker error"));
}

logger.info({ ai: integrations().aiMode, pagespeed: integrations().pagespeed, concurrency: e.WORKER_CONCURRENCY }, "audit writer worker started");

async function shutdown(signal: string) {
  logger.info({ signal }, "shutting down worker");
  await Promise.allSettled([auditWorker.close(), emailWorker.close()]);
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
