import type { SupabaseClient } from "@supabase/supabase-js";
import type { GsocOrg } from "./gsoc.ts";
import type { Health } from "./health.ts";
import type { Job, NewJob, QueueStore } from "./types.ts";

export type Profile = {
  email: string | null;
  github_username: string | null;
  skills: string[];
  time_zone: string;
  ai_budget_usd: number;
};

export type Repository = { id: number; full_name: string };
export type RepositoryChange = { status: "ok" | "unavailable" | "archived"; languages?: string[]; last_checked_at: string };

/** Every database read and write the agents make. Uses the secret key, so it runs only on the server. */
export type Store = QueueStore & {
  enqueue(jobs: NewJob[]): Promise<void>;
  profile(): Promise<Profile | null>;
  followedRepoIds(): Promise<number[]>;
  recordRun(agent: string, ok: boolean, detail: string | null): Promise<void>;
  saveOrganizations(rows: (GsocOrg & { years: number[]; match_score: number })[]): Promise<{ id: number; slug: string }[]>;
  organization(id: number): Promise<{ id: number; source_url: string | null } | null>;
  /** Adds repositories without changing whether they are followed. Returns their ids in the same order. */
  saveGsocRepositories(organizationId: number, fullNames: string[]): Promise<number[]>;
  repository(id: number): Promise<Repository | null>;
  updateRepository(id: number, change: RepositoryChange): Promise<void>;
  saveHealth(repositoryId: number, health: Health): Promise<void>;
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
      return check(await db.from("organizations").select("id, source_url").eq("id", id).maybeSingle());
    },
    async saveGsocRepositories(organizationId, fullNames) {
      const rows = fullNames.map((full_name) => ({ full_name, organization_id: organizationId, origin: "gsoc" }));
      const saved = check(await db.from("repositories").upsert(rows, { onConflict: "full_name" }).select("id, full_name")) as Repository[];
      return fullNames.map((name) => saved.find((r) => r.full_name === name)!.id);
    },
    async repository(id) {
      return check(await db.from("repositories").select("id, full_name").eq("id", id).maybeSingle());
    },
    async updateRepository(id, change) {
      check(await db.from("repositories").update(change).eq("id", id));
    },
    async saveHealth(repository_id, health) {
      const row = { repository_id, score: health.score, reasons: health.reasons, checked_at: new Date().toISOString() };
      check(await db.from("health_scores").upsert(row, { onConflict: "repository_id" }));
    },
  };
}
