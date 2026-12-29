import type { Deps } from "./deps.ts";
import type { Source } from "./policy-rules.ts";

const MAX_BYTES = 1_000_000;
const MAX_CHARS = 100_000;
const MIN_PAGE_CHARS = 200;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 10_000;

const SKIP_CONTENT = new Set(["script", "style", "noscript", "template", "svg"]);
const INLINE = new Set(["a", "abbr", "b", "code", "em", "i", "kbd", "mark", "s", "small", "span", "strong", "sub", "sup", "u", "wbr"]);
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" };

function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi, (whole, dec, hex, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? whole;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** The readable text of a page. Reads the page once from start to end, so a hostile page cannot stall it. */
export function htmlToText(html: string): string {
  let out = "";
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf("<", at);
    if (open === -1) { out += html.slice(at); break; }
    out += html.slice(at, open);
    if (html.startsWith("<!--", open)) {
      const end = html.indexOf("-->", open + 4);
      if (end === -1) break;
      at = end + 3;
      continue;
    }
    if (!/[a-z/!?]/i.test(html[open + 1] ?? "")) { out += "<"; at = open + 1; continue; }
    const close = html.indexOf(">", open);
    if (close === -1) break;
    const name = /^\/?([a-z][a-z\d-]*)/i.exec(html.slice(open + 1, open + 40))?.[1].toLowerCase() ?? "";
    at = close + 1;
    if (SKIP_CONTENT.has(name) && html[open + 1] !== "/") {
      const endTag = new RegExp(`</${name}`, "gi");
      endTag.lastIndex = at;
      if (!endTag.test(html)) break;
      const endClose = html.indexOf(">", endTag.lastIndex);
      if (endClose === -1) break;
      at = endClose + 1;
    }
    if (!INLINE.has(name)) out += " ";
  }
  return decodeEntities(out).replace(/\s+/g, " ").trim();
}

/** A public https address, or null. Blocks this computer, private networks and bare IP addresses. */
function publicUrl(address: string, base?: string): URL | null {
  let url: URL;
  try {
    url = new URL(address, base);
  } catch {
    return null;
  }
  if (url.protocol === "http:") url.protocol = "https:";
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const isIp = host.startsWith("[") || /^[\d.]+$/.test(host);
  const isPrivate = !host.includes(".") || /\.(local|localhost|internal)$/.test(host);
  return url.protocol === "https:" && !url.port && !url.username && !url.password && !isIp && !isPrivate ? url : null;
}

/** Reads at most 1 MB. */
async function readLimited(response: Response): Promise<{ body: string; cut: boolean }> {
  const reader = response.body?.getReader();
  if (!reader) return { body: "", cut: false };
  const decoder = new TextDecoder();
  let body = "";
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return { body: body + decoder.decode(), cut: false };
    const room = MAX_BYTES - bytes;
    bytes += value.length;
    body += decoder.decode(value.subarray(0, room), { stream: true });
    if (bytes > MAX_BYTES) {
      await reader.cancel();
      return { body, cut: true };
    }
  }
}

function sized(url: string, text: string, cut = false): Source {
  return cut || text.length > MAX_CHARS ? { url, text: text.slice(0, MAX_CHARS), status: "too_long" } : { url, text, status: "ok" };
}

/** Reads one public web page as text. Never throws: a page that cannot be read is "unreadable". */
export async function readPage(address: string, fetchFn: typeof fetch = fetch): Promise<Source> {
  const unreadable: Source = { url: address, text: "", status: "unreadable" };
  // A file on GitHub is lighter to read in its plain form.
  let url = publicUrl(address.replace(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/([^?#]+).*$/, "https://raw.githubusercontent.com/$1/$2"));
  try {
    for (let hop = 0; url && hop <= MAX_REDIRECTS; hop++) {
      const response: Response = await fetchFn(url.href, {
        redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": "contribution-agents", accept: "text/html,text/plain,text/markdown" },
      });
      const next = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && next) {
        url = publicUrl(next, url.href);
        continue;
      }
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !/^(text\/|application\/xhtml)/i.test(type)) return unreadable;
      const { body, cut } = await readLimited(response);
      const isHtml = /html/i.test(type);
      const text = isHtml ? htmlToText(body) : body;
      if (isHtml && !cut && text.length < MIN_PAGE_CHARS) return unreadable;
      return sized(address, text, cut);
    }
  } catch {
    // Offline, too slow or broken: handled as unreadable below.
  }
  return unreadable;
}

type Listing = { entries?: { name: string; type: string }[] } | null;
type Blob = { text: string | null; isTruncated: boolean } | null;

export const LISTING_QUERY = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    root: object(expression: "HEAD:") { ... on Tree { entries { name type } } }
    github: object(expression: "HEAD:.github") { ... on Tree { entries { name type } } }
    docs: object(expression: "HEAD:docs") { ... on Tree { entries { name type } } }
  }
}`;
export const filesQuery = (count: number) => {
  const all = Array.from({ length: count }, (_, i) => i);
  return `query($owner: String!, $name: String!, ${all.map((i) => `$f${i}: String!`).join(", ")}) { repository(owner: $owner, name: $name) { ${
    all.map((i) => `f${i}: object(expression: $f${i}) { ... on Blob { text isTruncated } }`).join(" ")} } }`;
};

const EXTENSION = "(\\.(md|markdown|rst|txt|adoc))?$";
const AI_FILE = `^(ai|llm|genai)[-_ ]?(usage[-_ ]?)?(policy|usage|contributions?)${EXTENSION}`;
const WANTED = [`^contributing${EXTENSION}`, `^agents\\.md$`, AI_FILE, `^pull_request_template${EXTENSION}`].map((p) => new RegExp(p, "i"));

async function readRepositoryFiles({ github }: Deps, fullName: string): Promise<Source[]> {
  const [owner, name] = fullName.split("/");
  const { repository } = await github.graphql<{ repository: null | { root: Listing; github: Listing; docs: Listing } }>(LISTING_QUERY, { owner, name });
  if (!repository) return [];
  const folders: [string, Listing][] = [["", repository.root], [".github/", repository.github], ["docs/", repository.docs]];
  const paths = WANTED.flatMap((wanted) => folders.flatMap(([folder, list]) =>
    (list?.entries ?? []).filter((e) => e.type === "blob" && wanted.test(e.name)).map((e) => folder + e.name)));
  if (paths.length === 0) return [];
  const variables = Object.fromEntries(paths.map((path, i) => [`f${i}`, `HEAD:${path}`]));
  const answer = await github.graphql<{ repository: Record<string, Blob> }>(filesQuery(paths.length), { owner, name, ...variables });
  return paths.map((path, i): Source => {
    const url = `https://github.com/${fullName}/blob/HEAD/${path.split("/").map(encodeURIComponent).join("/")}`;
    const blob = answer.repository[`f${i}`];
    const about = new RegExp(AI_FILE, "i").test(path.split("/").at(-1)!) ? { aboutAi: true as const } : {};
    if (!blob) return { url, text: "", status: "absent" };
    return { ...(blob.text === null ? { url, text: "", status: "unreadable" as const } : sized(url, blob.text, blob.isTruncated)), ...about };
  });
}

/** Everything that may hold a project's AI rules, the most official first. */
export async function gatherSources(deps: Deps, repositoryId: number): Promise<Source[]> {
  const links = await deps.store.policyLinks(repositoryId);
  if (!links) return [];
  const addresses = [...new Set([links.ai_policy_url, links.guidance_url].filter((u) => u !== null))];
  const [pages, files] = await Promise.all([
    Promise.all(addresses.map(async (address): Promise<Source> => ({ ...await readPage(address, deps.fetchFn), ...(address === links.ai_policy_url ? { aboutAi: true as const } : {}) }))),
    readRepositoryFiles(deps, links.full_name),
  ]);
  return [...pages, ...files];
}
