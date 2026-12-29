import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, test } from "vitest";
import { admin, anon, OWNER, resetAndSeed, signedIn, STRANGER, TABLES } from "./helpers";

let owner: SupabaseClient, stranger: SupabaseClient, repoId: number;
beforeAll(async () => {
  ({ repoId } = await resetAndSeed());
  [owner, stranger] = await Promise.all([signedIn(OWNER), signedIn(STRANGER)]);
});

describe("who can read", () => {
  test.each(TABLES)("%s is visible to the owner only", async (table) => {
    const [asOwner, asStranger, asAnon] = await Promise.all([owner, stranger, anon()].map((c) => c.from(table).select("*")));
    expect(asOwner.error).toBeNull();
    expect(asOwner.data!.length).toBeGreaterThan(0);
    expect(asStranger.data ?? []).toEqual([]);
    expect(asAnon.data ?? []).toEqual([]);
  });
});

describe("what the owner may change", () => {
  test("cannot rewrite the label that Policy found", async () => {
    const { error } = await owner.from("ai_policies").update({ label: "allowed" }).eq("repository_id", repoId);
    expect(error).not.toBeNull();
  });
  test("cannot change repository status or profile owner", async () => {
    expect((await owner.from("repositories").update({ status: "archived" }).eq("id", repoId)).error).not.toBeNull();
    expect((await owner.from("profile").update({ user_id: null }).eq("email", OWNER.email)).error).not.toBeNull();
  });
  test("a correction needs a secure link as evidence", async () => {
    const without = await owner.from("ai_policies").update({ override_label: "allowed" }).eq("repository_id", repoId);
    expect(without.error).not.toBeNull();
    const withLink = await owner.from("ai_policies")
      .update({ override_label: "no_ai_content", override_url: "https://example.test/rules" }).eq("repository_id", repoId).select();
    expect(withLink.error).toBeNull();
    expect(withLink.data).toHaveLength(1);
  });
  test("can follow, mark a reply seen, edit settings and add a repository", async () => {
    expect((await owner.from("repositories").update({ followed: true }).eq("id", repoId).select()).data).toHaveLength(1);
    expect((await owner.from("replies").update({ seen: true }).eq("external_id", "r1").select()).data).toHaveLength(1);
    expect((await owner.from("profile").update({ skills: ["go"] }).eq("email", OWNER.email).select()).data).toHaveLength(1);
    expect((await owner.from("repositories").insert({ full_name: "x/y", origin: "manual" })).error).toBeNull();
    expect((await owner.from("repositories").insert({ full_name: "x/z", origin: "gsoc" })).error).not.toBeNull();
  });
  test("a stranger's update changes nothing", async () => {
    await stranger.from("repositories").update({ followed: false }).eq("id", repoId);
    const { data } = await admin().from("repositories").select("followed").eq("id", repoId).single();
    expect(data!.followed).toBe(true);
  });
});

describe("changing skills", () => {
  test("asks Scout for new matches, but only when they really change", async () => {
    const db = admin();
    const waiting = async () => (await db.from("jobs").select("id").eq("kind", "sync_orgs").eq("state", "queued").neq("dedupe_key", "seed")).data!.length;
    await db.from("jobs").delete().gte("id", 0);
    await owner.from("profile").update({ skills: ["rust"] }).eq("email", OWNER.email);
    expect(await waiting()).toBe(1);
    await owner.from("profile").update({ skills: ["rust"], level: "advanced" }).eq("email", OWNER.email);
    await owner.from("profile").update({ skills: ["rust", "go"] }).eq("email", OWNER.email);
    expect(await waiting()).toBe(1); // one waiting request is enough
    await db.from("jobs").update({ state: "done" }).eq("kind", "sync_orgs");
    await owner.from("profile").update({ skills: ["c"] }).eq("email", OWNER.email);
    expect(await waiting()).toBe(1);
  });
});

describe("jobs", () => {
  test("the owner can request a check but not an email", async () => {
    expect((await owner.rpc("request_job", { kind: "check_policy", repository_id: repoId })).error).toBeNull();
    expect((await owner.rpc("request_job", { kind: "send_digest", repository_id: repoId })).error).not.toBeNull();
    expect((await stranger.rpc("request_job", { kind: "check_policy", repository_id: repoId })).error).not.toBeNull();
  });
  test("only the agents can claim jobs", async () => {
    expect((await owner.rpc("claim_job")).error).not.toBeNull();
    expect((await anon().rpc("claim_job")).error).not.toBeNull();
  });
  test("parallel claims never return the same job", async () => {
    const db = admin();
    await db.from("jobs").delete().gte("id", 0);
    await db.from("jobs").insert([1, 2, 3].map((n) => ({ kind: "watch_repo", dedupe_key: `p${n}` })));
    const claims = await Promise.all(Array.from({ length: 6 }, () => db.rpc("claim_job")));
    const ids = claims.flatMap((c) => (c.data as { id: number }[]).map((j) => j.id));
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
  });
  test("a job stuck after 3 attempts is failed, not repeated", async () => {
    const db = admin();
    await db.from("jobs").delete().gte("id", 0);
    await db.from("jobs").insert({ kind: "watch_repo", dedupe_key: "stuck", state: "running", attempts: 3, locked_until: "2020-01-01T00:00:00Z" });
    expect((await db.rpc("claim_job")).data).toEqual([]);
    expect((await db.from("jobs").select("state").eq("dedupe_key", "stuck").single()).data!.state).toBe("failed");
  });
});
