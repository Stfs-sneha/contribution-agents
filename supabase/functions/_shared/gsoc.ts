import { z } from "zod";
import { readPage } from "./policy-sources.ts";

export type GsocOrg = {
  slug: string;
  name: string;
  tech_tags: string[];
  topic_tags: string[];
  source_url: string | null;
  guidance_url: string | null;
  ai_policy_url: string | null;
  ideas_url: string | null;
};

const link = z.string().nullish().transform((v) => (v && /^https?:\/\//i.test(v.trim()) ? v.trim() : null));
const schema = z.array(z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  tech_tags: z.array(z.string()),
  topic_tags: z.array(z.string()),
  source_code: link,
  contributor_guidance_url: link,
  ai_policy_url: link,
  ideas_link: link,
}));

/** Google's public list for one year. It is empty until that year's organizations are announced. */
export async function fetchOrganizations(year: number, fetchFn: typeof fetch = fetch): Promise<GsocOrg[]> {
  const response = await fetchFn(`https://summerofcode.withgoogle.com/api/program/${year}/organizations/`, { signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`The GSoC ${year} list answered ${response.status}`);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) throw new Error(`The GSoC ${year} list changed its format: ${parsed.error.issues[0]?.message}`);
  return parsed.data.map((o) => ({
    slug: o.slug, name: o.name, tech_tags: o.tech_tags, topic_tags: o.topic_tags, source_url: o.source_code,
    guidance_url: o.contributor_guidance_url, ai_policy_url: o.ai_policy_url, ideas_url: o.ideas_link,
  }));
}

export const NEXT_YEAR = 2027;

/** An organization's ideas page for the coming year, if it already has one. It is an early sign, not a promise. */
export async function findNextIdeas(ideasUrl: string, fetchFn: typeof fetch): Promise<string | null> {
  const url = ideasUrl.replaceAll(String(NEXT_YEAR - 1), String(NEXT_YEAR));
  const { text } = await readPage(url, fetchFn);
  // Many sites show their home page when a page is missing, so the page itself must be about that year.
  return text.includes(String(NEXT_YEAR)) && /gsoc|summer\s*of\s*code/i.test(text) ? url : null;
}
/** Only links with last year's number can be checked. A search link would always seem to exist. */
export const canLookAhead = (ideasUrl: string | null): ideasUrl is string => ideasUrl !== null && ideasUrl.includes(String(NEXT_YEAR - 1)) && !ideasUrl.includes("?");

/** What to say about an organization and GSoC. */
export function gsocStatus({ years, next_ideas_url }: { years: number[]; next_ideas_url: string | null }): { is2027: boolean; text: string } {
  if (years.includes(NEXT_YEAR)) return { is2027: true, text: `In GSoC ${NEXT_YEAR}` };
  if (next_ideas_url) return { is2027: true, text: `Preparing for GSoC ${NEXT_YEAR}, not accepted yet` };
  return { is2027: false, text: years.length ? `GSoC ${years.join(" and ")}` : "" };
}
