import { describe, expect, test } from "vitest";
import { PostponeError, runQueue } from "../../supabase/functions/_shared/queue";
import type { Handler, Job, JobKind, QueueStore } from "../../supabase/functions/_shared/types";

const NOW = Date.parse("2027-01-05T00:00:00Z");
const job = (id: number, attempts = 1): Job => ({ id, kind: "watch_repo", payload: {}, attempts });

function memoryStore(jobs: Job[]) {
  const log: unknown[][] = [];
  const store: QueueStore = {
    claim: async () => jobs.shift() ?? null,
    finish: async (id) => void log.push(["finish", id]),
    retry: async (id, at, error) => void log.push(["retry", id, (at.getTime() - NOW) / 60_000, error]),
    postpone: async (id, at) => void log.push(["postpone", id, at.toISOString()]),
    fail: async (id, error) => void log.push(["fail", id, error]),
  };
  return { store, log };
}
const handle = (h: Handler) => ({ watch_repo: h }) as unknown as Record<JobKind, Handler>;
const run = (store: QueueStore, h: Handler, now = () => NOW) => runQueue(store, handle(h), { deadlineMs: 100_000, now });
const boom: Handler = async () => { throw new Error("boom"); };

describe("runQueue", () => {
  test("retries after 5 minutes, then 30, then gives up", async () => {
    const { store, log } = memoryStore([job(1, 1), job(2, 2), job(3, 3)]);
    expect(await run(store, boom)).toEqual({ done: 0, failed: 3 });
    expect(log).toEqual([["retry", 1, 5, "boom"], ["retry", 2, 30, "boom"], ["fail", 3, "boom"]]);
  });
  test("one failure does not stop the next job", async () => {
    const { store, log } = memoryStore([job(1), job(2)]);
    expect(await run(store, async (j) => { if (j.id === 1) throw new Error("boom"); })).toEqual({ done: 1, failed: 1 });
    expect(log.at(-1)).toEqual(["finish", 2]);
  });
  test("a postponed job is not counted as a failure", async () => {
    const { store, log } = memoryStore([job(1, 3)]);
    const until = new Date("2027-01-05T01:00:00Z");
    expect(await run(store, async () => { throw new PostponeError(until); })).toEqual({ done: 0, failed: 0 });
    expect(log).toEqual([["postpone", 1, until.toISOString()]]);
  });
  test("starts no new job after the deadline", async () => {
    const { store, log } = memoryStore([job(1), job(2)]);
    let t = NOW;
    await run(store, async () => { t += 100_001; }, () => t);
    expect(log).toEqual([["finish", 1]]);
  });
  test("stops after the most jobs allowed for one run", async () => {
    const { store, log } = memoryStore([job(1), job(2), job(3)]);
    expect(await runQueue(store, handle(async () => {}), { deadlineMs: 100_000, maxJobs: 2, now: () => NOW })).toEqual({ done: 2, failed: 0 });
    expect(log).toHaveLength(2);
  });
  test("cuts long errors to 500 characters", async () => {
    const { store, log } = memoryStore([job(1)]);
    await run(store, async () => { throw new Error("x".repeat(900)); });
    expect(String(log[0][3])).toHaveLength(500);
  });
});
