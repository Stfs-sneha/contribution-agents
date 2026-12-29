import { afterAll, beforeAll, expect, test } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, anon, OWNER, resetAndSeed, signedIn } from "./helpers";

let owner: SupabaseClient;
beforeAll(async () => { await resetAndSeed(); owner = await signedIn(OWNER); });
afterAll(async () => { await owner.auth.signOut(); });

test("without the two Vault entries the schedule does nothing", async () => {
  expect(await admin().rpc("start_tick")).toMatchObject({ data: null, error: null });
});
test("nobody can start the agents from the website", async () => {
  for (const db of [owner, anon()]) expect((await db.rpc("start_tick")).error?.code).toBe("42501");
});
