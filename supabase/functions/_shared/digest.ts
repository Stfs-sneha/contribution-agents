import { nextDeadline, type Deadline } from "./deadlines.ts";
import type { PolicyLabel } from "./policy-rules.ts";
import { localTime } from "./schedule.ts";
import type { JobKind } from "./types.ts";
import { importance } from "./watcher.ts";

export type ReplyRow = { repo: string; title: string; url: string; actor: string; occurred_at: string };
export type EventRow = { repo: string; kind: string; actor: string | null; title: string; url: string; occurred_at: string };
export type OpenIssue = {
  repository_id: number; title: string; url: string; open: boolean; assigned: boolean; has_open_pr: boolean; updated_at: string;
};
/** label is the one to act on. null means the AI rules were not checked yet. */
export type RepoRow = { id: number; full_name: string; followed: boolean; status: string; health: number | null; match: number; label: PolicyLabel | null };
export type RunRow = { agent: string; ok: boolean; detail: string | null; finished_at: string };
export type DigestData = { replies: ReplyRow[]; issues: OpenIssue[]; repos: RepoRow[]; events: EventRow[]; jobs: { kind: JobKind }[]; runs: RunRow[] };

export type SuggestedIssue = { title: string; url: string; repo: string; health: number | null; label: PolicyLabel | null };
export type Digest = { localDate: string; replies: ReplyRow[]; issues: SuggestedIssue[]; updates: EventRow[]; deadline: Deadline | null; problems: string[] };

const MAX_ISSUES = 3;
const MAX_UPDATES = 5;
const UNKNOWN_HEALTH = 40;
const STALE_HOURS = 26;
export const AI_LIMIT_PROBLEM = "The monthly AI limit was reached, so some AI rules or summaries are missing";

const JOB_TEXT: Record<JobKind, string> = {
  sync_orgs: "Updating the GSoC list", expand_org: "Finding repositories", score_repo: "Scoring projects",
  check_policy: "Checking AI rules", watch_repo: "Watching projects", send_digest: "Sending the email",
};

export function rankIssue(i: { health: number | null; match: number; ageDays: number }): number {
  return 0.5 * (i.health ?? UNKNOWN_HEALTH) + 0.4 * i.match + 0.1 * Math.max(0, 100 - i.ageDays);
}

const isRecent = (r: RunRow, now: Date) => now.getTime() - Date.parse(r.finished_at) <= STALE_HOURS * 3_600_000;

/** Agents that should have finished a run by now but have not. */
export function stoppedAgents({ repos, runs }: Pick<DigestData, "repos" | "runs">, now: Date): string[] {
  // Scout always has daily work. The others only once there is something for them to do.
  const expected = [
    { agent: "scout", name: "Scout", needed: true },
    { agent: "watcher", name: "Watcher", needed: repos.some((r) => r.followed) },
    { agent: "reporter", name: "Reporter", needed: runs.some((r) => r.agent === "reporter") },
  ];
  return expected.filter(({ agent, needed }) => needed && !runs.some((r) => r.agent === agent && r.ok && isRecent(r, now))).map((e) => e.name);
}

function findProblems(data: DigestData, now: Date): string[] {
  const { jobs, repos, runs } = data;
  const problems = stoppedAgents(data, now).map((name) => `${name} has not finished a run in ${STALE_HOURS} hours`);
  const failed = new Map<JobKind, number>();
  for (const { kind } of jobs) failed.set(kind, (failed.get(kind) ?? 0) + 1);
  for (const [kind, count] of failed) problems.push(`${JOB_TEXT[kind]} failed ${count === 1 ? "once" : `${count} times`}`);
  for (const r of repos) if (r.followed && r.status === "unavailable") problems.push(`${r.full_name} is no longer available on GitHub`);
  if (runs.some((r) => isRecent(r, now) && r.detail === "AI limit reached")) problems.push(AI_LIMIT_PROBLEM);
  return problems;
}

/** Picks what matters today. Used by both the email and the Today page. */
export function buildDigest(data: DigestData, now: Date, timeZone: string): Digest {
  const repos = new Map(data.repos.filter((r) => r.followed && r.status === "ok").map((r) => [r.id, r]));
  const issues = data.issues
    .filter((i) => i.open && !i.assigned && !i.has_open_pr)
    .flatMap((issue) => {
      const repo = repos.get(issue.repository_id);
      return repo ? [{ issue, repo, rank: rankIssue({ health: repo.health, match: repo.match, ageDays: (now.getTime() - Date.parse(issue.updated_at)) / 86_400_000 }) }] : [];
    })
    .sort((a, b) => b.rank - a.rank)
    .slice(0, MAX_ISSUES)
    .map(({ issue, repo }) => ({ title: issue.title, url: issue.url, repo: repo.full_name, health: repo.health, label: repo.label }));
  const updates = [...data.events]
    .sort((a, b) => importance(b.kind) - importance(a.kind) || Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
    .slice(0, MAX_UPDATES);
  return { localDate: localTime(now, timeZone).date, replies: data.replies, issues, updates, deadline: nextDeadline(now, timeZone), problems: findProblems(data, now) };
}
