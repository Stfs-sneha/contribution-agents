import { expect, test, vi } from "vitest";
import type { Digest } from "../../supabase/functions/_shared/digest";
import { createSendEmail, renderEmail } from "../../supabase/functions/_shared/email";

const empty: Digest = { localDate: "2027-01-05", replies: [], issues: [], updates: [], deadline: null, problems: [] };
const full: Digest = {
  localDate: "2027-01-05",
  replies: [{ repo: "o/r", title: "My <script>alert(1)</script> change", url: "https://github.com/o/r/pull/1", actor: "ann", occurred_at: "" }],
  issues: [{ title: "Fix\ndates", url: "https://github.com/o/r/issues/2", repo: "o/r", health: 82, label: "unclear" }, { title: "Odd", url: "javascript:alert(1)", repo: "o/r", health: null, label: null }],
  updates: [{ repo: "o/r", kind: "release", actor: "ann", title: "v2 \"beta\"", url: "https://github.com/o/r/releases/v2", occurred_at: "" }],
  deadline: { name: "GSoC applications open", at: "2027-03-15T18:00:00Z", daysLeft: 69 },
  problems: ["Scout has not finished a run in 26 hours"],
};

test("escapes everything that came from GitHub or the AI", () => {
  const { html } = renderEmail(full, "Busy <b>day</b>");
  expect(html).not.toMatch(/<script|<b>day/);
  expect(html).toContain("&lt;script&gt;");
  expect(html).toContain("v2 &quot;beta&quot;");
});
test("links only secure addresses", () => {
  const { html, text } = renderEmail(full, null);
  expect(html.match(/href="[^"]+"/g)).toEqual(['href="https://github.com/o/r/pull/1"', 'href="https://github.com/o/r/issues/2"', 'href="https://github.com/o/r/releases/v2"']);
  expect(html + text).not.toContain("javascript:");
});
test("both versions carry the same facts", () => {
  const { html, text, subject } = renderEmail(full, "Quiet day.");
  for (const fact of ["Quiet day.", "Fix dates", "Health 82", "Health not known", "Unclear: treat as no AI content", "AI rules: Not checked", "GSoC applications open in 69 days", "Scout has not finished a run in 26 hours"]) {
    expect(html).toContain(fact);
    expect(text).toContain(fact);
  }
  expect(subject).toBe("1 reply waiting, 2 issues for you (Jan 5)");
});
test("an empty day says so", () => {
  const { subject, html, text } = renderEmail(empty, null);
  expect(subject).toBe("Nothing new today (Jan 5)");
  expect(html).toContain("Nothing new today");
  expect(text).toContain("Nothing new today");
});

const message = { to: "me@example.test", subject: "s", html: "h", text: "t", idempotencyKey: "digest-2027-01-05" };
test("sends once per day even if the request is repeated", async () => {
  const fetchFn = vi.fn(async (url: string, init: RequestInit) => { void url; void init; return new Response("{}"); });
  await createSendEmail({ apiKey: "key", fetchFn: fetchFn as unknown as typeof fetch })(message);
  const [url, init] = fetchFn.mock.calls[0];
  expect(url).toBe("https://api.resend.com/emails");
  expect(init.headers).toMatchObject({ "idempotency-key": "digest-2027-01-05" });
  expect(JSON.parse(String(init.body))).toEqual({ from: "Contribution Agents <onboarding@resend.dev>", to: ["me@example.test"], subject: "s", html: "h", text: "t" });
});
test("a refused email is an error without private details", async () => {
  const send = createSendEmail({ apiKey: "secret-key", fetchFn: (async () => new Response('{"message":"to me@example.test"}', { status: 422 })) as typeof fetch });
  const error = await send(message).catch((e: Error) => e) as Error;
  expect(error.message).toContain("422");
  expect(error.message).not.toMatch(/secret-key|example\.test/);
});
