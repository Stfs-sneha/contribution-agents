import type { Deps } from "./deps.ts";
import { parseGitHubUrl } from "./github.ts";
import { fetchOrganizations, type GsocOrg } from "./gsoc.ts";
import { healthScore, type HealthInput } from "./health.ts";
import { matchScore } from "./match.ts";

const GSOC_YEARS = [2025, 2026, 2027];
const BEST_MATCHES = 30;
const REPOS_PER_ORG = 3;
const DAY = 86_400_000;
const WINDOW_DAYS = 90;
const WEEKS = 13;
const REPLY_LIMIT_HOURS = 14 * 24;
const MAX_NEWCOMER_CHECKS = 20;

/** Monday of this week (UTC). Used in job keys so weekly work is added once. */
function weekKey(now: Date): string {
  const monday = new Date(now.getTime() - ((now.getUTCDay() + 6) % 7) * DAY);
  return monday.toISOString().slice(0, 10);
}

/** Refreshes the GSoC organizations and picks the best matches for a closer look. */
export async function syncOrgs({ store, fetchFn, now }: Deps): Promise<void> {
  const profile = await store.profile();
  // Read every year before saving, so a broken list never replaces good data.
  const lists = await Promise.all(GSOC_YEARS.map((year) => fetchOrganizations(year, fetchFn)));
  const merged = new Map<string, GsocOrg & { years: number[] }>();
  lists.forEach((orgs, i) => {
    for (const org of orgs) merged.set(org.slug, { ...org, years: [...(merged.get(org.slug)?.years ?? []), GSOC_YEARS[i]] });
  });
  const rows = [...merged.values()].map((org) => ({ ...org, match_score: matchScore(profile?.skills ?? [], [...org.tech_tags, ...org.topic_tags]) }));
  if (rows.length === 0) return;

  const ids = new Map((await store.saveOrganizations(rows)).map((o) => [o.slug, o.id]));
  const best = rows
    .filter((o) => o.match_score > 0)
    .sort((a, b) => b.match_score - a.match_score || Math.max(...b.years) - Math.max(...a.years) || b.years.length - a.years.length || a.slug.localeCompare(b.slug))
    .slice(0, BEST_MATCHES);
  const week = weekKey(now());
  await store.enqueue(best.map((o) => {
    const organizationId = ids.get(o.slug)!;
    return { kind: "expand_org" as const, payload: { organizationId }, dedupeKey: `expand_org:${organizationId}:${week}` };
  }));
}

type ListedRepo = { full_name: string; fork: boolean; archived: boolean; pushed_at: string | null; stargazers_count: number };

/** Finds an organization's main repositories and asks for their scores. */
export async function expandOrg({ store, github, now }: Deps, organizationId: number): Promise<void> {
  const org = await store.organization(organizationId);
  const target = org?.source_url ? parseGitHubUrl(org.source_url) : null;
  if (!target) return;
  let names: string[];
  if (target.repo) {
    names = [`${target.owner}/${target.repo}`];
  } else {
    const repos = await github.rest<ListedRepo[]>(`/users/${target.owner}/repos?type=owner&sort=pushed&direction=desc&per_page=100`);
    const since = now().getTime() - WINDOW_DAYS * DAY;
    names = (repos ?? [])
      .filter((r) => !r.fork && !r.archived && r.pushed_at !== null && Date.parse(r.pushed_at) >= since)
      .sort((a, b) => b.stargazers_count - a.stargazers_count)
      .slice(0, REPOS_PER_ORG)
      .map((r) => r.full_name);
  }
  if (names.length === 0) return;
  const ids = await store.saveGsocRepositories(organizationId, names.map((n) => n.toLowerCase()));
  const week = weekKey(now());
  await store.enqueue(ids.map((repositoryId) => ({ kind: "score_repo" as const, payload: { repositoryId }, dedupeKey: `score_repo:${repositoryId}:week:${week}` })));
}

type Person = { login: string; __typename: string } | null;
type Remark = { createdAt: string | null; authorAssociation: string; author: Person };
type PullRequest = {
  createdAt: string; closedAt: string; mergedAt: string | null; authorAssociation: string; author: Person; mergedBy: Person;
  comments: { nodes: Remark[] }; reviews: { nodes: Remark[] };
};
type Issue = { author: Person; labels: { totalCount: number } | null; comments: { nodes: Remark[] } };
type RepoAnswer = {
  repository: null | {
    isArchived: boolean;
    languages: { nodes: { name: string }[] };
    pullRequests: { nodes: PullRequest[] };
    issues: { nodes: Issue[] };
    defaultBranchRef: null | { target: Record<string, { nodes: unknown[] } | undefined> };
  };
};

const weekAliases = Array.from({ length: WEEKS }, (_, i) => i);
export const REPO_QUERY = `query($owner: String!, $name: String!, $since: DateTime!, ${weekAliases.map((i) => `$from${i}: GitTimestamp!, $to${i}: GitTimestamp!`).join(", ")}) {
  repository(owner: $owner, name: $name) {
    isArchived
    languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { nodes { name } }
    pullRequests(states: [CLOSED, MERGED], first: 100, orderBy: { field: UPDATED_AT, direction: DESC }) {
      nodes {
        createdAt closedAt mergedAt authorAssociation
        author { login __typename }
        mergedBy { login __typename }
        comments(first: 10) { nodes { createdAt authorAssociation author { login __typename } } }
        reviews(first: 10) { nodes { createdAt: submittedAt authorAssociation author { login __typename } } }
      }
    }
    issues(first: 100, orderBy: { field: CREATED_AT, direction: DESC }, filterBy: { since: $since }) {
      nodes {
        author { login __typename }
        labels(first: 1) { totalCount }
        comments(first: 10) { nodes { createdAt authorAssociation author { login __typename } } }
      }
    }
    defaultBranchRef { target { ... on Commit { ${weekAliases.map((i) => `w${i}: history(first: 1, since: $from${i}, until: $to${i}) { nodes { oid } }`).join(" ")} } } }
  }
}`;

export const newcomerQuery = (count: number) =>
  `query(${Array.from({ length: count }, (_, i) => `$q${i}: String!`).join(", ")}) { ${
    Array.from({ length: count }, (_, i) => `a${i}: search(query: $q${i}, type: ISSUE, first: 1) { issueCount }`).join(" ")} }`;

const MAINTAINER = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const isBot = (p: Person) => p?.__typename === "Bot" || /\[bot\]$/.test(p?.login ?? "");
const isMaintainerRemark = (r: Remark, author: Person) =>
  MAINTAINER.has(r.authorAssociation) && !isBot(r.author) && r.author !== null && r.author.login !== author?.login;

/** Hours to the first maintainer reply. undefined means it is too early to tell. */
function replyTime(pr: PullRequest, now: number): number | null | undefined {
  const opened = Date.parse(pr.createdAt);
  const replies = [...pr.comments.nodes, ...pr.reviews.nodes].filter((r) => r.createdAt && isMaintainerRemark(r, pr.author)).map((r) => Date.parse(r.createdAt!));
  if (pr.mergedAt && pr.mergedBy && !isBot(pr.mergedBy) && pr.mergedBy.login !== pr.author?.login) replies.push(Date.parse(pr.mergedAt));
  if (replies.length) return Math.max(0, Math.min(...replies) - opened) / 3_600_000;
  return now - opened < REPLY_LIMIT_HOURS * 3_600_000 ? undefined : null;
}

async function countNewcomers({ github }: Deps, fullName: string, merged: PullRequest[], since: string): Promise<number> {
  const authors = [...new Set(merged.filter((p) => p.author && !MAINTAINER.has(p.authorAssociation)).map((p) => p.author!.login))]
    .filter((login) => /^[\w-]+$/.test(login)).slice(0, MAX_NEWCOMER_CHECKS);
  if (authors.length === 0) return 0;
  const variables = Object.fromEntries(authors.map((login, i) => [`q${i}`, `repo:${fullName} is:pr is:merged author:${login} merged:<${since.slice(0, 10)}`]));
  const found = await github.graphql<Record<string, { issueCount: number }>>(newcomerQuery(authors.length), variables);
  return Object.values(found).filter((r) => r.issueCount === 0).length;
}

/** Measures one repository from its last 90 days. */
export async function scoreRepo(deps: Deps, repositoryId: number): Promise<void> {
  const { store, github, now } = deps;
  const repo = await store.repository(repositoryId);
  if (!repo) return;
  const time = now().getTime();
  const since = new Date(time - WINDOW_DAYS * DAY).toISOString();
  const [owner, name] = repo.full_name.split("/");
  const weeks = Object.fromEntries(weekAliases.flatMap((i) => [
    [`from${i}`, new Date(time - (i + 1) * 7 * DAY).toISOString()],
    [`to${i}`, new Date(time - i * 7 * DAY).toISOString()],
  ]));
  const { repository } = await github.graphql<RepoAnswer>(REPO_QUERY, { owner, name, since, ...weeks });
  const last_checked_at = now().toISOString();
  if (!repository) return store.updateRepository(repositoryId, { status: "unavailable", last_checked_at });

  const closed = repository.pullRequests.nodes.filter((p) => p.closedAt >= since && !isBot(p.author));
  const merged = closed.filter((p) => p.mergedAt);
  // A maintainer's own pull requests say nothing about how outsiders are treated.
  const fromOutside = closed.filter((p) => !MAINTAINER.has(p.authorAssociation));
  const input: HealthInput = {
    archived: repository.isArchived,
    closedPrs: closed.map((p) => ({ merged: p.mergedAt !== null })),
    replyHours: fromOutside.map((p) => replyTime(p, time)).filter((h) => h !== undefined),
    firstTimeMerged: repository.isArchived ? 0 : await countNewcomers(deps, repo.full_name, merged, since),
    issues: repository.issues.nodes.filter((i) => !isBot(i.author)).map((i) => ({
      handled: (i.labels?.totalCount ?? 0) > 0 || i.comments.nodes.some((c) => isMaintainerRemark(c, i.author)),
    })),
    activeWeeks: weekAliases.filter((i) => repository.defaultBranchRef?.target[`w${i}`]?.nodes.length).length,
  };
  await store.saveHealth(repositoryId, healthScore(input));
  await store.updateRepository(repositoryId, {
    status: repository.isArchived ? "archived" : "ok", languages: repository.languages.nodes.map((l) => l.name), last_checked_at,
  });
}
