import { BudgetExceededError, type Ai } from "./ai.ts";
import type { Deps } from "./deps.ts";
import { decidePolicy, type Finding, type PolicyLabel, type Source } from "./policy-rules.ts";
import { gatherSources } from "./policy-sources.ts";
import type { SavedPolicy } from "./store.ts";

const MENTIONS_AI = /\b(a\.?i\.?|genai|llms?|artificial intelligence|language models?|machine[- ]generated|generative|copilot|chatgpt|gpt|claude|gemini|cursor|codex)\b/i;

export const LABEL_TEXT: Record<PolicyLabel, string> = {
  allowed: "AI help is allowed",
  disclose: "AI help is allowed if you disclose it",
  no_ai_content: "No AI-written content",
  no_ai_at_all: "No AI at all",
  unclear: "Unclear",
};

async function hashOf(sources: Source[]): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(sources));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Asks the AI only about documents that mention AI at all. The indexes refer to the full list. */
async function findRules(ai: Ai, sources: Source[]): Promise<Finding[] | null> {
  const relevant = sources.map((source, index) => ({ source, index })).filter(({ source }) => MENTIONS_AI.test(source.text));
  if (relevant.length === 0) return [];
  const findings = await ai.classifyPolicy(relevant.map((r) => r.source));
  return findings?.map((f) => ({ ...f, sourceIndex: relevant[f.sourceIndex]?.index ?? -1 })) ?? null;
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
