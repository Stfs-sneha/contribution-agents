import { expect, test, vi } from "vitest";
import { BudgetExceededError, type Ai } from "../../supabase/functions/_shared/ai";
import type { Deps } from "../../supabase/functions/_shared/deps";
import type { DigestData } from "../../supabase/functions/_shared/digest";
import type { SendEmail } from "../../supabase/functions/_shared/email";
import { sendDigest } from "../../supabase/functions/_shared/reporter";
import type { Store } from "../../supabase/functions/_shared/store";

const NOW = new Date("2027-01-05T03:00:00Z");
const busy: DigestData = {
  replies: [{ repo: "o/r", title: "My change", url: "https://github.com/x", actor: "ann", occurred_at: NOW.toISOString() }],
  issues: [], repos: [], events: [], jobs: [], runs: [{ agent: "scout", ok: true, detail: null, finished_at: NOW.toISOString() }],
};
function setup(options: { data?: DigestData; summarize?: Ai["summarizeDay"]; send?: SendEmail; email?: string | null } = {}) {
  const sent = new Map<string, unknown>();
  const send = vi.fn(options.send ?? (async () => {}));
  const summarizeDay = vi.fn(options.summarize ?? (async () => "Summary."));
  const store = {
    profile: async () => ({ email: options.email === undefined ? "me@example.test" : options.email, time_zone: "Asia/Kolkata" }),
    digestSent: async (date: string) => sent.has(date),
    lastDigestAt: async () => null,
    digestData: async () => options.data ?? busy,
    saveDigest: async (row: { local_date: string }) => void sent.set(row.local_date, row),
  } as unknown as Store;
  const run = () => sendDigest({ store, ai: { summarizeDay } as unknown as Ai, sendEmail: send, now: () => NOW } as unknown as Deps & { ai: Ai; sendEmail: SendEmail });
  return { run, send, summarizeDay, sent };
}

test("sends one email a day", async () => {
  const { run, send, sent } = setup();
  await run(); await run();
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0]).toMatchObject({ to: "me@example.test", idempotencyKey: "digest-2027-01-05", text: expect.stringContaining("Summary.") });
  expect(sent.get("2027-01-05")).toEqual({ local_date: "2027-01-05", sent_at: NOW.toISOString(), used_ai: true });
});
test.each([["an error", async () => { throw new Error("offline"); }], ["an unusable answer", async () => null]])("still sends after %s from the AI", async (_name, summarize) => {
  const { run, send, sent } = setup({ summarize });
  await run();
  expect(send).toHaveBeenCalledOnce();
  expect(sent.get("2027-01-05")).toMatchObject({ used_ai: false });
});
test("still sends over the AI limit, and says so", async () => {
  const { run, send } = setup({ summarize: async () => { throw new BudgetExceededError(); } });
  expect(await run()).toBe("AI limit reached");
  expect(send.mock.calls[0][0].text).toContain("AI limit");
});
test("does not pay for a summary of nothing", async () => {
  const { run, send, summarizeDay } = setup({ data: { ...busy, replies: [] } });
  await run();
  expect(summarizeDay).not.toHaveBeenCalled();
  expect(send.mock.calls[0][0].subject).toContain("Nothing new today");
});
test("a failed email is not marked as sent", async () => {
  const { run, sent } = setup({ send: async () => { throw new Error("Resend answered 500"); } });
  await expect(run()).rejects.toThrow("500");
  expect(sent.size).toBe(0);
});
test("without an address it explains what to do", async () => {
  const { run, send } = setup({ email: null });
  expect(await run()).toBe("Add your email address in Settings");
  expect(send).not.toHaveBeenCalled();
});
