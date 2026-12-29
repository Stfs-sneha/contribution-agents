import type { Handler, JobKind, QueueStore } from "./types.ts";

const RETRY_MINUTES = [5, 30];
const MAX_ERROR_LENGTH = 500;

/** Thrown when a job should wait, for example for GitHub's rate limit. It is not a failure. */
export class PostponeError extends Error {
  readonly until: Date;
  constructor(until: Date) {
    super(`Postponed until ${until.toISOString()}`);
    this.until = until;
  }
}

/** Works through waiting jobs one by one, starting none after the deadline or the most jobs allowed. */
export async function runQueue(
  store: QueueStore,
  handlers: Record<JobKind, Handler>,
  opts: { deadlineMs: number; maxJobs?: number; now: () => number },
): Promise<{ done: number; failed: number }> {
  const stopAt = opts.now() + opts.deadlineMs;
  let done = 0;
  let failed = 0;
  for (let started = 0; opts.now() < stopAt && started < (opts.maxJobs ?? Infinity); started++) {
    const job = await store.claim();
    if (!job) break;
    try {
      await handlers[job.kind](job);
    } catch (cause) {
      if (cause instanceof PostponeError) {
        await store.postpone(job.id, cause.until);
        continue;
      }
      failed++;
      const message = (cause instanceof Error ? cause.message : String(cause)).slice(0, MAX_ERROR_LENGTH);
      const wait = RETRY_MINUTES[job.attempts - 1];
      if (wait === undefined) await store.fail(job.id, message);
      else await store.retry(job.id, new Date(opts.now() + wait * 60_000), message);
      continue;
    }
    await store.finish(job.id);
    done++;
  }
  return { done, failed };
}
