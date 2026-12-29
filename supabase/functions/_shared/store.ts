import type { SupabaseClient } from "@supabase/supabase-js";
import type { DigestData, EventRow, OpenIssue, ReplyRow, RunRow } from "./digest.ts";
import type { GsocOrg } from "./gsoc.ts";
import type { Health } from "./health.ts";
import { matchScore } from "./match.ts";
import { effectiveLabel, type PolicyLabel } from "./policy-rules.ts";
import type { Job, NewJob, QueueStore } from "./types.ts";

export type Profile = {
  email: string | null;
  github_username: string | null;
  skills: string[];
  time_zone: string;
  ai_budget_usd: number;
};

export type Repository = { id: number; full_name: string; last_checked_at: string | null };
export type RepositoryChange = { status: "ok" | "unavailable" | "archived"; languages?: string[]; full_name?: string; last_checked_at?: string };

export type SavedPolicy = { label: PolicyLabel; quote: string | null; source_url: string | null; content_hash: string | null };
export type ActivityEvent = {
  repository_id: number; external_id: string; kind: string; actor: string | null; title: string; url: string; occurred_at: string;
};
export type IssueRow = {
  number: number; title: string; url: string; labels: string[]; open: boolean; assigned: boolean; has_open_pr: boolean; updated_at: string;
};
export type Reply = { repository_id: number; external_id: string; title: string; url: string; actor: string; occurred_at: string };
export type AiUsage = { purpose: string; input_tokens: number; output_tokens: number; cost_usd: number };

/** Every database read and write the agents make. Uses the secret key, so it runs only on the server. */
export type Store = QueueStore & {
  enqueue(jobs: NewJob[]): Promise<void>;
  profile(): Promise<Profile | null>;
  followedRepoIds(): Promise<number[]>;
  recordRun(agent: string, ok: boolean, detail: string | null): Promise<void>;
  saveOrganizations(rows: (GsocOrg & { years: number[]; match_score: number })[]): Promise<{ id: number; slug: string }[]>;
  organization(id: number): Promise<{ id: number; source_url: string | null; ideas_url: string | null; years: number[] } | null>;
  saveNextIdeas(organizationId: number, url: string | null): Promise<void>;
  /** Adds repositories without changing whether they are followed. Returns their ids in the same order. */
  saveGsocRepositories(organizationId: number, fullNames: string[]): Promise<number[]>;
  repository(id: number): Promise<Repository | null>;
  updateRepository(id: number, change: RepositoryChange): Promise<void>;
  saveHealth(repositoryId: number, health: Health): Promise<void>;
  policyLinks(repositoryId: number): Promise<{ full_name: string; ai_policy_url: string | null; guidance_url: string | null } | null>;
  policy(repositoryId: number): Promise<SavedPolicy | null>;
  /** Saves what was found and the time. Never touches the owner's own correction. */
  savePolicy(repositoryId: number, policy: SavedPolicy): Promise<void>;
  /** Adds events that are not saved yet. */
  addEvents(events: ActivityEvent[]): Promise<void>;
  addReplies(replies: Reply[]): Promise<void>;
  maintainers(repositoryId: number): Promise<string[]>;
  saveMaintainers(repositoryId: number, rows: { login: string; merges: number }[]): Promise<void>;
  knownIssueNumbers(repositoryId: number): Promise<number[]>;
  saveIssues(repositoryId: number, issues: IssueRow[]): Promise<void>;
  digestSent(localDate: string): Promise<boolean>;
  lastDigestAt(): Promise<Date | null>;
  /** Everything for the email and the Today page. Events count from when they were found, so none is skipped. */
  digestData(since: Date): Promise<DigestData>;
  saveDigest(row: { local_date: string; sent_at: string; used_ai: boolean }): Promise<void>;
  aiSpentSince(from: Date): Promise<number>;
  /** Saves what a call may cost and returns its id, so that it can be corrected. */
  recordAiUsage(usage: AiUsage): Promise<number>;
  correctAiUsage(id: number, usage: AiUsage): Promise<void>;
};

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`Database: ${result.error.message}`);
  return result.data;
}

export function createStore(db: SupabaseClient): Store {
  const setJob = async (id: number, values: Record<string, unknown>) =>
    void check(await db.from("jobs").update({ locked_until: null, ...values }).eq("id", id));

  return {
    async claim() {
      const rows = check(await db.rpc("claim_job")) as Job[];
      return rows[0] ?? null;
    },
    finish: (id) => setJob(id, { state: "done", error: null }),
    retry: (id, runAfter, error) => setJob(id, { state: "queued", run_after: runAfter.toISOString(), error }),
    async postpone(id, runAfter) {
      const job = check(await db.from("jobs").select("attempts").eq("id", id).single()) as { attempts: number };
      await setJob(id, { state: "queued", run_after: runAfter.toISOString(), attempts: Math.max(0, job.attempts - 1) });
    },
    fail: (id, error) => setJob(id, { state: "failed", error }),
    async enqueue(jobs) {
      if (jobs.length === 0) return;
      const rows = jobs.map((j) => ({ kind: j.kind, payload: j.payload, dedupe_key: j.dedupeKey }));
      check(await db.from("jobs").upsert(rows, { onConflict: "dedupe_key", ignoreDuplicates: true }));
    },
    async profile() {
      return check(await db.from("profile").select("email, github_username, skills, time_zone, ai_budget_usd").maybeSingle()) as Profile | null;
    },
    async followedRepoIds() {
      const rows = check(await db.from("repositories").select("id").eq("followed", true).order("id")) as { id: number }[];
      return rows.map((r) => r.id);
    },
    async recordRun(agent, ok, detail) {
      check(await db.from("agent_runs").insert({ agent, ok, detail }));
    },
    async saveOrganizations(rows) {
      return check(await db.from("organizations").upsert(rows, { onConflict: "slug" }).select("id, slug")) as { id: number; slug: string }[];
    },
    async organization(id) {
      return check(await db.from("organizations").select("id, source_url, ideas_url, years").eq("id", id).maybeSingle());
    },
    async saveNextIdeas(id, next_ideas_url) {
      check(await db.from("organizations").update({ next_ideas_url }).eq("id", id));
    },
    async saveGsocRepositories(organizationId, fullNames) {
      const rows = fullNames.map((full_name) => ({ full_name, organization_id: organizationId, origin: "gsoc" }));
      const saved = check(await db.from("repositories").upsert(rows, { onConflict: "full_name" }).select("id, full_name")) as Pick<Repository, "id" | "full_name">[];
      return fullNames.map((name) => saved.find((r) => r.full_name === name)!.id);
    },
    async repository(id) {
      return check(await db.from("repositories").select("id, full_name, last_checked_at").eq("id", id).maybeSingle());
    },
    async updateRepository(id, change) {
      const { full_name, ...rest } = change;
      check(await db.from("repositories").update(rest).eq("id", id));
      if (!full_name) return;
      const { error } = await db.from("repositories").update({ full_name }).eq("id", id);
      // 23505: the new name is already listed as its own row. Keep both rather than lose history.
      if (error && error.code !== "23505") throw new Error(`Database: ${error.message}`);
    },
    async saveHealth(repository_id, health) {
      const row = { repository_id, score: health.score, reasons: health.reasons, checked_at: new Date().toISOString() };
      check(await db.from("health_scores").upsert(row, { onConflict: "repository_id" }));
    },
    async policyLinks(id) {
      const row = check(await db.from("repositories").select("full_name, organizations(ai_policy_url, guidance_url)").eq("id", id).maybeSingle());
      if (!row) return null;
      const org = row.organizations as unknown as { ai_policy_url: string | null; guidance_url: string | null } | null;
      return { full_name: row.full_name, ai_policy_url: org?.ai_policy_url ?? null, guidance_url: org?.guidance_url ?? null };
    },
    async policy(repositoryId) {
      return check(await db.from("ai_policies").select("label, quote, source_url, content_hash").eq("repository_id", repositoryId).maybeSingle()) as SavedPolicy | null;
    },
    async savePolicy(repository_id, policy) {
      check(await db.from("ai_policies").upsert({ repository_id, ...policy, checked_at: new Date().toISOString() }, { onConflict: "repository_id" }));
    },
    async addEvents(events) {
      if (events.length) check(await db.from("activity_events").upsert(events, { onConflict: "external_id", ignoreDuplicates: true }));
    },
    async addReplies(replies) {
      if (replies.length) check(await db.from("replies").upsert(replies, { onConflict: "external_id", ignoreDuplicates: true }));
    },
    async maintainers(repositoryId) {
      const rows = check(await db.from("maintainers").select("login").eq("repository_id", repositoryId)) as { login: string }[];
      return rows.map((r) => r.login);
    },
    async saveMaintainers(repository_id, rows) {
      // Later checks read only a short time, so their counts must not replace the first 90-day count.
      if (rows.length) check(await db.from("maintainers").upsert(rows.map((r) => ({ repository_id, ...r })), { onConflict: "repository_id,login", ignoreDuplicates: true }));
    },
    async knownIssueNumbers(repositoryId) {
      const rows = check(await db.from("issues").select("number").eq("repository_id", repositoryId)) as { number: number }[];
      return rows.map((r) => r.number);
    },
    async saveIssues(repository_id, issues) {
      if (issues.length) check(await db.from("issues").upsert(issues.map((i) => ({ repository_id, ...i })), { onConflict: "repository_id,number" }));
    },
    async digestSent(localDate) {
      return check(await db.from("digests").select("id").eq("local_date", localDate).maybeSingle()) !== null;
    },
    async lastDigestAt() {
      const row = check(await db.from("digests").select("sent_at").not("sent_at", "is", null).order("sent_at", { ascending: false }).limit(1).maybeSingle());
      return row ? new Date(row.sent_at) : null;
    },
    async digestData(since) {
      const from = since.toISOString();
      const recently = new Date(Date.now() - 3 * 86_400_000).toISOString();
      const [profile, repos, replies, events, issues, jobs, runs] = await Promise.all([
        db.from("profile").select("skills").maybeSingle().then(check),
        db.from("repositories").select("id, full_name, followed, status, languages, organizations(match_score), health_scores(score), ai_policies(label, override_label)").eq("followed", true).then(check),
        db.from("replies").select("title, url, actor, occurred_at, repositories(full_name)").eq("seen", false).order("occurred_at", { ascending: false }).limit(20).then(check),
        db.from("activity_events").select("kind, actor, title, url, occurred_at, repositories!inner(full_name, followed)").eq("repositories.followed", true).gt("created_at", from).order("occurred_at", { ascending: false }).limit(500).then(check),
        db.from("issues").select("repository_id, title, url, open, assigned, has_open_pr, updated_at, repositories!inner(followed)").eq("repositories.followed", true).eq("open", true).eq("assigned", false).eq("has_open_pr", false).order("updated_at", { ascending: false }).limit(500).then(check),
        db.from("jobs").select("kind").eq("state", "failed").gt("run_after", from).then(check),
        db.from("agent_runs").select("agent, ok, detail, finished_at").gt("finished_at", recently).order("finished_at", { ascending: false }).then(check),
      ]);
      type Related = { full_name: string };
      const named = <T extends { repositories: unknown }>({ repositories, ...row }: T) => ({ ...row, repo: (repositories as Related).full_name });
      return {
        repos: repos!.map((r) => {
          const org = r.organizations as unknown as { match_score: number | null } | null;
          const health = r.health_scores as unknown as { score: number | null } | null;
          const policy = r.ai_policies as unknown as { label: PolicyLabel; override_label: PolicyLabel | null } | null;
          return {
            id: r.id, full_name: r.full_name, followed: r.followed, status: r.status, health: health?.score ?? null,
            match: Math.max(org?.match_score ?? 0, matchScore(profile?.skills ?? [], r.languages)), label: policy ? effectiveLabel(policy) : null,
          };
        }),
        replies: replies!.map(named) as ReplyRow[],
        events: events!.map(named) as EventRow[],
        issues: issues as unknown as OpenIssue[],
        jobs: jobs as DigestData["jobs"],
        runs: runs as RunRow[],
      };
    },
    async saveDigest(row) {
      check(await db.from("digests").upsert(row, { onConflict: "local_date" }));
    },
    async aiSpentSince(from) {
      return Number(check(await db.rpc("ai_spent_since", { since: from.toISOString() })));
    },
    async recordAiUsage(usage) {
      return (check(await db.from("ai_usage").insert(usage).select("id").single()) as { id: number }).id;
    },
    async correctAiUsage(id, usage) {
      check(await db.from("ai_usage").update(usage).eq("id", id));
    },
  };
}
