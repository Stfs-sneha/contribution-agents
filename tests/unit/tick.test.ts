import { expect, test } from "vitest";
import type { Store } from "../../supabase/functions/_shared/store";
import { runTick } from "../../supabase/functions/_shared/tick";
import type { Handler, Job, JobKind } from "../../supabase/functions/_shared/types";

test("a run does at most 10 jobs and records each one as soon as it ends", async () => {
  const runs: [string, boolean, string | null][] = [];
  const recordedBefore: number[] = [];
  let id = 0;
  const store = {
    profile: async () => ({ time_zone: "Asia/Kolkata" }), followedRepoIds: async () => [], enqueue: async () => {}, finish: async () => {}, retry: async () => {},
    claim: async (): Promise<Job | null> => (id < 30 ? { id: ++id, kind: "score_repo", payload: {}, attempts: 1 } : null),
    recordRun: async (...run: [string, boolean, string | null]) => void runs.push(run),
  } as unknown as Store;
  const score_repo: Handler = async (job) => { recordedBefore.push(runs.length); if (job.id === 2) throw new Error("boom"); };
  expect(await runTick(store, { score_repo } as unknown as Record<JobKind, Handler>)).toEqual({ done: 9, failed: 1 });
  expect(recordedBefore).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(runs.slice(0, 2)).toEqual([["scout", true, null], ["scout", false, "score_repo: boom"]]);
});
