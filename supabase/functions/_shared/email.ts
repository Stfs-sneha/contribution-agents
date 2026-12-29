import type { Digest } from "./digest.ts";
import { LABEL_TEXT, type PolicyLabel } from "./policy-rules.ts";

export type SendEmail = (m: { to: string; subject: string; html: string; text: string; idempotencyKey: string }) => Promise<void>;

export const KIND_TEXT: Record<string, string> = {
  policy_changed: "AI rules changed", release: "New release", merged: "Merged", review: "Review", issue_reply: "Reply on an issue", labelled: "Labelled for newcomers",
};
export const labelText = (label: PolicyLabel | null): string =>
  label === null ? "Not checked" : label === "unclear" ? "Unclear: treat as no AI content until you ask the maintainers" : LABEL_TEXT[label];

type Line = { title: string; url: string; detail: string };
type Section = { heading: string; lines: Line[] };

const clean = (text: string) => text.replace(/\s+/g, " ").trim();
const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const isSafe = (url: string) => /^https:\/\/[^\s"<>]+$/.test(url);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function sectionsOf(d: Digest): Section[] {
  return [
    { heading: "Waiting for you", lines: d.replies.map((r) => ({ title: r.title, url: r.url, detail: `${r.actor} replied, ${r.repo}` })) },
    {
      heading: "Issues for you",
      lines: d.issues.map((i) => ({ title: i.title, url: i.url, detail: `${i.repo}. Health ${i.health ?? "not known"}. AI rules: ${labelText(i.label)}` })),
    },
    { heading: "Project updates", lines: d.updates.map((u) => ({ title: u.title, url: u.url, detail: `${KIND_TEXT[u.kind] ?? u.kind}${u.actor ? ` by ${u.actor}` : ""}, ${u.repo}` })) },
  ].filter((s) => s.lines.length > 0);
}

/** Builds both versions of the email. All text from outside is escaped, and only secure links are linked. */
export function renderEmail(d: Digest, summary: string | null): { subject: string; html: string; text: string } {
  const sections = sectionsOf(d);
  const parts = [
    d.replies.length ? `${count(d.replies.length, "reply", "replies")} waiting` : "",
    d.issues.length ? `${count(d.issues.length, "issue", "issues")} for you` : "",
    d.updates.length && !d.replies.length && !d.issues.length ? count(d.updates.length, "project update", "project updates") : "",
  ].filter(Boolean);
  const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(d.localDate));
  const intro = [summary ? clean(summary) : "", sections.length ? "" : "Nothing new today"].filter(Boolean);
  const deadline = d.deadline
    ? `${d.deadline.name} ${d.deadline.daysLeft === 0 ? "today" : `in ${count(d.deadline.daysLeft, "day", "days")}`}`
    : "";

  const text = [
    ...intro,
    ...sections.map((s) => [s.heading.toUpperCase(), ...s.lines.map((l) => `- ${clean(l.title)}\n  ${clean(l.detail)}${isSafe(l.url) ? `\n  ${l.url}` : ""}`)].join("\n")),
    ...(deadline ? [deadline] : []),
    ...(d.problems.length ? [["NEEDS ATTENTION", ...d.problems.map((p) => `- ${clean(p)}`)].join("\n")] : []),
  ].join("\n\n");

  const p = (content: string) => `<p style="margin:0 0 16px">${content}</p>`;
  const list = (heading: string, items: string[]) =>
    `<h2 style="font-size:16px;margin:24px 0 8px">${escape(heading)}</h2><ul style="margin:0;padding-left:20px">${items.map((i) => `<li style="margin-bottom:8px">${i}</li>`).join("")}</ul>`;
  const line = (l: Line) => {
    const title = escape(clean(l.title));
    return `${isSafe(l.url) ? `<a href="${escape(l.url)}">${title}</a>` : title}<br><span style="color:#555">${escape(clean(l.detail))}</span>`;
  };
  const html = `<!doctype html><html lang="en"><body style="font:15px/1.5 system-ui,sans-serif;color:#171717;max-width:600px;margin:0 auto;padding:16px">${[
    ...intro.map((i) => p(escape(i))),
    ...sections.map((s) => list(s.heading, s.lines.map(line))),
    ...(deadline ? [`<p style="margin:24px 0 0"><strong>${escape(deadline)}</strong></p>`] : []),
    ...(d.problems.length ? [list("Needs attention", d.problems.map((x) => escape(clean(x))))] : []),
  ].join("")}</body></html>`;

  return { subject: `${parts.length ? parts.join(", ") : "Nothing new today"} (${day})`, html, text };
}

/** Sends through Resend. The key makes a repeated request for the same day send only one email. */
export function createSendEmail({ apiKey, from, fetchFn = fetch }: { apiKey: string; from?: string; fetchFn?: typeof fetch }): SendEmail {
  return async ({ to, subject, html, text, idempotencyKey }) => {
    const response = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json", "idempotency-key": idempotencyKey },
      body: JSON.stringify({ from: from || "Contribution Agents <onboarding@resend.dev>", to: [to], subject, html, text }),
    });
    // The answer may repeat the address, so only its number is kept.
    if (!response.ok) throw new Error(`Resend answered ${response.status}`);
  };
}
