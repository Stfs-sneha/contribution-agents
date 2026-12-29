import { PostponeError, runQueue } from "./queue.ts";
import { dueJobs } from "./schedule.ts";
import type { Store } from "./store.ts";
import type { Handler, JobKind } from "./types.ts";

// Supabase's free plan stops a function after 150 seconds, so leave time for the last job.
const DEADLINE_MS = 100_000;
// It also stops a function after 2 seconds of computing, not counting waiting, so each run stays small.
const MAX_JOBS = 10;

const AGENT: Record<JobKind, string> = {
  sync_orgs: "scout", expand_org: "scout", score_repo: "scout",
  check_policy: "policy", watch_repo: "watcher", send_digest: "reporter",
};

/** One run: add whatever is due, then work through the queue. */
export async function runTick(store: Store, handlers: Record<JobKind, Handler>, now = new Date()): Promise<{ done: number; failed: number }> {
  const profile = await store.profile();
  if (!profile) return { done: 0, failed: 0 };
  await store.enqueue(dueJobs(now, profile.time_zone, await store.followedRepoIds()));

  // Recorded as soon as a job ends, so a run that is cut off still shows what it finished.
  const watched = Object.fromEntries(
    Object.entries(handlers).map(([kind, handler]) => [kind, async (job: Parameters<Handler>[0]) => {
      const agent = AGENT[kind as JobKind];
      let note: string | null;
      try {
        note = (await handler(job)) ?? null;
      } catch (cause) {
        if (!(cause instanceof PostponeError)) await store.recordRun(agent, false, `${kind}: ${cause instanceof Error ? cause.message : String(cause)}`.slice(0, 500));
        throw cause;
      }
      await store.recordRun(agent, true, note);
    }]),
  ) as Record<JobKind, Handler>;

  return runQueue(store, watched, { deadlineMs: DEADLINE_MS, maxJobs: MAX_JOBS, now: Date.now });
}
