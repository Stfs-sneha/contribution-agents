// Checks the AI-rules agent against real policies. It costs money, so it runs only on request:
//   npm run eval:policy             reads the pages and shows the cost, no AI used
//   npm run eval:policy -- --paid   asks the AI too (needs ANTHROPIC_API_KEY in .env.local)
import Anthropic from "@anthropic-ai/sdk";
import { createAi } from "../../supabase/functions/_shared/ai.ts";
import type { Deps } from "../../supabase/functions/_shared/deps.ts";
import { checkPolicy } from "../../supabase/functions/_shared/policy.ts";
import type { PolicyLabel } from "../../supabase/functions/_shared/policy-rules.ts";
import { readPage } from "../../supabase/functions/_shared/policy-sources.ts";
import type { SavedPolicy, Store } from "../../supabase/functions/_shared/store.ts";
import { grade, NEEDED, type EvalResult } from "./grade.ts";
import { CASES, type PolicyCase } from "./policies.ts";

const LIMIT_USD = 1;
const paid = process.argv.includes("--paid");
const flat = (text: string) => text.replace(/\s+/g, " ");
let spent = 0;
const reserved: number[] = [];

async function inGroups<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += size) results.push(...await Promise.all(items.slice(i, i + size).map(work)));
  return results;
}

/** Runs the real agent on one page. Only the database and GitHub are replaced. */
async function run(client: Anthropic, { url }: PolicyCase, page: Response): Promise<PolicyLabel> {
  const saved: SavedPolicy[] = [];
  const store = {
    policy: async () => null,
    policyLinks: async () => ({ full_name: "eval/eval", ai_policy_url: null, guidance_url: url }),
    savePolicy: async (_id: number, policy: SavedPolicy) => { saved.push(policy); },
    profile: async () => ({ ai_budget_usd: LIMIT_USD }),
    aiSpentSince: async () => spent,
    recordAiUsage: async ({ cost_usd }: { cost_usd: number }) => { spent += cost_usd; reserved.push(cost_usd); return reserved.length - 1; },
    correctAiUsage: async (id: number, { cost_usd }: { cost_usd: number }) => { spent += cost_usd - reserved[id]; },
  } as unknown as Store;
  const github = { graphql: async () => ({ repository: null }) } as unknown as Deps["github"];
  const now = () => new Date();
  const note = await checkPolicy({ store, github, now, fetchFn: async () => page, ai: createAi({ client, store, now }) }, 1);
  if (note) throw new Error(`Stopped: ${note} (US$${LIMIT_USD})`);
  return saved[0]?.label ?? "unclear";
}

/** Some sites are slow at times, so an unreadable page gets a second try. */
async function readTwice(url: string) {
  const page = await readPage(url);
  return page.status === "unreadable" ? readPage(url) : page;
}

const pages = await inGroups(CASES, 10, (c) => readTwice(c.url));
const changed = CASES.filter((c, i) => pages[i].status !== "ok" || (c.proof !== null && !flat(pages[i].text).includes(c.proof)));
const characters = pages.reduce((sum, p) => sum + p.text.length, 0);
console.log(`Read ${pages.filter((p) => p.status === "ok").length} of ${CASES.length} pages, ${characters} characters.`);
console.log(`Highest expected cost: US$${((characters / 3) * (4 / 1e6) + CASES.length * 1500 * (20 / 1e6)).toFixed(2)}. It stops at US$${LIMIT_USD}.`);
for (const c of changed) console.log(`Changed or unreadable, read it again: ${c.name} ${c.url}`);

if (!paid) {
  console.log("No AI was used. Add -- --paid to run the full check.");
  process.exitCode = changed.length ? 1 : 0;
} else if (changed.length) {
  console.log("Not started: update tests/evals/policies.ts first.");
  process.exitCode = 1;
} else if (!process.env.ANTHROPIC_API_KEY) {
  console.log("Not started: put ANTHROPIC_API_KEY in .env.local first.");
  process.exitCode = 1;
} else {
  const client = new Anthropic({ maxRetries: 2, timeout: 60_000 });
  const results = await inGroups(CASES.map((c, i) => ({ c, page: pages[i] })), 4, async ({ c, page }): Promise<EvalResult> => {
    // The text read above is used again, so the AI sees exactly what was checked.
    const got = await run(client, c, new Response(page.text, { headers: { "content-type": "text/plain" } }));
    console.log(`${got === c.expected ? "ok   " : "WRONG"} ${c.name}: expected ${c.expected}, got ${got}`);
    return { name: c.name, expected: c.expected, got };
  });
  const { passed, right, unsafe } = grade(results);
  console.log(`${passed ? "PASSED" : "FAILED"}: ${right} of ${CASES.length} right (needs ${NEEDED}), ${unsafe.length} unsafe${unsafe.length ? `: ${unsafe.join(", ")}` : ""}. Cost US$${spent.toFixed(3)}.`);
  process.exitCode = passed ? 0 : 1;
}
