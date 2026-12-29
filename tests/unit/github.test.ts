import { describe, expect, test, vi } from "vitest";
import { GitHubClient, parseGitHubUrl } from "../../supabase/functions/_shared/github";
import { PostponeError } from "../../supabase/functions/_shared/queue";

describe("parseGitHubUrl", () => {
  test.each(["https://github.com/a/b/", "a/b", "https://github.com/a/b.git", "https://github.com/a/b/tree/main", "http://www.github.com/a/b?x=1#y", "github.com/a/b"])(
    "%s is a/b", (url) => expect(parseGitHubUrl(url)).toEqual({ owner: "a", repo: "b" }));
  test("an account link has no repository", () => expect(parseGitHubUrl("https://github.com/kubevirt")).toEqual({ owner: "kubevirt" }));
  test.each(["https://gitlab.com/a/b", "https://github.com.evil.com/a/b", "github.com/orgs/x", "https://github.com/", "", "a/..", "a/b c", "https://user@evil.com/github.com/a", "javascript:alert(1)"])(
    "%s is rejected", (url) => expect(parseGitHubUrl(url)).toBeNull());
});

const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });

describe("GitHubClient", () => {
  test("only reads: GET for paths and POST for queries", async () => {
    const fetchFn = vi.fn(async () => reply({ data: { ok: 1 } }));
    const github = new GitHubClient("token", fetchFn as unknown as typeof fetch);
    await github.rest("/repos/a/b");
    await github.graphql("query { viewer { login } }", {});
    const calls = fetchFn.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url, init]) => [init.method, url])).toEqual([["GET", "https://api.github.com/repos/a/b"], ["POST", "https://api.github.com/graphql"]]);
  });
  test("refuses anything that could change GitHub", async () => {
    const fetchFn = vi.fn();
    const github = new GitHubClient("token", fetchFn as unknown as typeof fetch);
    await expect(github.graphql("mutation { addStar }", {})).rejects.toThrow("read");
    await expect(github.graphql("query A { x } mutation B { y }", {})).rejects.toThrow("read");
    await expect(github.rest("https://evil.test/x")).rejects.toThrow();
    await expect(github.rest("//evil.test/x")).rejects.toThrow();
    expect(fetchFn).not.toHaveBeenCalled();
  });
  test.each([404, 451])("HTTP %i is null", async (status) => {
    expect(await new GitHubClient("t", async () => reply({}, status)).rest("/x")).toBeNull();
  });
  test.each([403, 429])("waits for the reset time after HTTP %i with nothing left", async (status) => {
    const github = new GitHubClient("t", async () => reply({}, status, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1800000000" }));
    const error = await github.rest("/x").catch((e: PostponeError) => e) as PostponeError;
    expect(error).toBeInstanceOf(PostponeError);
    expect(error.until).toEqual(new Date(1_800_000_000_000));
  });
  test("a query over the limit waits too", async () => {
    const github = new GitHubClient("t", async () => reply({ errors: [{ type: "RATE_LIMITED", message: "slow down" }] }, 200, { "x-ratelimit-reset": "1800000000" }));
    await expect(github.graphql("query { a }", {})).rejects.toBeInstanceOf(PostponeError);
  });
  test("a missing repository is data, other errors are errors", async () => {
    const missing = new GitHubClient("t", async () => reply({ data: { repository: null }, errors: [{ type: "NOT_FOUND", message: "no" }] }));
    expect(await missing.graphql("query { a }", {})).toEqual({ repository: null });
    await expect(new GitHubClient("t", async () => reply({ data: null, errors: [{ message: "bad" }] })).graphql("query { a }", {})).rejects.toThrow("bad");
  });
  test("errors never contain the token", async () => {
    const error = await new GitHubClient("secret-token", async () => reply({ message: "Bad credentials" }, 401)).rest("/x").catch((e: Error) => e) as Error;
    expect(error.message).toContain("401");
    expect(error.message).not.toContain("secret-token");
  });
});
