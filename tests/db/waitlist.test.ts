import { beforeAll, beforeEach, expect, test } from "vitest";
import { WAITLIST_SKILLS } from "../../src/app/welcome/skills";
import { admin, anon, OWNER, resetAndSeed, signedIn, STRANGER } from "./helpers";

const db = admin();
const join = (email: string, skill = "Rust") => anon().rpc("join_waitlist", { email, skill });
const rows = async () => (await db.from("waitlist").select("email, skill").order("id")).data!;

beforeAll(async () => { await resetAndSeed(); });
beforeEach(async () => { expect((await db.from("waitlist").delete().gte("id", 0)).error).toBeNull(); });

test("a visitor can join with every skill in the form", async () => {
  for (const [i, skill] of WAITLIST_SKILLS.entries()) expect((await join(`v${i}@example.test`, skill)).error).toBeNull();
  expect((await rows()).map((r) => r.skill)).toEqual([...WAITLIST_SKILLS]);
});

test("joining twice keeps the first entry and gives the same answer", async () => {
  const first = await join("Ada@Example.test");
  const second = await join(" ada@example.test ", "Python");
  expect(second.error).toBeNull();
  expect(second.data).toEqual(first.data);
  expect(await rows()).toEqual([{ email: "ada@example.test", skill: "Rust" }]);
});

test("wrong values are refused", async () => {
  for (const email of ["", "ada", "ada@example", "a b@example.test", `${"a".repeat(250)}@example.test`]) expect((await join(email)).error).not.toBeNull();
  expect((await join("ada@example.test", "<b>COBOL</b>")).error).not.toBeNull();
  expect(await rows()).toEqual([]);
});

test("nobody can read, change or skip the form with a public key", async () => {
  await join("ada@example.test");
  for (const client of [anon(), await signedIn(STRANGER), await signedIn(OWNER)]) {
    expect((await client.from("waitlist").select("*")).data ?? []).toEqual([]);
    expect((await client.from("waitlist").insert({ email: "x@example.test", skill: "Rust" })).error).not.toBeNull();
    expect((await client.from("waitlist").delete().gte("id", 0)).error).not.toBeNull();
  }
  expect(await rows()).toHaveLength(1);
});

test("a flood is stopped at 300 new entries an hour", async () => {
  const entry = (n: number, created_at: string) => ({ email: `f${n}@example.test`, skill: "Rust", created_at });
  const now = new Date().toISOString();
  await db.from("waitlist").insert(Array.from({ length: 299 }, (_, n) => entry(n, now)));
  await db.from("waitlist").insert(entry(999, "2026-01-01T00:00:00Z")); // older entries do not count
  expect((await join("last@example.test")).error).toBeNull();
  expect((await join("late@example.test")).error?.message).toBe("waitlist_busy");
});
