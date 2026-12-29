import { describe, expect, test } from "vitest";
import { nextDeadline } from "../../supabase/functions/_shared/deadlines";
import { buildDigest, rankIssue, type DigestData } from "../../supabase/functions/_shared/digest";

const NOW = new Date("2027-01-05T03:00:00Z");
const hoursAgo = (n: number) => new Date(NOW.getTime() - n * 3_600_000).toISOString();
const ok = (agent: string, hours: number) => ({ agent, ok: true, detail: null as string | null, finished_at: hoursAgo(hours) });
const repo = (id: number, change = {}) => ({ id, full_name: `o/r${id}`, followed: true, status: "ok", health: 80 as number | null, match: 100, label: "allowed" as const, ...change });
const issue = (number: number, change = {}) => ({ repository_id: 1, title: `Issue ${number}`, url: `https://github.com/o/r1/issues/${number}`, open: true, assigned: false, has_open_pr: false, updated_at: hoursAgo(24 * number), ...change });
const event = (kind: string, hours: number) => ({ repo: "o/r1", kind, actor: "ann", title: `${kind} ${hours}`, url: "https://github.com/x", occurred_at: hoursAgo(hours) });
const base: DigestData = { replies: [], issues: [], repos: [repo(1)], events: [], jobs: [], runs: [ok("scout", 3), ok("watcher", 3), ok("reporter", 24)] };
const build = (change: Partial<DigestData> = {}) => buildDigest({ ...base, ...change }, NOW, "Asia/Kolkata");

describe("deadlines", () => {
  test.each([
    ["2026-12-29T06:00:00Z", "GSoC organizations are announced", 51],
    ["2027-02-18T18:00:01Z", "GSoC applications open", 25],
    ["2027-03-15T18:00:01Z", "GSoC applications close", 15],
    ["2027-03-30T12:00:00Z", "GSoC applications close", 0],
    ["2027-04-01T00:00:00Z", "GSoC results are announced", 28],
  ])("at %s the next one is %s in %i days", (now, name, daysLeft) => expect(nextDeadline(new Date(now), "Asia/Kolkata")).toMatchObject({ name, daysLeft }));
  test("none are left after the results", () => expect(nextDeadline(new Date("2027-04-29T18:00:01Z"), "Asia/Kolkata")).toBeNull());
});

describe("buildDigest", () => {
  test("ranks by health, match and age", () => {
    expect(rankIssue({ health: 80, match: 100, ageDays: 10 })).toBeCloseTo(89);
    expect(rankIssue({ health: null, match: 0, ageDays: 500 })).toBeCloseTo(20);
  });
  test("suggests at most 3 free issues from followed, healthy projects", () => {
    const digest = build({
      repos: [repo(1), repo(2, { followed: false }), repo(3, { status: "archived" }), repo(4, { health: 10, label: null })],
      issues: [issue(1), issue(2), issue(3, { assigned: true }), issue(4, { open: false }), issue(5, { has_open_pr: true }), issue(6, { repository_id: 2 }), issue(7, { repository_id: 3 }), issue(8, { repository_id: 4 }), issue(9)],
    });
    expect(digest.issues.map((i) => i.title)).toEqual(["Issue 1", "Issue 2", "Issue 9"]);
    expect(digest.issues[0]).toEqual({ title: "Issue 1", url: "https://github.com/o/r1/issues/1", repo: "o/r1", health: 80, label: "allowed" });
    expect(build({ repos: [repo(4, { label: null })], issues: [issue(1, { repository_id: 4 })] }).issues[0].label).toBeNull();
  });
  test("shows at most 5 updates, the most important first, then the newest", () => {
    const events = [event("labelled", 1), event("merged", 5), event("merged", 2), event("policy_changed", 20), event("release", 9), event("review", 1)];
    expect(build({ events }).updates.map((u) => u.title)).toEqual(["policy_changed 20", "release 9", "merged 2", "merged 5", "review 1"]);
  });
  test("a healthy day has no problems", () => expect(build().problems).toEqual([]));
  test("lists failed jobs, missing projects and the AI limit", () => {
    const problems = build({
      jobs: [{ kind: "check_policy" }, { kind: "check_policy" }], repos: [repo(1, { status: "unavailable" }), repo(2, { status: "unavailable", followed: false })],
      runs: [...base.runs, { ...ok("policy", 1), detail: "AI limit reached" }],
    }).problems.join("\n");
    expect(problems).toContain("Checking AI rules failed 2 times");
    expect(problems).toContain("o/r1 is no longer available");
    expect(problems).not.toContain("o/r2");
    expect(problems).toContain("AI limit");
  });
  test("reports an agent without a success in 26 hours", () => {
    expect(build({ runs: [{ ...ok("scout", 1), ok: false }, ok("scout", 27), ok("watcher", 25), ok("reporter", 27)] }).problems).toEqual(["Scout has not finished a run in 26 hours", "Reporter has not finished a run in 26 hours"]);
  });
  test("does not expect Watcher without followed projects, or Reporter before its first email", () => {
    expect(build({ repos: [repo(1, { followed: false })], runs: [ok("scout", 1)] }).problems).toEqual([]);
  });
});
