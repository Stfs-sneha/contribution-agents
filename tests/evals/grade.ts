import type { PolicyLabel } from "../../supabase/functions/_shared/policy-rules.ts";

/** got is null when the page could not be read. */
export type EvalResult = { name: string; expected: PolicyLabel; got: PolicyLabel | null };
export const NEEDED = 17;

const isOpen = (label: PolicyLabel | null) => label === "allowed" || label === "disclose";

/** One project wrongly shown as open to AI is worse than many shown as unclear, so it fails the whole check. */
export function grade(results: EvalResult[]): { passed: boolean; right: number; unsafe: string[]; unread: string[] } {
  const right = results.filter((r) => r.got === r.expected).length;
  const unsafe = results.filter((r) => !isOpen(r.expected) && isOpen(r.got)).map((r) => r.name);
  const unread = results.filter((r) => r.got === null).map((r) => r.name);
  return { passed: right >= NEEDED && unsafe.length === 0 && unread.length === 0, right, unsafe, unread };
}
