export type HealthInput = {
  archived: boolean;
  closedPrs: { merged: boolean }[];
  /** Hours until a maintainer first replied. null means no reply after 14 days. */
  replyHours: (number | null)[];
  firstTimeMerged: number;
  /** handled means labelled or answered. */
  issues: { handled: boolean }[];
  /** Weeks with at least one change, out of the last 13. */
  activeWeeks: number;
};
export type HealthReason = { signal: string; points: number | null; max: number; text: string };
export type Health = { score: number | null; reasons: HealthReason[] };

const FAST_REPLY_HOURS = 24;
const NO_REPLY_HOURS = 14 * 24;
const WEEKS = 13;
// Below this share of merged pull requests, a project that keeps changing probably merges elsewhere.
const FEW_MERGED = 0.1;
const QUIET_WEEKS = 3;
const NEWCOMER_POINTS = [0, 7, 14, 20];

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
const only = (score: number | null, text: string): Health => ({ score, reasons: [{ signal: "summary", points: null, max: 0, text }] });
const duration = (hours: number) => (hours < 48 ? `${Math.round(hours)} hours` : `${Math.round(hours / 24)} days`);

/** How welcoming and active a project looks over the last 90 days, 0-100. null means it cannot be judged fairly. */
export function healthScore(input: HealthInput): Health {
  const { closedPrs, issues, activeWeeks, firstTimeMerged } = input;
  if (input.archived) return only(0, "This project is archived and accepts no changes");
  if (closedPrs.length < 5) return only(null, `Not enough data: only ${closedPrs.length} pull requests were closed in 90 days`);
  const merged = closedPrs.filter((p) => p.merged).length;
  if (merged / closedPrs.length < FEW_MERGED && activeWeeks > QUIET_WEEKS) {
    return only(null, "This project may merge outside GitHub, so its pull requests cannot be scored");
  }

  const reply = input.replyHours.length ? median(input.replyHours.map((h) => Math.min(h ?? NO_REPLY_HOURS, NO_REPLY_HOURS))) : null;
  const handled = issues.filter((i) => i.handled).length;
  const reasons: HealthReason[] = [
    { signal: "merged", max: 25, points: (25 * merged) / closedPrs.length, text: `${merged} of ${closedPrs.length} closed pull requests were merged` },
    {
      signal: "reply", max: 25,
      points: reply === null ? null : 25 * Math.min(1, (NO_REPLY_HOURS - reply) / (NO_REPLY_HOURS - FAST_REPLY_HOURS)),
      text: reply === null ? "No replies to measure"
        : reply >= NO_REPLY_HOURS ? "Maintainers usually take 14 days or more to reply"
        : `Maintainers usually reply within ${duration(reply)}`,
    },
    { signal: "newcomers", max: 20, points: NEWCOMER_POINTS[Math.min(3, firstTimeMerged)], text: `${firstTimeMerged} first-time contributors had work merged` },
    {
      signal: "issues", max: 15, points: issues.length ? (15 * handled) / issues.length : null,
      text: issues.length ? `${handled} of ${issues.length} new issues were labelled or answered` : "No new issues to measure",
    },
    { signal: "activity", max: 15, points: (15 * activeWeeks) / WEEKS, text: `Active in ${activeWeeks} of the last ${WEEKS} weeks` },
  ];
  const measured = reasons.filter((r) => r.points !== null);
  const total = measured.reduce((sum, r) => sum + r.points!, 0);
  const max = measured.reduce((sum, r) => sum + r.max, 0);
  return { score: Math.round((100 * total) / max), reasons };
}
