import { z } from "zod";

const num = (fallback: number) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === "" ? fallback : Number(v)))
    .pipe(z.number().finite().nonnegative());

const optionalKey = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined));

const bool = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === "" ? fallback : /^(1|true|yes|on)$/i.test(v)));

const schema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET must be at least 16 characters"),
  APP_URL: z.string().url().default("http://localhost:3000"),

  ANTHROPIC_API_KEY: optionalKey,
  AI_MODEL_SMART: z.string().default("claude-sonnet-5-5"), // site analysis + email writing
  AI_MODEL_FAST: z.string().default("claude-haiku-5-5"), // extraction + quality checks
  AI_PRICE_SMART_IN: num(2),
  AI_PRICE_SMART_OUT: num(10),
  AI_PRICE_FAST_IN: num(0.1),
  AI_PRICE_FAST_OUT: num(0.5),

  PAGESPEED_API_KEY: optionalKey,

  CRAWL_TIMEOUT_MS: num(15000),
  WORKER_CONCURRENCY: num(3),
  CRAWL_USER_AGENT: z.string().default("FluxvergeAuditBot/1.0 (+https://fluxverge.com)"),
  ENABLE_DEMO_SITES: bool(process.env.NODE_ENV !== "production"),
  MAX_UPLOAD_MB: num(5),
  MAX_ROWS_PER_IMPORT: num(5000),
});

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}\nSee .env.example.`);
  }
  cached = parsed.data;
  return cached;
}

export function integrations() {
  const e = env();
  return {
    aiMode: e.ANTHROPIC_API_KEY ? ("anthropic" as const) : ("mock" as const),
    pagespeed: Boolean(e.PAGESPEED_API_KEY),
    demoSites: e.ENABLE_DEMO_SITES,
  };
}
