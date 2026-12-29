import { z } from "zod";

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
