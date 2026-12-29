import { PostponeError, runQueue } from "./queue.ts";
import { dueJobs } from "./schedule.ts";
import type { Store } from "./store.ts";
import type { Handler, JobKind } from "./types.ts";

// Supabase's free plan stops a function after 150 seconds, so leave time for the last job.
const DEADLINE_MS = 100_000;

const AGENT: Record<JobKind, string> = {
  sync_orgs: "scout", expand_org: "scout", score_repo: "scout",
  check_policy: "policy", watch_repo: "watcher", send_digest: "reporter",
};

/** One run: add whatever is due, then work through the queue. */
export async function runTick(store: Store, handlers: Record<JobKind, Handler>, now = new Date()): Promise<{ done: number; failed: number }> {
  const profile = await store.profile();
  if (!profile) return { done: 0, failed: 0 };
  await store.enqueue(dueJobs(now, profile.time_zone, await store.followedRepoIds()));

  // Remember the first problem of each agent, so the dashboard can show it.
  const outcome = new Map<string, string | null>();
  const watched = Object.fromEntries(
    Object.entries(handlers).map(([kind, handler]) => [kind, async (job: Parameters<Handler>[0]) => {
      const agent = AGENT[kind as JobKind];
      try {
        await handler(job);
        if (!outcome.has(agent)) outcome.set(agent, null);
      } catch (cause) {
        if (!(cause instanceof PostponeError) && !outcome.get(agent)) {
          outcome.set(agent, `${kind}: ${cause instanceof Error ? cause.message : String(cause)}`.slice(0, 500));
        }
        throw cause;
      }
    }]),
  ) as Record<JobKind, Handler>;

  const result = await runQueue(store, watched, { deadlineMs: DEADLINE_MS, now: Date.now });
  for (const [agent, detail] of outcome) await store.recordRun(agent, detail === null, detail);
  return result;
}
