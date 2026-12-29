import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

type LocalEnv = { url: string; publishable: string; secret: string };
let cached: LocalEnv | undefined;

const CACHE = ".env.test.local.json"; // ignored by git; holds only this computer's throwaway test keys
const isLocal = (url: string) => /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url);

/**
 * Local Supabase address and keys. Refuses anything that is not on this computer.
 * `supabase status` takes about 10 seconds, so its answer is kept in a file.
 * After recreating the local database with new keys, delete that file.
 */
export function localEnv(): LocalEnv {
  if (cached) return cached;
  let env: LocalEnv;
  if (existsSync(CACHE)) {
    env = JSON.parse(readFileSync(CACHE, "utf8"));
  } else {
    const raw = execSync("npx supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString();
    const s = JSON.parse(raw.slice(raw.indexOf("{")));
    env = { url: s.API_URL, publishable: s.PUBLISHABLE_KEY, secret: s.SECRET_KEY };
  }
  if (!isLocal(env.url)) throw new Error("Database tests only run on local Supabase");
  if (!existsSync(CACHE)) writeFileSync(CACHE, JSON.stringify(env));
  return (cached = env);
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };
export const OWNER = { email: "owner@example.test", password: "local-owner-password" };
export const STRANGER = { email: "stranger@example.test", password: "local-stranger-password" };

export const admin = (): SupabaseClient => createClient(localEnv().url, localEnv().secret, options);
export const anon = (): SupabaseClient => createClient(localEnv().url, localEnv().publishable, options);

export async function signedIn(user: { email: string; password: string }): Promise<SupabaseClient> {
  const client = anon();
  const { error } = await client.auth.signInWithPassword(user);
  if (error) throw error;
  return client;
}

async function ensureUser(user: { email: string; password: string }): Promise<string> {
  const db = admin();
  const created = await db.auth.admin.createUser({ ...user, email_confirm: true });
  if (created.data.user) return created.data.user.id;
  const { data, error } = await db.auth.admin.listUsers();
  if (error) throw error;
  const found = data.users.find((u) => u.email === user.email);
  if (!found) throw created.error;
  return found.id;
}

export const TABLES = [
  "profile", "organizations", "repositories", "health_scores", "ai_policies", "maintainers", "activity_events",
  "issues", "replies", "jobs", "agent_runs", "ai_usage", "digests",
] as const;

let users: Promise<[string, string]> | undefined;

/** Empties the local tables and adds one row to each. Requests that do not depend on each other go out together. */
export async function resetAndSeed(): Promise<{ repoId: number }> {
  const db = admin();
  const ok = <T extends { error: unknown }>(r: T): T => { if (r.error) throw r.error; return r; };
  const add = async (table: string, row: object) => void ok(await db.from(table).insert(row));
  // Deleting a repository also deletes its scores, policy, maintainers, events, issues and replies.
  const roots = ["profile", "repositories", "organizations", "jobs", "agent_runs", "ai_usage", "digests"];
  await Promise.all(roots.map(async (table) => ok(await db.from(table).delete().gte("id", 0))));
  users ??= Promise.all([ensureUser(OWNER), ensureUser(STRANGER)]);
  const [ownerId] = await users;
  const now = new Date().toISOString();
  const url = "https://example.test";
  const [org] = await Promise.all([
    db.from("organizations").insert({ slug: "org-a", name: "Org A", years: [2026] }).select("id").single().then(ok),
    add("profile", { user_id: ownerId, email: OWNER.email, skills: ["python"] }),
    add("jobs", { kind: "sync_orgs", dedupe_key: "seed" }),
    add("agent_runs", { agent: "scout", ok: true, finished_at: now }),
    add("ai_usage", { purpose: "policy", input_tokens: 1, output_tokens: 1, cost_usd: 0.01 }),
    add("digests", { local_date: "2027-01-01", sent_at: now, used_ai: false }),
  ]);
  const repo = ok(await db.from("repositories").insert({ full_name: "org-a/repo", organization_id: org.data!.id, origin: "gsoc" }).select("id").single());
  const repository_id = repo.data!.id as number;
  await Promise.all([
    add("health_scores", { repository_id, score: 80, reasons: [], checked_at: now }),
    add("ai_policies", { repository_id, label: "disclose", quote: "q", source_url: url, content_hash: "h", checked_at: now }),
    add("maintainers", { repository_id, login: "m", merges: 1 }),
    add("activity_events", { repository_id, external_id: "e1", kind: "merged", actor: "m", title: "t", url, occurred_at: now }),
    add("issues", { repository_id, number: 1, title: "t", url, updated_at: now }),
    add("replies", { repository_id, external_id: "r1", title: "t", url, actor: "m", occurred_at: now }),
  ]);
  return { repoId: repository_id };
}
