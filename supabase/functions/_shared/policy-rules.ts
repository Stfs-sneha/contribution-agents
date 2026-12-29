export type PolicyLabel = "allowed" | "disclose" | "no_ai_content" | "no_ai_at_all" | "unclear";
export type Source = { url: string; text: string; status: "ok" | "absent" | "unreadable" | "too_long"; /** A page or file that exists to state the AI rules. */ aboutAi?: true };
export type Finding = { sourceIndex: number; label: Exclude<PolicyLabel, "unclear">; quote: string };
export type Decision = { label: PolicyLabel; quote: string | null; sourceUrl: string | null };

export const LABEL_TEXT: Record<PolicyLabel, string> = {
  allowed: "AI help is allowed",
  disclose: "AI help is allowed if you disclose it",
  no_ai_content: "No AI-written content",
  no_ai_at_all: "No AI at all",
  unclear: "Unclear",
};

const STRICTNESS: Record<Finding["label"], number> = { allowed: 0, disclose: 1, no_ai_content: 2, no_ai_at_all: 3 };
const UNCLEAR: Decision = { label: "unclear", quote: null, sourceUrl: null };
const collapse = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * Turns what the AI found into one label. Only sentences that really stand in the source count,
 * the strictest rule wins, and any doubt ends in "unclear".
 */
export function decidePolicy(sources: Source[], findings: Finding[]): Decision {
  const texts = sources.map((s) => collapse(s.text));
  const isReal = (f: Finding) => collapse(f.quote) !== "" && (texts[f.sourceIndex]?.includes(collapse(f.quote)) ?? false);
  const real = findings.filter(isReal).sort((a, b) => STRICTNESS[b.label] - STRICTNESS[a.label]);
  const best = real[0];
  if (!best) return UNCLEAR;
  if (findings.some((f) => !isReal(f) && STRICTNESS[f.label] > STRICTNESS[best.label])) return UNCLEAR;
  const partlyRead = sources.some((s) => s.status === "unreadable" || s.status === "too_long");
  if (partlyRead && STRICTNESS[best.label] < STRICTNESS.no_ai_content) return UNCLEAR;
  return { label: best.label, quote: collapse(best.quote), sourceUrl: sources[best.sourceIndex].url };
}

/** The label to act on: your own correction, or else what was found. */
export function effectiveLabel(row: { label: PolicyLabel; override_label: PolicyLabel | null }): PolicyLabel {
  return row.override_label ?? row.label;
}
