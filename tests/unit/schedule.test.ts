import { describe, expect, test } from "vitest";
import { dueJobs } from "../../supabase/functions/_shared/schedule";

const keys = (iso: string, zone = "Asia/Kolkata", repos: number[] = [7]) =>
  dueJobs(new Date(iso), zone, repos).map((j) => j.dedupeKey);
const kinds = (iso: string) => dueJobs(new Date(iso), "Asia/Kolkata", [7, 9]).map((j) => j.kind).sort();

describe("dueJobs", () => {
  // 2027-01-05 is a Tuesday. India is UTC+5:30.
  test("nothing is due at 04:59 local time", () => {
    expect(keys("2027-01-04T23:29:00Z")).toEqual([]);
  });
  test("daily work starts at 05:00 for every followed repository", () => {
    expect(kinds("2027-01-04T23:30:00Z")).toEqual(["score_repo", "score_repo", "sync_orgs", "watch_repo", "watch_repo"]);
    const watch = dueJobs(new Date("2027-01-04T23:30:00Z"), "Asia/Kolkata", [7]).find((j) => j.kind === "watch_repo");
    expect(watch).toEqual({ kind: "watch_repo", payload: { repositoryId: 7 }, dedupeKey: "watch_repo:7:2027-01-05" });
  });
  test("Mondays also check each AI policy", () => {
    expect(kinds("2027-01-03T23:30:00Z").filter((k) => k === "check_policy")).toHaveLength(2);
    expect(kinds("2027-01-04T23:30:00Z")).not.toContain("check_policy");
  });
  test("the email is due from 08:00 and stays due late in the day", () => {
    expect(kinds("2027-01-05T02:29:00Z")).not.toContain("send_digest");
    expect(kinds("2027-01-05T02:30:00Z")).toContain("send_digest");
    expect(kinds("2027-01-05T15:30:00Z")).toContain("send_digest");
  });
  test("the email key uses the local date", () => {
    expect(keys("2027-01-05T03:00:00Z")).toContain("send_digest:2027-01-05");
    expect(keys("2027-01-05T19:00:00Z")).not.toContain("send_digest:2027-01-05"); // 00:30 on Jan 6
  });
  test.each([["2027-03-14T05:00:00Z", 23, "2027-03-14"], ["2027-11-07T04:00:00Z", 25, "2027-11-07"]])(
    "a clock-change day starting %s gives exactly one email",
    (midnight, hours, date) => {
      const found = new Set<string>();
      for (let m = 0; m < hours * 60; m += 5) {
        const at = new Date(Date.parse(midnight) + m * 60_000).toISOString();
        for (const k of keys(at, "America/New_York")) if (k.startsWith("send_digest")) found.add(k);
      }
      expect([...found]).toEqual([`send_digest:${date}`]);
    },
  );
});
