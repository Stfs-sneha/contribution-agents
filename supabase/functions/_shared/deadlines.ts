import { localTime } from "./schedule.ts";

// From Google's GSoC 2027 timeline. Every deadline is at 18:00 UTC.
export const DEADLINES = [
  { name: "GSoC organizations are announced", at: "2027-02-18T18:00:00Z" },
  { name: "GSoC applications open", at: "2027-03-15T18:00:00Z" },
  { name: "GSoC applications close", at: "2027-03-30T18:00:00Z" },
  { name: "GSoC results are announced", at: "2027-04-29T18:00:00Z" },
];

export type Deadline = { name: string; at: string; daysLeft: number };

/** The next GSoC date, with the days left on a calendar in this time zone. */
export function nextDeadline(now: Date, timeZone: string): Deadline | null {
  const next = DEADLINES.find((d) => Date.parse(d.at) >= now.getTime());
  if (!next) return null;
  const day = (at: Date) => Date.parse(localTime(at, timeZone).date);
  return { ...next, daysLeft: Math.round((day(new Date(next.at)) - day(now)) / 86_400_000) };
}
