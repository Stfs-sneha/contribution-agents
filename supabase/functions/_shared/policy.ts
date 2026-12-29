import { BudgetExceededError, type Ai } from "./ai.ts";
import type { Deps } from "./deps.ts";
import { decidePolicy, LABEL_TEXT, type Finding, type Source } from "./policy-rules.ts";
import { gatherSources } from "./policy-sources.ts";
import type { SavedPolicy } from "./store.ts";

const MENTIONS_AI = new RegExp([
  "\\b(a\\.?i\\.?|genai|llms?|artificial intelligence|language models?|machine[- ]generated|generative|copilot|chatgpt|gpt|claude|gemini|cursor|codex)\\b",
  "\\b(chatbots?|(automated|coding|code|virtual) (assistants?|agents?)|(automated|automatic|code[- ]generation) tools?|auto[- ]?generated)\\b",
  "\\b(ki|ia|iag|intelligence artificielle|inteligencia artificial|inteligência artificial|künstliche[rn]? intelligenz)\\b", // German, French, Spanish, Portuguese
  "(^|[^\\p{L}])(ии|нейросет)", "人工智能|人工知能|生成式|生成AI|大模型|인공지능", // Russian, Chinese, Japanese, Korean
].join("|"), "iu");

async function hashOf(sources: Source[]): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(sources));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Asks the AI when any document mentions AI or exists to state the AI rules. Then it reads every document,
 * so that a ban written in other words is not hidden behind a page that allows AI.
 */
async function findRules(ai: Ai, sources: Source[]): Promise<Finding[] | null> {
  const filled = sources.map((source, index) => ({ source, index })).filter(({ source }) => source.text.trim() !== "");
  if (!filled.some(({ source }) => source.aboutAi || MENTIONS_AI.test(source.text))) return [];
  const findings = await ai.classifyPolicy(filled.map((r) => r.source));
  return findings?.map((f) => ({ ...f, sourceIndex: filled[f.sourceIndex]?.index ?? -1 })) ?? null;
}

/** Works out a project's AI rules. Returns a note when the AI budget stopped it. */
export async function checkPolicy(deps: Deps & { ai: Ai }, repositoryId: number): Promise<string | void> {
  const { store, ai, now } = deps;
  const [sources, before] = await Promise.all([gatherSources(deps, repositoryId), store.policy(repositoryId)]);
  const content_hash = await hashOf(sources);
  if (before?.content_hash === content_hash) return store.savePolicy(repositoryId, before);

  let findings: Finding[] | null;
  try {
    findings = await findRules(ai, sources);
  } catch (cause) {
    if (!(cause instanceof BudgetExceededError)) throw cause;
    if (!before) await store.savePolicy(repositoryId, { label: "unclear", quote: null, source_url: null, content_hash: null });
    return cause.message;
  }

  const { label, quote, sourceUrl } = decidePolicy(sources, findings ?? []);
  // Without a usable answer, forget the hash so that the next check asks again.
  const after: SavedPolicy = { label, quote, source_url: sourceUrl, content_hash: findings ? content_hash : null };
  if (before && before.label !== label) {
    const at = now().toISOString();
    await store.addEvents([{
      repository_id: repositoryId, external_id: `policy_changed:${repositoryId}:${at}`, kind: "policy_changed", actor: null,
      title: `AI rules changed from "${LABEL_TEXT[before.label]}" to "${LABEL_TEXT[label]}" (${label})`,
      url: sourceUrl ?? before.source_url ?? sources[0]?.url ?? "https://github.com", occurred_at: at,
    }]);
  }
  await store.savePolicy(repositoryId, after);
}
