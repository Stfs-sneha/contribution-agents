import { describe, expect, test } from "vitest";
import orgs from "../../src/app/welcome/orgs.json";
import { dayIndex, DAYS, dayText, SEASON } from "../../src/app/welcome/season";

describe("the 183 blocks as days", () => {
  test("there is one day for each organization, ending on results day", () => {
    expect(orgs.names).toHaveLength(DAYS);
    expect(dayIndex(new Date("2026-10-29T12:00:00Z"))).toBe(0);
    expect(dayIndex(new Date("2027-04-29T18:00:00Z"))).toBe(DAYS - 1);
  });
  test("the marked days are the real GSoC dates", () => {
    expect(SEASON.map((s) => [dayText(s.from), dayText(s.to)])).toEqual([["18 February", "18 February"], ["15 March", "30 March"], ["29 April", "29 April"]]);
  });
  test("days outside the season stay outside", () => {
    expect(dayIndex(new Date("2026-10-28T23:00:00Z"))).toBe(-1);
    expect(dayIndex(new Date("2027-05-01T00:00:00Z"))).toBeGreaterThanOrEqual(DAYS);
  });
});
