import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { DEADLINES } from "../../supabase/functions/_shared/deadlines.ts";
import { buildDigest, stoppedAgents, type Digest } from "../../supabase/functions/_shared/digest.ts";
import { gsocStatus } from "../../supabase/functions/_shared/gsoc.ts";
import type { HealthReason } from "../../supabase/functions/_shared/health.ts";
import { matchScore } from "../../supabase/functions/_shared/match.ts";
import { effectiveLabel, type PolicyLabel } from "../../supabase/functions/_shared/policy-rules.ts";
import { createStore } from "../../supabase/functions/_shared/store.ts";
import { checkAccess } from "./auth";
import { createServerSupabase } from "./supabase/server";

export type Profile = {
  email: string | null; github_username: string | null; skills: string[]; level: "beginner" | "intermediate" | "advanced"; time_zone: string; ai_budget_usd: number;
};

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`Could not load data: ${result.error.message}`);
  return result.data;
}

/** Checks access first: pages can start loading before the layout around them has decided. null for other accounts. */
export const getProfile = cache(async (): Promise<Profile | null> => {
  if (!(await checkAccess()).isOwner) return null;
  const db = await createServerSupabase();
  return check(await db.from("profile").select("email, github_username, skills, level, time_zone, ai_budget_usd").maybeSingle());
});

/** The owner's profile. Without skills there is nothing to show yet, so Settings comes first. null for other accounts. */
export async function profileWithSkills(): Promise<Profile | null> {
  const profile = await getProfile();
  if (profile?.skills.length === 0) redirect("/settings");
  return profile;
}

const WEEK_MS = 7 * 86_400_000;

export type Today = {
  digest: Omit<Digest, "replies">;
  replies: { id: number; title: string; url: string; actor: string; repo: string }[];
  stopped: string[];
  watchedAt: string | null;
  season: { at: string; passed: boolean; position: number }[];
  seasonNow: number;
};

export async function getToday(timeZone: string): Promise<Today> {
  const db = await createServerSupabase();
  const now = new Date();
  const [data, replies] = await Promise.all([
    createStore(db).digestData(new Date(now.getTime() - WEEK_MS)),
    db.from("replies").select("id, title, url, actor, repositories(full_name)").eq("seen", false).order("occurred_at", { ascending: false }).limit(20).then(check),
  ]);
  const start = Date.parse("2026-12-29T00:00:00Z");
  const end = Date.parse(DEADLINES[DEADLINES.length - 1].at);
  const position = (at: number) => Math.min(100, Math.max(0, (100 * (at - start)) / (end - start)));
  return {
    digest: buildDigest(data, now, timeZone),
    replies: replies!.map(({ repositories, ...r }) => ({ ...r, repo: (repositories as unknown as { full_name: string }).full_name })),
    stopped: stoppedAgents(data, now),
    watchedAt: data.runs.find((r) => r.agent === "watcher" && r.ok)?.finished_at ?? null,
    season: DEADLINES.map((d) => ({ at: d.at, passed: Date.parse(d.at) < now.getTime(), position: position(Date.parse(d.at)) })),
    seasonNow: position(now.getTime()),
  };
}

const PROJECT_FIELDS = "id, full_name, followed, status, languages, last_checked_at, organizations(name, years, match_score, ideas_url, next_ideas_url, guidance_url), health_scores(score, reasons, checked_at), ai_policies(label, quote, source_url, checked_at, override_label, override_url)";
type RawProject = {
  id: number; full_name: string; followed: boolean; status: "ok" | "unavailable" | "archived"; languages: string[]; last_checked_at: string | null;
  organizations: { name: string; years: number[]; match_score: number | null; ideas_url: string | null; next_ideas_url: string | null; guidance_url: string | null } | null;
  health_scores: { score: number | null; reasons: HealthReason[]; checked_at: string } | null;
  ai_policies: { label: PolicyLabel; quote: string | null; source_url: string | null; checked_at: string; override_label: PolicyLabel | null; override_url: string | null } | null;
};
/** label is the one to act on. null means not checked yet. */
export type Project = RawProject & { match: number; label: PolicyLabel | null; gsoc: ReturnType<typeof gsocStatus> };

const toProject = (raw: RawProject, skills: string[]): Project => ({
  ...raw,
  match: Math.max(raw.organizations?.match_score ?? 0, matchScore(skills, raw.languages)),
  label: raw.ai_policies ? effectiveLabel(raw.ai_policies) : null,
  gsoc: gsocStatus(raw.organizations ?? { years: [], next_ideas_url: null }),
});

export type Filters = { match: number; ai: PolicyLabel | ""; gsoc2027: boolean; followed: boolean };

export async function getProjects(skills: string[], filters: Filters): Promise<{ projects: Project[]; total: number; updatedAt: string | null }> {
  const db = await createServerSupabase();
  const [rows, run] = await Promise.all([
    db.from("repositories").select(PROJECT_FIELDS).limit(1000).then(check),
    db.from("agent_runs").select("finished_at").eq("agent", "scout").eq("ok", true).order("finished_at", { ascending: false }).limit(1).maybeSingle().then(check),
  ]);
  const all = (rows as unknown as RawProject[]).map((r) => toProject(r, skills));
  const projects = all
    .filter((p) => p.match >= filters.match && (!filters.ai || (p.label ?? "unclear") === filters.ai) && (!filters.gsoc2027 || p.gsoc.is2027) && (!filters.followed || p.followed))
    .sort((a, b) => Number(b.followed) - Number(a.followed) || b.match - a.match || (b.health_scores?.score ?? -1) - (a.health_scores?.score ?? -1) || a.full_name.localeCompare(b.full_name));
  return { projects, total: all.length, updatedAt: run?.finished_at ?? null };
}

export async function getProject(id: number, skills: string[]) {
  const db = await createServerSupabase();
  const raw = check(await db.from("repositories").select(PROJECT_FIELDS).eq("id", id).maybeSingle()) as unknown as RawProject | null;
  if (!raw) return null;
  const [maintainers, events, issues, checking] = await Promise.all([
    db.from("maintainers").select("login").eq("repository_id", id).order("merges", { ascending: false }).limit(12).then(check),
    db.from("activity_events").select("id, kind, actor, title, url, occurred_at").eq("repository_id", id).order("occurred_at", { ascending: false }).limit(20).then(check),
    db.from("issues").select("number, title, url, labels, updated_at").eq("repository_id", id).eq("open", true).eq("assigned", false).eq("has_open_pr", false).order("updated_at", { ascending: false }).limit(20).then(check),
    db.from("jobs").select("id").eq("kind", "check_policy").eq("payload->repositoryId", id).in("state", ["queued", "running"]).limit(1).then(check),
  ]);
  return { project: toProject(raw, skills), maintainers: maintainers!, events: events!, issues: issues!, checking: checking!.length > 0 };
}

export async function getMonthSpending(): Promise<number> {
  const now = new Date();
  return createStore(await createServerSupabase()).aiSpentSince(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
}
