import { describe, expect, test } from "vitest";
import { healthScore, type HealthInput } from "../../supabase/functions/_shared/health";

const many = <T,>(n: number, value: T) => Array.from({ length: n }, () => value);
const perfect: HealthInput = {
  archived: false, closedPrs: many(10, { merged: true }), replyHours: [24], firstTimeMerged: 3,
  issues: many(4, { handled: true }), activeWeeks: 13,
};
const points = (change: Partial<HealthInput>, signal: string) =>
  healthScore({ ...perfect, ...change }).reasons.find((r) => r.signal === signal)?.points;

describe("healthScore", () => {
  test("a perfect project scores 100 and shows where the points come from", () => {
    const { score, reasons } = healthScore(perfect);
    expect(score).toBe(100);
    expect(reasons.map((r) => [r.signal, r.max])).toEqual([["merged", 25], ["reply", 25], ["newcomers", 20], ["issues", 15], ["activity", 15]]);
  });
  test("an archived project scores 0", () => expect(healthScore({ ...perfect, archived: true }).score).toBe(0));
  test("fewer than 5 closed pull requests is not enough data", () => {
    const result = healthScore({ ...perfect, closedPrs: many(4, { merged: true }) });
    expect(result.score).toBeNull();
    expect(result.reasons[0].text).toContain("Not enough data");
  });
  test("half merged gives half the points", () => {
    expect(points({ closedPrs: [...many(5, { merged: true }), ...many(5, { merged: false })] }, "merged")).toBe(12.5);
  });
  test.each([[[1], 25], [[24], 25], [[180], 12.5], [[336], 0], [[900], 0], [[null], 0], [[24, null, 24], 25], [[24, null], 12.5]])(
    "reply times %j give %d points", (replyHours, expected) => expect(points({ replyHours }, "reply")).toBeCloseTo(expected));
  test.each([[0, 0], [1, 7], [2, 14], [3, 20], [9, 20]])("%i first-time contributors give %i", (firstTimeMerged, expected) =>
    expect(points({ firstTimeMerged }, "newcomers")).toBe(expected));
  test("activity counts weeks out of 13", () => expect(points({ activeWeeks: 6 }, "activity")).toBeCloseTo((15 * 6) / 13));
  test("a signal without data is left out and the rest is scaled to 100", () => {
    expect(healthScore({ ...perfect, issues: [], replyHours: [] }).score).toBe(100);
    expect(points({ issues: [] }, "issues")).toBeNull();
    // 25 + 25 + 0 + 15 of the remaining 85
    expect(healthScore({ ...perfect, issues: [], firstTimeMerged: 0 }).score).toBe(76);
  });
  test("a busy project that never merges on GitHub is not judged", () => {
    const result = healthScore({ ...perfect, closedPrs: many(20, { merged: false }) });
    expect(result.score).toBeNull();
    expect(result.reasons[0].text).toContain("This project may merge outside GitHub");
  });
  test.each([[98, 1, 13], [20, 0, 6]])("%i closed with %i merged and %i active weeks probably merges elsewhere", (closed, merged, activeWeeks) => {
    expect(healthScore({ ...perfect, closedPrs: [...many(merged, { merged: true }), ...many(closed - merged, { merged: false })], activeWeeks }).score).toBeNull();
  });
  test("a quiet project that merges nothing gets a low score", () => {
    expect(healthScore({ archived: false, closedPrs: many(20, { merged: false }), replyHours: [null], firstTimeMerged: 0, issues: [{ handled: false }], activeWeeks: 1 }).score).toBe(1);
  });
});
