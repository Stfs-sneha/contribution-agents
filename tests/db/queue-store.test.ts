import { beforeEach, expect, test } from "vitest";
import { createStore } from "../../supabase/functions/_shared/store";
import { runTick } from "../../supabase/functions/_shared/tick";
import type { Handler, JobKind } from "../../supabase/functions/_shared/types";
import { admin, resetAndSeed } from "./helpers";

const db = admin();
const store = createStore(db);
const allKinds = (h: Handler) =>
  Object.fromEntries(["sync_orgs", "expand_org", "score_repo", "check_policy", "watch_repo", "send_digest"].map((k) => [k, h])) as Record<JobKind, Handler>;
const row = async (key: string) => (await db.from("jobs").select("*").eq("dedupe_key", key).single()).data!;

beforeEach(async () => {
  await resetAndSeed();
  await db.from("jobs").delete().gte("id", 0);
});

test("adding the same job twice keeps one", async () => {
  const job = { kind: "watch_repo" as const, payload: { repositoryId: 1 }, dedupeKey: "k" };
  await store.enqueue([job]);
  await store.enqueue([job]);
  expect((await db.from("jobs").select("id")).data).toHaveLength(1);
});

test("postponing gives the attempt back, retrying does not", async () => {
  const later = new Date(Date.now() + 3_600_000);
  await store.enqueue([{ kind: "watch_repo", payload: {}, dedupeKey: "p" }]);
  await store.postpone((await store.claim())!.id, later);
  expect(await row("p")).toMatchObject({ state: "queued", attempts: 0, locked_until: null });
  expect(await store.claim()).toBeNull();
  await store.enqueue([{ kind: "watch_repo", payload: {}, dedupeKey: "r" }]);
  await store.retry((await store.claim())!.id, later, "boom");
  expect(await row("r")).toMatchObject({ state: "queued", attempts: 1, error: "boom" });
});

test("a tick adds today's work once, runs it and records the run", async () => {
  await db.from("repositories").update({ followed: true }).eq("full_name", "org-a/repo");
  const now = new Date("2027-01-05T03:00:00Z"); // 08:30 in India
  await db.from("agent_runs").delete().gte("id", 0);
  const seen: string[] = [];
  const handlers = allKinds(async (j) => { seen.push(j.kind); if (j.kind === "score_repo") throw new Error("boom"); });
  expect(await runTick(store, handlers, now)).toEqual({ done: 3, failed: 1 });
  expect(seen.sort()).toEqual(["score_repo", "send_digest", "sync_orgs", "watch_repo"]);
  expect((await runTick(store, handlers, now)).done).toBe(0);
  const runs = (await db.from("agent_runs").select("agent, ok, detail")).data!;
  expect(runs).toContainEqual({ agent: "scout", ok: false, detail: "score_repo: boom" });
  expect(runs).toContainEqual({ agent: "watcher", ok: true, detail: null });
});

test("finding a followed repository again keeps it followed", async () => {
  await db.from("repositories").insert({ full_name: "x/mine", origin: "manual", followed: true });
  const org = (await store.saveOrganizations([{
    slug: "org-b", name: "B", years: [2026], match_score: 50, tech_tags: [], topic_tags: [], source_url: null, guidance_url: null, ai_policy_url: null, ideas_url: null,
  }]))[0];
  const ids = await store.saveGsocRepositories(org.id, ["x/new", "x/mine"]);
  expect(await store.repository(ids[0])).toEqual({ id: ids[0], full_name: "x/new" });
  expect((await db.from("repositories").select("followed, organization_id").eq("id", ids[1]).single()).data).toEqual({ followed: true, organization_id: org.id });
  await store.saveHealth(ids[0], { score: 10, reasons: [] });
  await store.saveHealth(ids[0], { score: null, reasons: [] });
  expect((await db.from("health_scores").select("score").eq("repository_id", ids[0]).single()).data!.score).toBeNull();
});
