import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, test, vi } from "vitest";
import { BudgetExceededError, createAi } from "../../supabase/functions/_shared/ai";
import type { Store } from "../../supabase/functions/_shared/store";

const answer = (text: string, stop_reason = "end_turn") => ({ stop_reason, content: [{ type: "thinking", thinking: "" }, { type: "text", text }], usage: { input_tokens: 1000, output_tokens: 100 } });
const sources = [{ url: "https://x.test", text: "Disclose AI use.", status: "ok" as const }];

function setup(reply: unknown, spent = 0, budget = 5) {
  const create = vi.fn(async (params: Record<string, unknown>) => { void params; return reply; });
  const recordAiUsage = vi.fn(async (usage: { cost_usd: number }) => { void usage; return 7; });
  const correctAiUsage = vi.fn();
  const store = { profile: async () => ({ ai_budget_usd: budget }), aiSpentSince: async () => spent, recordAiUsage, correctAiUsage } as unknown as Store;
  const ai = createAi({ client: { messages: { create } } as unknown as Anthropic, store, now: () => new Date("2027-01-05T00:00:00Z") });
  return { ai, create, recordAiUsage, correctAiUsage };
}

describe("AI", () => {
  test("returns the findings and saves what the call cost", async () => {
    const findings = [{ sourceIndex: 0, label: "disclose", quote: "Disclose AI use." }];
    const { ai, create, recordAiUsage, correctAiUsage } = setup(answer(JSON.stringify({ findings })));
    expect(await ai.classifyPolicy(sources)).toEqual(findings);
    expect(recordAiUsage.mock.calls[0][0].cost_usd).toBeGreaterThan(0.08); // the most it could cost, saved first
    expect(correctAiUsage).toHaveBeenCalledWith(7, { purpose: "policy", input_tokens: 1000, output_tokens: 100, cost_usd: 0.006 });
    expect(create.mock.calls[0][0]).toMatchObject({ model: "claude-opus-5-6", max_tokens: 4000, output_config: { effort: "medium" } });
    expect(create.mock.calls[0][0]).not.toHaveProperty("tools");
  });
  test("stops before a call that could pass the monthly limit", async () => {
    const { ai, create } = setup(answer("{}"), 4.93); // 4,000 output tokens alone could cost $0.08
    await expect(ai.classifyPolicy(sources)).rejects.toBeInstanceOf(BudgetExceededError);
    expect(create).not.toHaveBeenCalled();
  });
  test.each(["refusal", "max_tokens", "schema_enforcement_failed"])("an answer that ended with %s is unusable, but its cost is saved", async (reason) => {
    const { ai, correctAiUsage } = setup(answer('{"findings":[]}', reason));
    expect(await ai.classifyPolicy(sources)).toBeNull();
    expect(correctAiUsage).toHaveBeenCalledWith(7, expect.objectContaining({ cost_usd: 0.006 }));
  });
  test("a call that times out keeps its highest possible cost, as it may still be billed", async () => {
    const { ai, create, recordAiUsage, correctAiUsage } = setup(null);
    create.mockRejectedValueOnce(new Error("Request timed out."));
    await expect(ai.classifyPolicy(sources)).rejects.toThrow("timed out");
    expect(recordAiUsage).toHaveBeenCalledOnce();
    expect(correctAiUsage).not.toHaveBeenCalled();
  });
  test("a call that Claude refused with an error costs nothing", async () => {
    const { ai, create, correctAiUsage } = setup(null);
    create.mockRejectedValueOnce(Object.assign(new Error("401 invalid key"), { status: 401 }));
    await expect(ai.classifyPolicy(sources)).rejects.toThrow("401");
    expect(correctAiUsage).toHaveBeenCalledWith(7, { purpose: "policy", input_tokens: 0, output_tokens: 0, cost_usd: 0 });
  });
  test("long text in other scripts counts for more", async () => {
    const cost = async (text: string) => { const s = setup(answer("{}")); await s.ai.classifyPolicy([{ ...sources[0], text }]); return s.recordAiUsage.mock.calls[0][0].cost_usd; };
    expect(await cost("規".repeat(10_000))).toBeGreaterThan(await cost("a".repeat(10_000)));
  });
  test.each(["not json", '{"findings":[{"label":"maybe"}]}'])("a broken answer is unusable: %s", async (text) => {
    expect(await setup(answer(text)).ai.classifyPolicy(sources)).toBeNull();
  });
  test("summarizeDay returns plain text, or null when unusable", async () => {
    expect(await setup(answer(" Quiet day. ")).ai.summarizeDay(["fact"])).toBe("Quiet day.");
    expect(await setup(answer("x", "refusal")).ai.summarizeDay(["fact"])).toBeNull();
  });
});
