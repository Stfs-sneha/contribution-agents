import { expect, test } from "vitest";
import type { Deps } from "../../supabase/functions/_shared/deps";
import { GitHubClient } from "../../supabase/functions/_shared/github";
import type { ActivityEvent, IssueRow, Reply, RepositoryChange, Store } from "../../supabase/functions/_shared/store";
import { importance, isNewcomerLabel, watchRepo } from "../../supabase/functions/_shared/watcher";

const NOW = new Date("2027-01-05T00:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const person = (login: string, type = "User") => ({ login, __typename: type });
let nextId = 0;
const remark = (login: string, days: number, extra = {}) => ({ id: `c${nextId++}`, url: "https://github.com/c", createdAt: daysAgo(days), authorAssociation: "NONE", author: person(login), ...extra });
const pull = (extra = {}) => ({
  id: `p${nextId++}`, number: 1, title: "Fix", url: "https://github.com/o/r/pull/1", updatedAt: daysAgo(1), mergedAt: null as string | null,
  mergedBy: null as unknown, author: person("outsider"), reviews: { nodes: [] as unknown[] }, ...extra,
});
const mergedBy = (login: string, days = 1, type = "User") => pull({ mergedAt: daysAgo(days), updatedAt: daysAgo(days), mergedBy: person(login, type) });
const issue = (number: number, labels: string[], extra = {}) => ({
  id: `i${number}`, number, title: `Issue ${number}`, url: `https://github.com/o/r/issues/${number}`, state: "OPEN", updatedAt: daysAgo(1), author: person("outsider"),
  labels: { nodes: labels.map((name) => ({ name })) }, assignees: { totalCount: 0 }, comments: { nodes: [] as unknown[] },
  timelineItems: { nodes: [] as unknown[] }, closedByPullRequestsReferences: { nodes: [] as unknown[] }, ...extra,
});

type World = {
  pulls?: unknown[][]; issues?: unknown[][]; starters?: unknown[]; releases?: unknown[]; mine?: unknown[];
  name?: string; missing?: boolean; username?: string | null; last?: string | null; known?: string[]; knownIssues?: number[];
};
async function watch(world: World, runs = 1) {
  const events = new Map<string, ActivityEvent>(), replies = new Map<string, Reply>(), issues = new Map<number, IssueRow>();
  const maintainers = new Map<string, number>((world.known ?? []).map((l) => [l, 1]));
  const changes: RepositoryChange[] = [];
  const asked: string[] = [];
  const searches: string[] = [];
  const pageOf = (pages: unknown[][] = [[]], cursor: string | null) => {
    const i = Number(cursor ?? 0);
    return { nodes: pages[i] ?? [], pageInfo: { hasNextPage: i + 1 < pages.length, endCursor: String(i + 1) } };
  };
  const github = new GitHubClient("t", async (_url, init) => {
    const { query, variables } = JSON.parse(String(init!.body));
    const name = /query (\w+)/.exec(query)![1];
    asked.push(name);
    if (name === "Mine") searches.push(variables.q);
    if (name === "Mine") return Response.json({ data: { search: { nodes: world.mine ?? [] } } });
    if (world.missing) return Response.json({ data: { repository: null }, errors: [{ type: "NOT_FOUND", message: "x" }] });
    const repository = name === "Pulls" ? { pullRequests: pageOf(world.pulls, variables.cursor) }
      : name === "Issues" ? { issues: pageOf(world.issues, variables.cursor) }
      : { nameWithOwner: world.name ?? "O/R", isArchived: false, releases: { nodes: world.releases ?? [] }, starters: { nodes: world.starters ?? [] } };
    return Response.json({ data: { repository } });
  });
  const store = {
    repository: async () => ({ id: 1, full_name: "o/r", last_checked_at: world.last === undefined ? null : world.last }),
    profile: async () => ({ github_username: world.username ?? null }),
    maintainers: async () => [...maintainers.keys()],
    saveMaintainers: async (_id: number, rows: { login: string; merges: number }[]) => rows.forEach((r) => maintainers.set(r.login, r.merges)),
    addEvents: async (list: ActivityEvent[]) => list.forEach((e) => events.has(e.external_id) || events.set(e.external_id, e)),
    addReplies: async (list: Reply[]) => list.forEach((r) => replies.has(r.external_id) || replies.set(r.external_id, r)),
    knownIssueNumbers: async () => [...issues.keys(), ...(world.knownIssues ?? [])],
    saveIssues: async (_id: number, rows: IssueRow[]) => rows.forEach((r) => issues.set(r.number, r)),
    updateRepository: async (_id: number, change: RepositoryChange) => void changes.push(change),
  } as unknown as Store;
  let note: string | void = undefined;
  for (let i = 0; i < runs; i++) note = await watchRepo({ store, github, fetchFn: fetch, now: () => NOW } as Deps, 1);
  return { events: [...events.values()], replies: [...replies.values()], issues, maintainers, changes, note, asked, searches };
}
const kinds = (list: ActivityEvent[]) => list.map((e) => e.kind).sort();

test("people who merged are maintainers, bots are not", async () => {
  const { maintainers } = await watch({ pulls: [[mergedBy("ann"), mergedBy("ann", 30), mergedBy("bob"), mergedBy("merge", 1, "Bot"), mergedBy("ci[bot]"), mergedBy("old", 91)]] });
  expect(Object.fromEntries(maintainers)).toEqual({ ann: 2, bob: 1 });
});
test("if only bots merge, trusted reviewers are the maintainers", async () => {
  const reviews = { nodes: [remark("ann", 1, { authorAssociation: "MEMBER" }), remark("fan", 1, { authorAssociation: "CONTRIBUTOR" }), remark("ci", 1, { authorAssociation: "MEMBER", author: person("ci", "Bot") })] };
  const { maintainers, events } = await watch({ pulls: [[{ ...mergedBy("merge", 1, "Bot"), reviews }]] });
  expect([...maintainers.keys()]).toEqual(["ann"]);
  expect(events.map((e) => [e.kind, e.actor])).toEqual([["review", "ann"]]);
});
test("only maintainers' actions become events, and only once", async () => {
  const world: World = {
    pulls: [[mergedBy("ann"), pull({ reviews: { nodes: [remark("ann", 1), remark("fan", 1)] } })]],
    issues: [[issue(5, ["good first issue"], {
      comments: { nodes: [remark("ann", 1), remark("fan", 1)] },
      timelineItems: { nodes: [{ id: "l1", createdAt: daysAgo(1), actor: person("ann"), label: { name: "good first issue" } }, { id: "l2", createdAt: daysAgo(1), actor: person("ann"), label: { name: "bug" } }] },
    })]],
    releases: [{ id: "r1", name: "", tagName: "v2", url: "https://github.com/o/r/releases/v2", publishedAt: daysAgo(1), isDraft: false, author: person("ci", "Bot") }],
  };
  const { events } = await watch(world, 2);
  expect(kinds(events)).toEqual(["issue_reply", "labelled", "merged", "release", "review"]);
  expect(events.find((e) => e.kind === "release")!.title).toContain("v2");
});
test("the first run looks back 7 days, later runs start at the last check", async () => {
  const pulls = [[mergedBy("ann", 2), mergedBy("ann", 6), mergedBy("ann", 8)]];
  expect((await watch({ pulls })).events).toHaveLength(2);
  expect((await watch({ pulls, last: daysAgo(3) })).events).toHaveLength(1);
});
test("maintainers found earlier still count on a quiet day", async () => {
  const { events } = await watch({ pulls: [[pull({ reviews: { nodes: [remark("ann", 1)] } })]], known: ["ann"], last: daysAgo(2) });
  expect(kinds(events)).toEqual(["review"]);
});
test.each([["Good First Issue", true], ["good-first-issue", true], ["🌱 good first issue", true], [":seedling: Help-Wanted", true], ["status: help wanted", true], ["bug", false], ["not helpful", false]])(
  "label %s: %s", (name, expected) => expect(isNewcomerLabel(name)).toBe(expected));
test("saves newcomer issues, including older open ones, and updates known ones", async () => {
  const { issues } = await watch({
    issues: [[
      issue(1, ["help wanted"], { closedByPullRequestsReferences: { nodes: [{ state: "OPEN" }] } }),
      issue(2, ["bug"]), issue(3, ["help wanted"], { state: "CLOSED" }), issue(4, ["help wanted"], { assignees: { totalCount: 1 } }), issue(6, ["bug"]),
    ]],
    starters: [issue(9, ["good first issue"], { updatedAt: daysAgo(200) })], knownIssues: [3, 6],
  });
  expect([...issues.keys()].sort()).toEqual([1, 3, 4, 6, 9]);
  expect(issues.get(1)).toMatchObject({ open: true, assigned: false, has_open_pr: true, labels: ["help wanted"] });
  expect(issues.get(3)!.open).toBe(false);
  expect(issues.get(4)!.assigned).toBe(true);
  expect(issues.get(6)!.open).toBe(false); // no longer meant for newcomers
});
const thread = (nodes: unknown[]) => ({ title: "My change", url: "https://github.com/o/r/pull/7", comments: { nodes }, reviews: { nodes: [remark("ann", 1)] } });
test("replies from others on my open work are saved once", async () => {
  const mine = [thread([remark("fan", 1), remark("Me", 1), remark("ci", 1, { author: person("ci", "Bot") }), remark("fan", 9)])];
  const { replies } = await watch({ username: "me", mine }, 2);
  expect(replies.map((r) => r.actor).sort()).toEqual(["ann", "fan"]);
  expect(replies[0]).toMatchObject({ repository_id: 1, title: "My change" });
});
test("without a GitHub username replies are skipped", async () => {
  const { asked, replies } = await watch({ username: null });
  expect(asked).not.toContain("Mine");
  expect(replies).toEqual([]);
});
test("a missing repository is marked and nothing else changes", async () => {
  const { changes, events } = await watch({ missing: true });
  expect(changes).toEqual([{ status: "unavailable" }]);
  expect(events).toEqual([]);
});
test("a renamed repository keeps its history under the new name", async () => {
  expect((await watch({ name: "New/Name" })).changes).toEqual([{ status: "ok", full_name: "new/name", last_checked_at: NOW.toISOString() }]);
  expect((await watch({})).changes).toEqual([{ status: "ok", last_checked_at: NOW.toISOString() }]);
});
test("a busy repository stops after 3 pages and says so", async () => {
  const pulls = Array.from({ length: 5 }, () => [mergedBy("ann", 1)]);
  const { events, note } = await watch({ pulls });
  expect(events).toHaveLength(3);
  expect(note).toBe("Busy repository: showing the latest activity");
  expect((await watch({ pulls: [[mergedBy("ann", 1)], [mergedBy("ann", 95)], [mergedBy("ann", 96)], [mergedBy("ann", 97)]] })).note).toBeUndefined();
});
test("importance puts rule changes first and labels last", () => {
  const order = ["policy_changed", "release", "merged", "review", "issue_reply", "labelled"];
  expect([...order].reverse().sort((a, b) => importance(b) - importance(a))).toEqual(order);
});
test("merge robots with ordinary accounts are not maintainers, and reviewers still are", async () => {
  const reviews = { nodes: [remark("ann", 1, { authorAssociation: "MEMBER" })] };
  const { maintainers } = await watch({ pulls: [[{ ...mergedBy("kubevirt-bot"), reviews }, mergedBy("k8s-ci-robot"), mergedBy("bors"), mergedBy("bob")]] });
  expect([...maintainers.keys()].sort()).toEqual(["ann", "bob"]);
});
test("replies are also found on work that was just closed", async () => {
  const { searches } = await watch({ username: "me", last: daysAgo(1) });
  expect(searches).toEqual(["repo:o/r author:me updated:>=2027-01-04T00:00:00Z sort:updated-desc"]);
});
