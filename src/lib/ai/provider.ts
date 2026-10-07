/**
 * AI provider abstraction. Modules describe WHAT they need (system prompt, input,
 * output schema); providers decide HOW (Anthropic API, or the offline mock).
 * Adding another provider = implement `AIProvider.json`.
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { recordUsage } from "@/lib/usage";

export type Tier = "smart" | "fast";

export interface AIJsonRequest<T> {
  module: string; // for cost tracking, e.g. "site_analyzer"
  tier: Tier;
  system: string;
  input: string;
  schema: z.ZodType<T>;
  toolName: string;
  toolDescription: string;
  maxTokens?: number;
  temperature?: number;
  ctx?: { leadId?: string | null; auditId?: string | null };
  /** Deterministic stand-in used by the mock provider (dev mode, no API key). */
  mock: () => T;
}

export interface AIProvider {
  readonly name: "anthropic" | "mock";
  json<T>(req: AIJsonRequest<T>): Promise<T>;
}

export class AIError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = "AIError";
  }
}

export class AnthropicProvider implements AIProvider {
  readonly name = "anthropic" as const;
  private client: Anthropic;
  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey, maxRetries: 3, timeout: 120_000 });
  }

  async json<T>(req: AIJsonRequest<T>): Promise<T> {
    const e = env();
    const model = req.tier === "smart" ? e.AI_MODEL_SMART : e.AI_MODEL_FAST;
    const [pIn, pOut] = req.tier === "smart" ? [e.AI_PRICE_SMART_IN, e.AI_PRICE_SMART_OUT] : [e.AI_PRICE_FAST_IN, e.AI_PRICE_FAST_OUT];
    const inputSchema = z.toJSONSchema(req.schema) as Anthropic.Tool.InputSchema;
    delete (inputSchema as Record<string, unknown>).$schema;

    const messages: Anthropic.MessageParam[] = [{ role: "user", content: req.input }];
    for (let attempt = 0; attempt < 2; attempt++) {
      let res: Anthropic.Message;
      try {
        res = await this.client.messages.create({
          model,
          max_tokens: req.maxTokens ?? 2000,
          temperature: req.temperature ?? 0.3,
          system: req.system,
          tools: [{ name: req.toolName, description: req.toolDescription, input_schema: inputSchema }],
          tool_choice: { type: "tool", name: req.toolName },
          messages,
        });
      } catch (err) {
        const status = (err as { status?: number }).status;
        const retryable = status === undefined || status === 429 || status === 529 || status >= 500;
        throw new AIError(`Anthropic API error${status ? ` (${status})` : ""}: ${err instanceof Error ? err.message : String(err)}`, retryable);
      }
      await recordUsage({
        provider: "anthropic",
        module: req.module,
        model,
        inputTokens: res.usage.input_tokens,
        outputTokens: res.usage.output_tokens,
        costUsd: (res.usage.input_tokens * pIn + res.usage.output_tokens * pOut) / 1_000_000,
        leadId: req.ctx?.leadId,
        auditId: req.ctx?.auditId,
      });

      const block = res.content.find((c): c is Anthropic.ToolUseBlock => c.type === "tool_use");
      const parsed = req.schema.safeParse(block?.input);
      if (parsed.success) return parsed.data;

      // One repair attempt with the validation error.
      const problem = block ? z.prettifyError(parsed.error) : "No tool call was returned.";
      logger.warn({ module: req.module, problem }, "AI returned invalid structured output, retrying");
      messages.push({ role: "assistant", content: res.content });
      messages.push({
        role: "user",
        content: block
          ? [{ type: "tool_result", tool_use_id: block.id, is_error: true, content: `Invalid output: ${problem}. Call ${req.toolName} again with corrected data.` }]
          : `You must call the ${req.toolName} tool.`,
      });
    }
    throw new AIError(`AI module ${req.module} returned invalid output twice`, true);
  }
}

/** Offline provider: runs each module's deterministic fallback. Clearly labelled "mock" in the UI. */
export class MockProvider implements AIProvider {
  readonly name = "mock" as const;
  async json<T>(req: AIJsonRequest<T>): Promise<T> {
    const out = req.mock();
    const parsed = req.schema.safeParse(out);
    if (!parsed.success) throw new AIError(`Mock for ${req.module} produced invalid data: ${z.prettifyError(parsed.error)}`, false);
    await recordUsage({ provider: "mock", module: req.module, costUsd: 0, leadId: req.ctx?.leadId, auditId: req.ctx?.auditId });
    return parsed.data;
  }
}

let cached: AIProvider | undefined;
export function aiProvider(): AIProvider {
  if (cached) return cached;
  const key = env().ANTHROPIC_API_KEY;
  cached = key ? new AnthropicProvider(key) : new MockProvider();
  return cached;
}
