export type JobKind = "sync_orgs" | "expand_org" | "score_repo" | "check_policy" | "watch_repo" | "send_digest";
export type Job = { id: number; kind: JobKind; payload: Record<string, unknown>; attempts: number };
export type NewJob = { kind: JobKind; payload: Record<string, unknown>; dedupeKey: string };
/** May return a short note for the run history, such as "AI limit reached". */
export type Handler = (job: Job) => Promise<string | void>;

export type QueueStore = {
  claim(): Promise<Job | null>;
  finish(id: number): Promise<void>;
  retry(id: number, runAfter: Date, error: string): Promise<void>;
  /** Tries again later without using up one of the job's attempts. */
  postpone(id: number, runAfter: Date): Promise<void>;
  fail(id: number, error: string): Promise<void>;
};
