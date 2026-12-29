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

test("the email's data comes from followed projects and unseen replies only", async () => {
  const before = await store.digestData(new Date(0));
  expect(before).toMatchObject({ repos: [], events: [], issues: [], replies: [{ repo: "org-a/repo", title: "t" }] });
  await db.from("repositories").update({ followed: true }).eq("full_name", "org-a/repo");
  await db.from("replies").update({ seen: true }).eq("external_id", "r1");
  await db.from("organizations").update({ match_score: 70 }).eq("slug", "org-a");
  const after = await store.digestData(new Date(0));
  expect(after.repos).toEqual([{ id: expect.any(Number), full_name: "org-a/repo", followed: true, status: "ok", health: 80, match: 70, label: "disclose" }]);
  expect(after.events).toEqual([expect.objectContaining({ repo: "org-a/repo", kind: "merged" })]);
  expect(after.issues).toHaveLength(1);
  expect(after.replies).toEqual([]);
  expect((await store.digestData(new Date(Date.now() + 60_000))).events).toEqual([]);
});

test("remembers which days were sent", async () => {
  expect(await store.digestSent("2027-01-05")).toBe(false);
  await store.saveDigest({ local_date: "2027-01-05", sent_at: "2027-01-05T03:00:00.000Z", used_ai: false });
  expect(await store.digestSent("2027-01-05")).toBe(true);
  expect((await store.lastDigestAt())!.toISOString()).toBe("2027-01-05T03:00:00.000Z");
});

test("issues, maintainers and replies are updated, not repeated", async () => {
  const id = (await db.from("repositories").select("id").single()).data!.id;
  const issue = { number: 1, title: "new title", url: "https://x.test", labels: ["help wanted"], open: false, assigned: true, has_open_pr: false, updated_at: new Date().toISOString() };
  await store.saveIssues(id, [issue]);
  expect((await db.from("issues").select("title, open")).data).toEqual([{ title: "new title", open: false }]);
  expect(await store.knownIssueNumbers(id)).toEqual([1]);
  await store.saveMaintainers(id, [{ login: "m", merges: 4 }, { login: "n", merges: 1 }]);
  expect((await store.maintainers(id)).sort()).toEqual(["m", "n"]);
  await store.saveMaintainers(id, [{ login: "n", merges: 0 }]); // a quiet day must not reset the order
  expect((await db.from("maintainers").select("merges").eq("login", "n").single()).data!.merges).toBe(1);
  await db.from("replies").update({ seen: true }).eq("external_id", "r1");
  await store.addReplies([{ repository_id: id, external_id: "r1", title: "t", url: "https://x.test", actor: "m", occurred_at: new Date().toISOString() }]);
  expect((await db.from("replies").select("seen")).data).toEqual([{ seen: true }]);
});

test("renaming to a name that is already listed keeps both", async () => {
  const id = (await db.from("repositories").select("id").single()).data!.id;
  await db.from("repositories").insert({ full_name: "x/taken", origin: "manual" });
  await store.updateRepository(id, { status: "archived", full_name: "x/taken" });
  expect((await db.from("repositories").select("full_name, status").eq("id", id).single()).data).toEqual({ full_name: "org-a/repo", status: "archived" });
  await store.updateRepository(id, { status: "ok", full_name: "x/free" });
  expect((await store.repository(id))!.full_name).toBe("x/free");
});

test("policy, events and AI cost are saved, and a correction survives", async () => {
  const id = (await store.followedRepoIds())[0] ?? (await db.from("repositories").select("id").single()).data!.id;
  await db.from("ai_policies").update({ override_label: "no_ai_content", override_url: "https://x.test" }).eq("repository_id", id);
  await store.savePolicy(id, { label: "allowed", quote: "q", source_url: "https://x.test", content_hash: "h2" });
  expect(await store.policy(id)).toEqual({ label: "allowed", quote: "q", source_url: "https://x.test", content_hash: "h2" });
  expect((await db.from("ai_policies").select("override_label").single()).data!.override_label).toBe("no_ai_content");
  expect(await store.policyLinks(id)).toEqual({ full_name: "org-a/repo", ai_policy_url: null, guidance_url: null });
  const event = { repository_id: id, external_id: "same", kind: "merged", actor: "m", title: "t", url: "https://x.test", occurred_at: new Date().toISOString() };
  await store.addEvents([event]);
  await store.addEvents([event]);
  expect((await db.from("activity_events").select("id").eq("external_id", "same")).data).toHaveLength(1);
  const usage = await store.recordAiUsage({ purpose: "policy", input_tokens: 9, output_tokens: 9, cost_usd: 4 });
  await store.correctAiUsage(usage, { purpose: "policy", input_tokens: 1, output_tokens: 1, cost_usd: 0.5 });
  expect(await store.aiSpentSince(new Date(Date.now() - 60_000))).toBeCloseTo(0.51);
  expect(await store.aiSpentSince(new Date(Date.now() + 60_000))).toBe(0);
});

test("finding a followed repository again keeps it followed", async () => {
  await db.from("repositories").insert({ full_name: "x/mine", origin: "manual", followed: true });
  const org = (await store.saveOrganizations([{
    slug: "org-b", name: "B", years: [2026], match_score: 50, tech_tags: [], topic_tags: [], source_url: null, guidance_url: null, ai_policy_url: null, ideas_url: null,
  }]))[0];
  const ids = await store.saveGsocRepositories(org.id, ["x/new", "x/mine"]);
  expect(await store.repository(ids[0])).toEqual({ id: ids[0], full_name: "x/new", last_checked_at: null });
  expect((await db.from("repositories").select("followed, organization_id").eq("id", ids[1]).single()).data).toEqual({ followed: true, organization_id: org.id });
  await store.saveHealth(ids[0], { score: 10, reasons: [] });
  await store.saveHealth(ids[0], { score: null, reasons: [] });
  expect((await db.from("health_scores").select("score").eq("repository_id", ids[0]).single()).data!.score).toBeNull();
});

test("the owner's own requests go before automatic work", async () => {
  await db.from("jobs").delete().gte("id", 0);
  await store.enqueue([{ kind: "score_repo", payload: {}, dedupeKey: "score_repo:1:week" }, { kind: "check_policy", payload: {}, dedupeKey: "request:check_policy:1" }]);
  expect((await store.claim())!.kind).toBe("check_policy");
});

test("a found 2027 ideas page survives the daily organization update", async () => {
  const row = { slug: "org-c", name: "C", years: [2026], match_score: 50, tech_tags: [], topic_tags: [], source_url: null, guidance_url: null, ai_policy_url: null, ideas_url: "https://x.test/2026" };
  const [{ id }] = await store.saveOrganizations([row]);
  await store.saveNextIdeas(id, "https://x.test/2027");
  await store.saveOrganizations([row]);
  expect(await store.organization(id)).toEqual({ id, source_url: null, ideas_url: "https://x.test/2026", years: [2026] });
  expect((await db.from("organizations").select("next_ideas_url").eq("id", id).single()).data!.next_ideas_url).toBe("https://x.test/2027");
});
