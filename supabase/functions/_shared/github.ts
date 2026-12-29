import { PostponeError } from "./queue.ts";

const API = "https://api.github.com";
const TIMEOUT_MS = 25_000;
// Pages on github.com that look like account names.
const NOT_ACCOUNTS = new Set([
  "about", "apps", "collections", "enterprise", "explore", "features", "join", "login", "marketplace", "orgs",
  "pricing", "search", "security", "settings", "sponsors", "stars", "topics", "trending", "users",
]);

/** Reads "owner/repo" or a github.com link. Returns null for anything else. */
export function parseGitHubUrl(input: string): { owner: string; repo?: string } | null {
  let path = input.trim();
  if (/^[a-z][a-z\d+.-]*:/i.test(path) || /^(www\.)?github\.com(\/|$)/i.test(path)) {
    let url: URL;
    try {
      url = new URL(/^https?:/i.test(path) ? path : `https://${path}`);
    } catch {
      return null;
    }
    if (!/^(www\.)?github\.com$/i.test(url.hostname) || url.username) return null;
    path = url.pathname;
  } else if (path.split("/").length !== 2) {
    return null;
  }
  const [owner, rawRepo] = path.split("/").filter(Boolean);
  if (!owner || !/^[a-z\d][a-z\d-]{0,38}$/i.test(owner) || NOT_ACCOUNTS.has(owner.toLowerCase())) return null;
  if (rawRepo === undefined) return { owner };
  const repo = rawRepo.replace(/\.git$/i, "");
  if (!/^[\w.-]{1,100}$/.test(repo) || /^\.+$/.test(repo)) return null;
  return { owner, repo };
}

type GraphQLReply<T> = { data?: T | null; errors?: { type?: string; message: string }[] };

/** A read-only GitHub client: it has no way to post, comment or change anything. */
export class GitHubClient {
  readonly #token: string;
  readonly #fetch: typeof fetch;

  constructor(token: string, fetchFn: typeof fetch = fetch) {
    this.#token = token;
    this.#fetch = fetchFn;
  }

  /** GET a path such as /repos/owner/name. A missing or blocked page is null. */
  async rest<T>(path: string): Promise<T | null> {
    if (!/^\/(?!\/)/.test(path)) throw new Error("GitHub paths start with one slash");
    const response = await this.#send(path, { method: "GET" });
    if (response.status === 404 || response.status === 451) return null;
    await this.#check(response, path.split("?")[0]);
    return await response.json() as T;
  }

  async graphql<T>(query: string, variables: object): Promise<T> {
    if (!/^\s*query\b/.test(query) || /\b(mutation|subscription)\b/i.test(query)) throw new Error("This client can only read from GitHub");
    const response = await this.#send("/graphql", { method: "POST", body: JSON.stringify({ query, variables }) });
    await this.#check(response, "query");
    const { data, errors = [] } = await response.json() as GraphQLReply<T>;
    if (errors.some((e) => e.type === "RATE_LIMITED")) throw new PostponeError(resetTime(response));
    const real = errors.filter((e) => e.type !== "NOT_FOUND");
    if (real.length || !data) throw new Error(`GitHub query failed: ${real[0]?.message ?? "no data"}`);
    return data;
  }

  #send(path: string, init: RequestInit): Promise<Response> {
    return this.#fetch(`${API}${path}`, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        authorization: `Bearer ${this.#token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "contribution-agents",
      },
    });
  }

  async #check(response: Response, what: string): Promise<void> {
    if (response.ok) return;
    const limited = response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after");
    if ((response.status === 403 || response.status === 429) && limited) throw new PostponeError(resetTime(response));
    throw new Error(`GitHub answered ${response.status} for ${what}`);
  }
}

function resetTime(response: Response): Date {
  const wait = Number(response.headers.get("retry-after"));
  if (wait > 0) return new Date(Date.now() + wait * 1000);
  const reset = Number(response.headers.get("x-ratelimit-reset"));
  return reset > 0 ? new Date(reset * 1000) : new Date(Date.now() + 15 * 60_000);
}
