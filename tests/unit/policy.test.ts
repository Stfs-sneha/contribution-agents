import { expect, test, vi } from "vitest";
import { BudgetExceededError, type Ai } from "../../supabase/functions/_shared/ai";
import type { Deps } from "../../supabase/functions/_shared/deps";
import { GitHubClient } from "../../supabase/functions/_shared/github";
import { checkPolicy } from "../../supabase/functions/_shared/policy";
import type { SavedPolicy, Store } from "../../supabase/functions/_shared/store";

const RULE = "Please disclose any AI assistance.";

function setup(text: string, classifyPolicy: Ai["classifyPolicy"], start: SavedPolicy | null = null) {
  let saved = start;
  const events: Record<string, unknown>[] = [];
  const store = {
    policyLinks: async () => ({ full_name: "o/r", ai_policy_url: null, guidance_url: null }),
    policy: async () => saved,
    savePolicy: async (_id: number, p: SavedPolicy) => void (saved = p),
    addEvents: async (list: Record<string, unknown>[]) => void events.push(...list),
  } as unknown as Store;
  const github = new GitHubClient("t", async (_u, init) => {
    const files = "f0" in JSON.parse(String(init!.body)).variables;
    return Response.json({ data: { repository: files ? { f0: { text, isTruncated: false } } : { root: { entries: [{ name: "CONTRIBUTING.md", type: "blob" }] }, github: null, docs: null } } });
  });
  const classify = vi.fn(classifyPolicy);
  const deps = { store, github, fetchFn: fetch, now: () => new Date("2027-01-05T00:00:00Z"), ai: { classifyPolicy: classify } as unknown as Ai } as Deps & { ai: Ai };
  return { deps, run: () => checkPolicy(deps, 1), classify, events, saved: () => saved };
}
const finds: Ai["classifyPolicy"] = async () => [{ sourceIndex: 0, label: "disclose", quote: RULE }];

test("saves the label with its evidence", async () => {
  const { run, saved, events } = setup(RULE, finds);
  await run();
  expect(saved()).toMatchObject({ label: "disclose", quote: RULE, source_url: "https://github.com/o/r/blob/HEAD/CONTRIBUTING.md", content_hash: expect.stringMatching(/^[0-9a-f]{64}$/) });
  expect(events).toEqual([]);
});
test("does not pay again for unchanged pages", async () => {
  const { run, classify } = setup(RULE, finds);
  await run(); await run();
  expect(classify).toHaveBeenCalledTimes(1);
});
test("does not use AI for pages that never mention it", async () => {
  const { run, classify, saved } = setup("Run the tests. Email us in advance.", finds);
  await run();
  expect(classify).not.toHaveBeenCalled();
  expect(saved()).toMatchObject({ label: "unclear", quote: null });
});
test("a changed label becomes an event", async () => {
  const { run, events } = setup(RULE, finds, { label: "allowed", quote: null, source_url: null, content_hash: "old" });
  await run();
  expect(events).toEqual([expect.objectContaining({ repository_id: 1, kind: "policy_changed", title: expect.stringContaining("disclose") })]);
});
test("an unusable answer is unclear and is tried again next time", async () => {
  const { run, saved, classify } = setup(RULE, async () => null);
  await run(); await run();
  expect(saved()).toMatchObject({ label: "unclear", content_hash: null });
  expect(classify).toHaveBeenCalledTimes(2);
});
test("over the budget: keeps an old label, otherwise saves unclear, and says why", async () => {
  const over = async () => { throw new BudgetExceededError(); };
  const old = { label: "no_ai_content" as const, quote: "q", source_url: "https://x.test", content_hash: "old" };
  const known = setup(RULE, over, old);
  expect(await known.run()).toBe("AI limit reached");
  expect(known.saved()).toEqual(old);
  const fresh = setup(RULE, over);
  expect(await fresh.run()).toBe("AI limit reached");
  expect(fresh.saved()).toMatchObject({ label: "unclear", content_hash: null });
});

function setupFiles(files: Record<string, string>) {
  const names = Object.keys(files);
  const base = setup("", async () => []);
  const sent: string[][] = [];
  const github = new GitHubClient("t", async (_u, init) => {
    const { variables } = JSON.parse(String(init!.body));
    const wanted = Object.entries(variables as Record<string, string>).filter(([k]) => /^f\d/.test(k));
    return Response.json({ data: { repository: wanted.length
      ? Object.fromEntries(wanted.map(([k, path]) => [k, { text: files[path.replace("HEAD:", "")], isTruncated: false }]))
      : { root: { entries: names.map((name) => ({ name, type: "blob" })) }, github: null, docs: null } } });
  });
  const classifyPolicy: Ai["classifyPolicy"] = async (sources) => { sent.push(sources.map((s) => s.text)); return []; };
  return { sent, run: () => checkPolicy({ ...base.deps, github, ai: { classifyPolicy } as unknown as Ai }, 1) };
}
test("an AI policy file is always read, whatever words it uses", async () => {
  const { sent, run } = setupFiles({ "AI_POLICY.md": "Do not submit work made by robots." });
  await run();
  expect(sent).toEqual([["Do not submit work made by robots."]]);
});
test("when one document mentions AI, all of them are read together", async () => {
  const files = { "CONTRIBUTING.md": "AI help is allowed.", "PULL_REQUEST_TEMPLATE.md": "I wrote every line by hand." };
  const { sent, run } = setupFiles(files);
  await run();
  expect(sent[0].sort()).toEqual(Object.values(files).sort());
});
test.each(["No coding agents.", "Automated assistants are banned.", "KI ist verboten.", "L'IA est interdite.", "禁止使用人工智能", "ИИ запрещён"])("notices a rule in other words: %s", async (text) => {
  const { sent, run } = setupFiles({ "CONTRIBUTING.md": text });
  await run();
  expect(sent).toHaveLength(1);
});
