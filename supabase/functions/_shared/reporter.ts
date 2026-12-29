import { BudgetExceededError, type Ai } from "./ai.ts";
import type { Deps } from "./deps.ts";
import { AI_LIMIT_PROBLEM, buildDigest, type Digest } from "./digest.ts";
import { KIND_TEXT, renderEmail, type SendEmail } from "./email.ts";
import { localTime } from "./schedule.ts";

const FIRST_LOOK_MS = 86_400_000;

function factsOf(d: Digest): string[] {
  return [
    ...d.replies.map((r) => `${r.actor} replied to your "${r.title}" in ${r.repo}`),
    ...d.updates.map((u) => `${KIND_TEXT[u.kind] ?? u.kind} in ${u.repo}: ${u.title}`),
  ];
}

/** Sends today's email once. Problems with the AI never stop it. */
export async function sendDigest({ store, ai, sendEmail, now }: Deps & { ai: Ai; sendEmail: SendEmail }): Promise<string | void> {
  const profile = await store.profile();
  if (!profile?.email) return "Add your email address in Settings";
  const time = now();
  const localDate = localTime(time, profile.time_zone).date;
  if (await store.digestSent(localDate)) return;

  const since = (await store.lastDigestAt()) ?? new Date(time.getTime() - FIRST_LOOK_MS);
  const digest = buildDigest(await store.digestData(since), time, profile.time_zone);

  let summary: string | null = null;
  let note: string | undefined;
  const facts = factsOf(digest);
  if (facts.length) {
    try {
      summary = await ai.summarizeDay(facts);
    } catch (cause) {
      if (cause instanceof BudgetExceededError) {
        note = cause.message;
        if (!digest.problems.includes(AI_LIMIT_PROBLEM)) digest.problems.push(AI_LIMIT_PROBLEM);
      }
    }
  }

  await sendEmail({ to: profile.email, ...renderEmail(digest, summary), idempotencyKey: `digest-${localDate}` });
  await store.saveDigest({ local_date: localDate, sent_at: time.toISOString(), used_ai: summary !== null });
  return note;
}
