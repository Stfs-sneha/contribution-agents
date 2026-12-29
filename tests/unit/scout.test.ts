import { expect, test, vi } from "vitest";
import type { Deps } from "../../supabase/functions/_shared/deps";
import { GitHubClient } from "../../supabase/functions/_shared/github";
import { expandOrg, scoreRepo, syncOrgs } from "../../supabase/functions/_shared/scout";
import type { Store } from "../../supabase/functions/_shared/store";
import type { NewJob } from "../../supabase/functions/_shared/types";

const NOW = new Date("2027-01-05T00:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function setup(options: { store?: Partial<Store>; fetchFn?: typeof fetch; github?: (url: string, body: string) => Response }) {
  const jobs: NewJob[] = [];
  const store = { enqueue: async (list: NewJob[]) => void jobs.push(...list), ...options.store } as Store;
  const github = new GitHubClient("t", async (url, init) => options.github!(String(url), String(init?.body ?? "")));
  return { jobs, deps: { store, github, fetchFn: options.fetchFn ?? fetch, now: () => NOW } as Deps };
}

const org = (slug: string, tech_tags: string[]) => ({
  slug, name: slug, tech_tags, topic_tags: [], source_code: `https://github.com/${slug}`, contributor_guidance_url: "", ai_policy_url: "", ideas_link: "",
});
const profile = async () => ({ email: null, github_username: null, skills: ["python"], time_zone: "Asia/Kolkata", ai_budget_usd: 5 });

test("syncOrgs merges the years and queues the best 30 matches once a week", async () => {
  const years: Record<string, unknown[]> = {
    2025: [org("both", ["python"]), org("old", ["c"])],
    2026: [org("both", ["python"]), ...Array.from({ length: 40 }, (_, i) => org(`new-${i}`, ["python"]))],
    2027: [],
  };
  const save = vi.fn(async (rows: { slug: string }[]) => rows.map((r, i) => ({ id: i + 1, slug: r.slug })));
  const { deps, jobs } = setup({
    store: { profile, saveOrganizations: save as unknown as Store["saveOrganizations"] },
    fetchFn: (async (url: string) => json(years[/program\/(\d+)/.exec(url)![1]])) as typeof fetch,
  });
  await syncOrgs(deps);
  const saved = save.mock.calls[0][0] as unknown as { slug: string; years: number[]; match_score: number }[];
  expect(saved.find((o) => o.slug === "both")).toMatchObject({ years: [2025, 2026], match_score: 100 });
  expect(saved.find((o) => o.slug === "old")).toMatchObject({ years: [2025], match_score: 0 });
  expect(jobs).toHaveLength(30);
  expect(jobs[0]).toEqual({ kind: "expand_org", payload: { organizationId: expect.any(Number) }, dedupeKey: expect.stringMatching(/^expand_org:\d+:2027-01-04$/) });
  years[2027] = [org("both", ["python"])];
  await syncOrgs(deps);
  expect((save.mock.calls[1][0] as unknown as typeof saved).find((o) => o.slug === "both")!.years).toEqual([2025, 2026, 2027]);
});

test("syncOrgs saves nothing when a list changes format", async () => {
  const save = vi.fn();
  const { deps } = setup({ store: { profile, saveOrganizations: save }, fetchFn: (async (url: string) => json(url.includes("2026") ? { oops: 1 } : [])) as typeof fetch });
  await expect(syncOrgs(deps)).rejects.toThrow("format");
  expect(save).not.toHaveBeenCalled();
});

const listed = (name: string, stars: number, extra = {}) => ({ full_name: `KubeVirt/${name}`, fork: false, archived: false, pushed_at: daysAgo(1), stargazers_count: stars, ...extra });

async function expand(source_url: string | null) {
  const save = vi.fn(async (_org: number, names: string[]) => names.map((_, i) => i + 1));
  const { deps, jobs } = setup({
    store: { organization: async () => ({ id: 4, source_url, ideas_url: null, years: [2026] }), saveGsocRepositories: save },
    github: () => json([listed("small", 1), listed("fork", 99, { fork: true }), listed("old", 98, { archived: true }), listed("quiet", 97, { pushed_at: daysAgo(91) }), listed("a", 5), listed("b", 7), listed("c", 6)]),
  });
  await expandOrg(deps, 4);
  return { names: save.mock.calls[0]?.[1], jobs };
}
test("expandOrg picks the 3 most starred active repositories of an account", async () => {
  const { names, jobs } = await expand("https://github.com/kubevirt");
  expect(names).toEqual(["kubevirt/b", "kubevirt/c", "kubevirt/a"]);
  expect(jobs.map((j) => [j.kind, j.payload])).toEqual([1, 2, 3].map((repositoryId) => ["score_repo", { repositoryId }]));
});
test("expandOrg uses a repository link as it is", async () => expect((await expand("https://github.com/A/B")).names).toEqual(["a/b"]));
test.each(["https://gitlab.com/a/b", null])("expandOrg adds nothing for %s", async (url) => {
  const { names, jobs } = await expand(url);
  expect(names).toBeUndefined();
  expect(jobs).toEqual([]);
});

const person = (login: string, type = "User") => ({ login, __typename: type });
const pr = (author: string, change = {}) => ({
  createdAt: daysAgo(20), closedAt: daysAgo(18), mergedAt: daysAgo(18), authorAssociation: "CONTRIBUTOR", author: person(author), mergedBy: person("boss"),
  comments: { nodes: [{ createdAt: daysAgo(19), authorAssociation: "MEMBER", author: person("boss") }] }, reviews: { nodes: [] }, ...change,
});
const issue = (change = {}) => ({ author: person("u"), labels: { totalCount: 0 }, comments: { nodes: [] }, ...change });
const week = { target: { nodes: [{ oid: "1" }] } };

function repoAnswer(change = {}) {
  return {
    isArchived: false, languages: { nodes: [{ name: "Go" }] }, pullRequests: { nodes: ["a", "b", "c", "d", "e"].map((l) => pr(l)) },
    issues: { nodes: [issue({ labels: { totalCount: 1 } })] },
    defaultBranchRef: { target: Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`w${i}`, { nodes: week.target.nodes }])) }, ...change,
  };
}
async function score(repository: unknown, earlier: Record<string, number> = {}) {
  const update = vi.fn(), saveHealth = vi.fn();
  const { deps } = setup({
    store: { repository: async () => ({ id: 1, full_name: "o/r" }), updateRepository: update, saveHealth } as unknown as Partial<Store>,
    github: (_url, body) => {
      const { query, variables } = JSON.parse(body);
      if (!query.includes("search(")) return json({ data: { repository }, ...(repository ? {} : { errors: [{ type: "NOT_FOUND", message: "x" }] }) });
      const found = Object.entries(variables as Record<string, string>).map(([k, q]) => [k.replace("q", "a"), { issueCount: earlier[/author:(\S+)/.exec(q)![1]] ?? 0 }]);
      return json({ data: Object.fromEntries(found) });
    },
  });
  await scoreRepo(deps, 1);
  return { update: update.mock.calls[0]?.[1], health: saveHealth.mock.calls[0]?.[1] as { score: number | null; reasons: { signal: string; text: string }[] } | undefined };
}
const text = (h: Awaited<ReturnType<typeof score>>["health"], signal: string) => h!.reasons.find((r) => r.signal === signal)!.text;

test("scoreRepo saves the score and languages, and leaves the last-checked time to Watcher", async () => {
  const { update, health } = await score(repoAnswer());
  expect(update).toEqual({ status: "ok", languages: ["Go"] });
  expect(health!.score).toBe(100);
});
test("scoreRepo marks a missing repository as unavailable", async () => {
  const { update, health } = await score(null);
  expect(update).toMatchObject({ status: "unavailable" });
  expect(health).toBeUndefined();
});
test("scoreRepo marks an archived repository", async () => {
  const { update, health } = await score(repoAnswer({ isArchived: true }));
  expect(update.status).toBe("archived");
  expect(health!.score).toBe(0);
});
test("scoreRepo ignores bots and pull requests closed over 90 days ago", async () => {
  const nodes = [...["a", "b", "c", "d", "e"].map((l) => pr(l)), pr("dependabot", { author: person("dependabot", "Bot") }), pr("z", { closedAt: daysAgo(91) })];
  expect(text((await score(repoAnswer({ pullRequests: { nodes } }))).health, "merged")).toContain("5 of 5");
});
test("scoreRepo counts only people without an earlier merge as first-timers", async () => {
  expect(text((await score(repoAnswer(), { a: 2, b: 1 })).health, "newcomers")).toContain("3 first-time");
});
// One merged maintainer change, so that the project counts as merging on GitHub.
const ownWork = pr("boss", { authorAssociation: "MEMBER" });

test("a bot, the author or another outsider does not count as a maintainer reply", async () => {
  const noise = [
    { createdAt: daysAgo(20), authorAssociation: "MEMBER", author: person("ci", "Bot") },
    { createdAt: daysAgo(20), authorAssociation: "NONE", author: person("fan") },
    { createdAt: daysAgo(20), authorAssociation: "MEMBER", author: person("a") },
  ];
  const nodes = ["a", "a", "a", "a", "a"].map((l) => pr(l, { mergedAt: null, mergedBy: null, comments: { nodes: noise } })).concat(ownWork as never);
  expect(text((await score(repoAnswer({ pullRequests: { nodes } }))).health, "reply")).toContain("14 days or more");
});
test("a young pull request without a reply is left out", async () => {
  const nodes = ["a", "b", "c", "d", "e"].map((l) => pr(l, { createdAt: daysAgo(3), closedAt: daysAgo(1), mergedAt: null, mergedBy: null, comments: { nodes: [] } })).concat(ownWork as never);
  expect(text((await score(repoAnswer({ pullRequests: { nodes } }))).health, "reply")).toBe("No replies to measure");
});
test("a deleted author does not break the score", async () => {
  const nodes = ["a", "b", "c", "d"].map((l) => pr(l)).concat(pr("x", { author: null }) as never);
  expect((await score(repoAnswer({ pullRequests: { nodes }, defaultBranchRef: null }))).health!.score).not.toBeNull();
});
test("scoreRepo ignores merges by robots with ordinary accounts when timing replies", async () => {
  const nodes = [ownWork, ...["a", "b", "c", "d", "e"].map((l) => pr(l, { mergedBy: person("k8s-ci-robot"), comments: { nodes: [] } }))];
  expect(text((await score(repoAnswer({ pullRequests: { nodes } }))).health, "reply")).toContain("14 days or more");
});

async function lookAhead(org: Record<string, unknown>, pages: Record<string, string>) {
  const saveNextIdeas = vi.fn();
  const fetchFn = vi.fn(async (url: string) => (pages[url] ? new Response(pages[url], { headers: { "content-type": "text/html" } }) : new Response("", { status: 404 })));
  const { deps } = setup({
    store: { organization: async () => ({ id: 4, source_url: null, years: [2026], ideas_url: "https://x.test/2026/ideas", ...org }), saveNextIdeas } as unknown as Partial<Store>,
    fetchFn: fetchFn as unknown as typeof fetch,
  });
  await expandOrg(deps, 4);
  return { saved: saveNextIdeas.mock.calls, fetchFn };
}
const page = (words: string) => `<html><body>${words} ${"idea ".repeat(100)}</body></html>`;
test("expandOrg finds an ideas page for GSoC 2027", async () => {
  const { saved } = await lookAhead({}, { "https://x.test/2027/ideas": page("GSoC 2027 ideas") });
  expect(saved).toEqual([[4, "https://x.test/2027/ideas"]]);
});
test.each([["a page that is missing", {}], ["a home page shown instead", { "https://x.test/2027/ideas": page("Welcome to our GSoC wiki") }]])("%s is not a 2027 page", async (_name, pages) => {
  expect((await lookAhead({}, pages as Record<string, string>)).saved).toEqual([[4, null]]);
});
test.each([[{ years: [2026, 2027] }], [{ ideas_url: "https://x.test/ideas" }], [{ ideas_url: "https://x.test/issues?q=GSoC+2026" }], [{ ideas_url: null }]])("expandOrg does not look for a 2027 page for %j", async (change) => {
  const { fetchFn, saved } = await lookAhead(change, {});
  expect(fetchFn).not.toHaveBeenCalled();
  expect(saved).toEqual([]);
});
