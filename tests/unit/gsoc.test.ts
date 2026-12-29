import { expect, test } from "vitest";
import { fetchOrganizations } from "../../supabase/functions/_shared/gsoc";
import fixture from "../fixtures/gsoc-2026.json";

const serve = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

test("reads the real 2026 list", async () => {
  const orgs = await fetchOrganizations(2026, serve(fixture));
  expect(orgs).toHaveLength(4);
  expect(orgs[0]).toMatchObject({ slug: fixture[0].slug, name: fixture[0].name, tech_tags: fixture[0].tech_tags, source_url: fixture[0].source_code, ai_policy_url: fixture[0].ai_policy_url });
});
test("an empty list is valid, because 2027 is not announced yet", async () => {
  expect(await fetchOrganizations(2027, serve([]))).toEqual([]);
});
test("a changed format is an error, not an empty list", async () => {
  await expect(fetchOrganizations(2026, serve([{ title: "x" }]))).rejects.toThrow("format");
  await expect(fetchOrganizations(2026, serve({ items: [] }))).rejects.toThrow("format");
  await expect(fetchOrganizations(2026, serve([], 500))).rejects.toThrow("500");
});
test("keeps only web links", async () => {
  const [org] = await fetchOrganizations(2026, serve([{ ...fixture[0], source_code: "javascript:alert(1)", ideas_link: "" }]));
  expect(org).toMatchObject({ source_url: null, ideas_url: null });
});
