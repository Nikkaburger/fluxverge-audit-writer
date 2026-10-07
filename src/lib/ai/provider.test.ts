import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";

vi.mock("@/lib/usage", () => ({ recordUsage: vi.fn(async () => undefined) }));
vi.mock("@/lib/env", () => ({
  env: () => ({
    AI_MODEL_SMART: "claude-sonnet-5-5",
    AI_MODEL_FAST: "claude-haiku-5-5",
    AI_PRICE_SMART_IN: 2,
    AI_PRICE_SMART_OUT: 10,
    AI_PRICE_FAST_IN: 0.1,
    AI_PRICE_FAST_OUT: 0.5,
  }),
}));

import { AnthropicProvider } from "./provider";
import { recordUsage } from "@/lib/usage";

afterEach(() => vi.unstubAllGlobals());

function reply(input: unknown) {
  return new Response(
    JSON.stringify({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "claude-sonnet-5-5",
      stop_reason: "tool_use",
      content: [{ type: "tool_use", id: "tu_1", name: "save", input }],
      usage: { input_tokens: 1000, output_tokens: 200 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

const req = {
  module: "test",
  tier: "smart" as const,
  system: "sys",
  input: "hello",
  schema: z.object({ score: z.number().int().min(0).max(100) }),
  toolName: "save",
  toolDescription: "save it",
  mock: () => ({ score: 1 }),
};

describe("AnthropicProvider", () => {
  it("forces the tool, validates output and records cost", async () => {
    const fetchMock = vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>(async () => reply({ score: 77 }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await new AnthropicProvider("sk-test").json(req);
    expect(out).toEqual({ score: 77 });
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body));
    expect(body.model).toBe("claude-sonnet-5-5");
    expect(body.tool_choice).toEqual({ type: "tool", name: "save" });
    expect(body.tools[0].input_schema.properties.score.type).toBe("integer");
    expect(recordUsage).toHaveBeenCalledWith(expect.objectContaining({ inputTokens: 1000, outputTokens: 200, costUsd: (1000 * 2 + 200 * 10) / 1e6 }));
  });

  it("retries once with the validation error when the output is invalid", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(reply({ score: 150 })).mockResolvedValueOnce(reply({ score: 60 }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await new AnthropicProvider("sk-test").json(req);
    expect(out).toEqual({ score: 60 });
    const second = JSON.parse(String(fetchMock.mock.calls[1]![1]!.body));
    expect(second.messages).toHaveLength(3);
    expect(second.messages[2].content[0].type).toBe("tool_result");
    expect(second.messages[2].content[0].is_error).toBe(true);
  });
});
