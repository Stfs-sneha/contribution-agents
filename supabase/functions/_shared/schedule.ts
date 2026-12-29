import type { JobKind, NewJob } from "./types.ts";

const WORK_HOUR = 5;
const EMAIL_HOUR = 8;

export type LocalTime = { date: string; hour: number; weekday: string };

/** The date (YYYY-MM-DD), hour and weekday that a clock in this time zone shows. */
export function localTime(now: Date, timeZone: string): LocalTime {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
    }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), weekday: parts.weekday };
}

/**
 * Everything due so far today. The same job always gets the same key,
 * so asking every few minutes adds it only once, and a late start still catches up.
 */
export function dueJobs(now: Date, timeZone: string, followedRepoIds: number[]): NewJob[] {
  const { date, hour, weekday } = localTime(now, timeZone);
  if (hour < WORK_HOUR) return [];
  const forEachRepo = (kind: JobKind): NewJob[] =>
    followedRepoIds.map((repositoryId) => ({ kind, payload: { repositoryId }, dedupeKey: `${kind}:${repositoryId}:${date}` }));
  return [
    { kind: "sync_orgs", payload: {}, dedupeKey: `sync_orgs:${date}` },
    ...forEachRepo("watch_repo"),
    ...forEachRepo("score_repo"),
    ...(weekday === "Mon" ? forEachRepo("check_policy") : []),
    ...(hour >= EMAIL_HOUR ? [{ kind: "send_digest" as const, payload: { date }, dedupeKey: `send_digest:${date}` }] : []),
  ];
}
