import type { Deps } from "./deps.ts";
import { isBot, isTrusted, type Person } from "./people.ts";
import type { ActivityEvent, IssueRow, Reply } from "./store.ts";

const DAY = 86_400_000;
const FIRST_LOOK_DAYS = 7;
const MAINTAINER_DAYS = 90;
const MAX_PAGES = 3;
const BUSY_NOTE = "Busy repository: showing the latest activity";

const KINDS = ["labelled", "issue_reply", "review", "merged", "release", "policy_changed"];
/** Higher means more important. */
export const importance = (kind: string): number => KINDS.indexOf(kind);

/** True for "good first issue" and "help wanted" in any spelling: capitals, hyphens or emoji. */
export function isNewcomerLabel(name: string): boolean {
  const plain = name.toLowerCase().replace(/[^a-z]+/g, " ");
  return /\b(good first issue|help wanted)\b/.test(plain);
}

type Remark = { id: string; url: string; createdAt: string | null; authorAssociation: string; author: Person };
type Pull = {
  id: string; number: number; title: string; url: string; updatedAt: string; mergedAt: string | null; mergedBy: Person; author: Person;
  reviews: { nodes: Remark[] };
};
type Issue = {
  number: number; title: string; url: string; state: string; updatedAt: string; author: Person;
  labels: { nodes: { name: string }[] } | null; assignees: { totalCount: number }; comments: { nodes: Remark[] };
  timelineItems: { nodes: { id: string; createdAt: string; actor: Person; label: { name: string } }[] };
  closedByPullRequestsReferences: { nodes: { state: string }[] } | null;
};
type Release = { id: string; name: string | null; tagName: string; url: string; publishedAt: string | null; isDraft: boolean; author: Person };
type Overview = { nameWithOwner: string; isArchived: boolean; releases: { nodes: Release[] }; starters: { nodes: Issue[] } };
type Page<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
type Thread = { title: string; url: string; comments: { nodes: Remark[] }; reviews?: { nodes: Remark[] } };

const PERSON = "{ login __typename }";
const REMARK = `id url createdAt authorAssociation author ${PERSON}`;
const REVIEW = `id url createdAt: submittedAt authorAssociation author ${PERSON}`;
const ISSUE = `number title url state updatedAt author ${PERSON}
  labels(first: 20) { nodes { name } } assignees(first: 1) { totalCount }
  comments(last: 10) { nodes { ${REMARK} } }
  timelineItems(last: 10, itemTypes: [LABELED_EVENT]) { nodes { ... on LabeledEvent { id createdAt actor ${PERSON} label { name } } } }
  closedByPullRequestsReferences(first: 5) { nodes { state } }`;

export const OVERVIEW_QUERY = `query Overview($owner: String!, $name: String!) { repository(owner: $owner, name: $name) {
  nameWithOwner isArchived
  releases(first: 10, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { id name tagName url publishedAt isDraft author ${PERSON} } }
  starters: issues(first: 50, states: [OPEN], labels: ["good first issue", "good-first-issue", "help wanted", "help-wanted"], orderBy: { field: UPDATED_AT, direction: DESC }) { nodes { ${ISSUE} } }
} }`;
export const PULLS_QUERY = `query Pulls($owner: String!, $name: String!, $cursor: String) { repository(owner: $owner, name: $name) {
  pullRequests(first: 50, after: $cursor, orderBy: { field: UPDATED_AT, direction: DESC }) {
    pageInfo { hasNextPage endCursor }
    nodes { id number title url updatedAt mergedAt mergedBy ${PERSON} author ${PERSON} reviews(last: 20) { nodes { ${REVIEW} } } }
  }
} }`;
export const ISSUES_QUERY = `query Issues($owner: String!, $name: String!, $cursor: String, $since: DateTime!) { repository(owner: $owner, name: $name) {
  issues(first: 50, after: $cursor, filterBy: { since: $since }, orderBy: { field: UPDATED_AT, direction: DESC }) {
    pageInfo { hasNextPage endCursor } nodes { ${ISSUE} }
  }
} }`;
export const MINE_QUERY = `query Mine($q: String!) { search(query: $q, type: ISSUE, first: 20) { nodes {
  ... on Issue { title url comments(last: 20) { nodes { ${REMARK} } } }
  ... on PullRequest { title url comments(last: 20) { nodes { ${REMARK} } } reviews(last: 20) { nodes { ${REVIEW} } } }
} } }`;

/** Reads pages, newest first, until something is older than the floor or 3 pages are read. */
async function readPages<T extends { updatedAt: string }>(next: (cursor: string | null) => Promise<Page<T>>, floor: string): Promise<{ items: T[]; cut: boolean }> {
  const items: T[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { nodes, pageInfo } = await next(cursor);
    items.push(...nodes);
    const reachedFloor = nodes.length === 0 || nodes[nodes.length - 1].updatedAt < floor;
    if (!pageInfo.hasNextPage || reachedFloor) return { items, cut: false };
    cursor = pageInfo.endCursor;
  }
  return { items, cut: true };
}

/** People who merged in the last 90 days, with how often, and the project's own reviewers. */
function findMaintainers(pulls: Pull[], since: string): Map<string, number> {
  const found = new Map<string, number>();
  for (const p of pulls) {
    if (p.mergedAt && p.mergedAt >= since && p.mergedBy && !isBot(p.mergedBy)) found.set(p.mergedBy.login, (found.get(p.mergedBy.login) ?? 0) + 1);
  }
  for (const r of pulls.flatMap((p) => p.reviews.nodes)) {
    if (r.author && !isBot(r.author) && isTrusted(r.authorAssociation) && (r.createdAt ?? "") >= since && !found.has(r.author.login)) found.set(r.author.login, 0);
  }
  return found;
}

/** Replies by other people on your issues and pull requests, also on ones that were just closed. */
async function findReplies({ github }: Deps, repositoryId: number, fullName: string, username: string, since: string): Promise<Reply[]> {
  if (!/^[a-z\d-]+$/i.test(username)) return [];
  const { search } = await github.graphql<{ search: { nodes: Thread[] } }>(MINE_QUERY, { q: `repo:${fullName} author:${username} updated:>=${since.replace(/\.\d+Z$/, "Z")} sort:updated-desc` });
  return search.nodes.flatMap((thread) => [...thread.comments.nodes, ...(thread.reviews?.nodes ?? [])]
    .filter((r) => r.author && !isBot(r.author) && r.author.login.toLowerCase() !== username.toLowerCase() && r.createdAt && r.createdAt >= since)
    .map((r) => ({ repository_id: repositoryId, external_id: r.id, title: thread.title, url: r.url, actor: r.author!.login, occurred_at: r.createdAt! })));
}

/** Records what maintainers did since the last check. Returns a note when a project is too busy to read fully. */
export async function watchRepo(deps: Deps, repositoryId: number): Promise<string | void> {
  const { store, github, now } = deps;
  const repo = await store.repository(repositoryId);
  if (!repo) return;
  // Taken before reading, so nothing that happens meanwhile is missed next time.
  const checkedAt = now();
  const ago = (days: number) => new Date(checkedAt.getTime() - days * DAY).toISOString();
  const since = repo.last_checked_at ? new Date(repo.last_checked_at).toISOString() : ago(FIRST_LOOK_DAYS);
  const [owner, name] = repo.full_name.split("/");

  const { repository: overview } = await github.graphql<{ repository: Overview | null }>(OVERVIEW_QUERY, { owner, name });
  if (!overview) return store.updateRepository(repositoryId, { status: "unavailable" });

  const [pulls, issues, profile, known, knownIssues] = await Promise.all([
    readPages<Pull>(async (cursor) => (await github.graphql<{ repository: { pullRequests: Page<Pull> } }>(PULLS_QUERY, { owner, name, cursor })).repository.pullRequests,
      repo.last_checked_at ? since : ago(MAINTAINER_DAYS)),
    readPages<Issue>(async (cursor) => (await github.graphql<{ repository: { issues: Page<Issue> } }>(ISSUES_QUERY, { owner, name, cursor, since })).repository.issues, since),
    store.profile(),
    store.maintainers(repositoryId),
    store.knownIssueNumbers(repositoryId),
  ]);

  const found = findMaintainers(pulls.items, ago(MAINTAINER_DAYS));
  const maintainers = new Set([...known, ...found.keys()]);
  const events: ActivityEvent[] = [];
  const add = (kind: string, id: string, actor: Person, title: string, url: string, at: string | null) => {
    if (at && at >= since) events.push({ repository_id: repositoryId, external_id: `${kind}:${id}`, kind, actor: actor?.login ?? null, title, url, occurred_at: at });
  };
  const byMaintainer = (person: Person) => person !== null && maintainers.has(person.login);

  for (const p of pulls.items) {
    if (byMaintainer(p.mergedBy)) add("merged", p.id, p.mergedBy, p.title, p.url, p.mergedAt);
    for (const r of p.reviews.nodes) if (byMaintainer(r.author)) add("review", r.id, r.author, p.title, r.url, r.createdAt);
  }
  for (const i of issues.items) {
    for (const c of i.comments.nodes) if (byMaintainer(c.author)) add("issue_reply", c.id, c.author, i.title, c.url, c.createdAt);
    for (const l of i.timelineItems.nodes) {
      if (byMaintainer(l.actor) && isNewcomerLabel(l.label.name)) add("labelled", l.id, l.actor, `${l.label.name}: ${i.title}`, i.url, l.createdAt);
    }
  }
  // Only a project's own people can publish a release, often through a bot.
  for (const r of overview.releases.nodes) if (!r.isDraft) add("release", r.id, r.author, r.name || r.tagName, r.url, r.publishedAt);

  const alreadySaved = new Set(knownIssues);
  const rows = new Map<number, IssueRow>();
  for (const i of [...overview.starters.nodes, ...issues.items]) {
    const labels = (i.labels?.nodes ?? []).map((l) => l.name);
    const forNewcomers = labels.some(isNewcomerLabel);
    if (!forNewcomers && !alreadySaved.has(i.number)) continue;
    rows.set(i.number, {
      number: i.number, title: i.title, url: i.url, labels,
      open: i.state === "OPEN" && forNewcomers, // without its label it is no longer a suggestion
      assigned: i.assignees.totalCount > 0,
      has_open_pr: (i.closedByPullRequestsReferences?.nodes ?? []).some((p) => p.state === "OPEN"),
      updated_at: i.updatedAt,
    });
  }

  const replies = profile?.github_username ? await findReplies(deps, repositoryId, repo.full_name, profile.github_username, since) : [];

  await store.saveMaintainers(repositoryId, [...found].map(([login, merges]) => ({ login, merges })));
  await store.saveIssues(repositoryId, [...rows.values()]);
  await store.addEvents(events);
  await store.addReplies(replies);
  // Last, so that a failure above makes the next run look at the same period again.
  const newName = overview.nameWithOwner.toLowerCase();
  await store.updateRepository(repositoryId, {
    status: overview.isArchived ? "archived" : "ok",
    ...(newName === repo.full_name ? {} : { full_name: newName }),
    last_checked_at: checkedAt.toISOString(),
  });
  if (pulls.cut || issues.cut) return BUSY_NOTE;
}
