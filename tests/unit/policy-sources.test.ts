import { describe, expect, test, vi } from "vitest";
import type { Deps } from "../../supabase/functions/_shared/deps";
import { GitHubClient } from "../../supabase/functions/_shared/github";
import { gatherSources, htmlToText, readPage } from "../../supabase/functions/_shared/policy-sources";
import type { Store } from "../../supabase/functions/_shared/store";

const page = (body: string, headers: Record<string, string> = { "content-type": "text/html" }, status = 200) => new Response(body, { status, headers });
const words = (n: number) => "word ".repeat(n);
const serve = (...answers: Response[]) => vi.fn(async () => answers.shift()!) as unknown as typeof fetch;

describe("htmlToText", () => {
  test("drops scripts, styles, comments and tags, and decodes entities", () => {
    expect(htmlToText('<style>a{}</style><p title="x">Use &amp; disclose</p><SCRIPT>evil()</script ><!-- <b>no</b> --><li>AI&#39;s&nbsp;fine</li>')).toBe("Use & disclose AI's fine");
  });
  test("a hostile page is handled quickly", () => {
    const start = performance.now();
    htmlToText("<script".repeat(140_000));
    htmlToText("<!--".repeat(250_000));
    htmlToText("<".repeat(1_000_000));
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe("readPage", () => {
  test("reads text from a page", async () => {
    expect(await readPage("https://x.test/a", serve(page(`<p>${words(60)}</p>`)))).toMatchObject({ url: "https://x.test/a", status: "ok" });
  });
  test("an almost empty page is unreadable, because it may need a browser", async () => {
    expect((await readPage("https://x.test", serve(page("<div id=app></div>Loading")))).status).toBe("unreadable");
  });
  test.each([[page("no", undefined, 404)], [page("%PDF", { "content-type": "application/pdf" })]])("an error or a PDF is unreadable", async (answer) => {
    expect((await readPage("https://x.test", serve(answer))).status).toBe("unreadable");
  });
  test("a network failure is unreadable", async () => {
    expect((await readPage("https://x.test", (async () => { throw new Error("offline"); }) as typeof fetch)).status).toBe("unreadable");
  });
  test("over 100,000 characters or 1 MB is too long, but the start is kept", async () => {
    const long = await readPage("https://x.test", serve(page("a".repeat(100_001), { "content-type": "text/plain" })));
    expect(long.status).toBe("too_long");
    expect(long.text).toHaveLength(100_000);
    expect((await readPage("https://x.test", serve(page(`${words(60)}<i>${" ".repeat(1_100_000)}`)))).status).toBe("too_long");
  });
  const refused = ["https://127.0.0.1/", "https://[::1]/", "https://2130706433/", "https://169.254.169.254/latest", "https://localhost/", "https://a.localhost/", "https://db.internal/", "https://nas.local/", "https://nas.local./", "https://intranet/", "https://x.test:8443/", "https://u:p@x.test/", "ftp://x.test/"];
  test.each(refused)("never contacts %s", async (url) => {
    const fetchFn = serve();
    expect((await readPage(url, fetchFn)).status).toBe("unreadable");
    expect(fetchFn).not.toHaveBeenCalled();
  });
  test("checks every redirect and stops after 3", async () => {
    const to = (location: string) => new Response(null, { status: 302, headers: { location } });
    const sneaky = serve(to("https://127.0.0.1/"));
    expect((await readPage("https://x.test", sneaky)).status).toBe("unreadable");
    expect(sneaky).toHaveBeenCalledTimes(1);
    expect((await readPage("https://x.test", serve(to("/1"), to("/2"), to("/3"), page(words(60))))).status).toBe("ok");
    expect((await readPage("https://x.test", serve(to("/1"), to("/2"), to("/3"), to("/4")))).status).toBe("unreadable");
  });
});

test("gatherSources reads the links first, then the project's files, in order", async () => {
  const files: Record<string, string> = { "contributing.md": "root", ".github/CONTRIBUTING.md": "gh", "docs/contributing.rst": "docs", "AGENTS.md": "agents", "AI_POLICY.md": "ai", ".github/pull_request_template.md": "pr" };
  const github = new GitHubClient("t", async (_url, init) => {
    const { variables } = JSON.parse(String(init!.body));
    const entries = (dir: string) => ({ entries: Object.keys(files).filter((f) => (dir ? f.startsWith(`${dir}/`) : !f.includes("/"))).map((f) => ({ name: f.split("/").pop(), type: "blob" })) });
    const repository = "f0" in variables
      ? Object.fromEntries(Object.entries(variables).filter(([k]) => /^f\d/.test(k)).map(([k, v]) => [k, { text: files[String(v).slice(5)], isTruncated: false }]))
      : { root: entries(""), github: entries(".github"), docs: entries("docs") };
    return Response.json({ data: { repository } });
  });
  const store = { policyLinks: async () => ({ full_name: "o/r", ai_policy_url: "https://x.test/ai", guidance_url: "https://x.test/guide" }) } as unknown as Store;
  const fetchFn = (async () => page(words(60))) as typeof fetch;
  const sources = await gatherSources({ store, github, fetchFn, now: () => new Date() } as Deps, 1);
  expect(sources.map((s) => s.url)).toEqual([
    "https://x.test/ai", "https://x.test/guide",
    ...["contributing.md", ".github/CONTRIBUTING.md", "docs/contributing.rst", "AGENTS.md", "AI_POLICY.md", ".github/pull_request_template.md"].map((f) => `https://github.com/o/r/blob/HEAD/${f}`),
  ]);
  expect(sources[2]).toMatchObject({ text: "root", status: "ok" });
});
