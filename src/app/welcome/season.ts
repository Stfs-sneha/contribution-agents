/** The 183 blocks are also the 183 days that end on results day. Dates match supabase/functions/_shared/deadlines.ts. */
export const DAYS = 183;
const DAY = 86_400_000;
const FIRST = Date.UTC(2026, 9, 29);

export const dayIndex = (date: Date): number => Math.floor((date.getTime() - FIRST) / DAY);

const at = (iso: string) => dayIndex(new Date(iso));
export const SEASON = [
  { from: at("2027-02-18"), to: at("2027-02-18"), dates: "18 February", name: "Organizations are announced" },
  { from: at("2027-03-15"), to: at("2027-03-30"), dates: "15 to 30 March", name: "Applications are open" },
  { from: at("2027-04-29"), to: at("2027-04-29"), dates: "29 April", name: "Results come out" },
];

const format = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
export const dayText = (index: number): string => format.format(new Date(FIRST + index * DAY));
