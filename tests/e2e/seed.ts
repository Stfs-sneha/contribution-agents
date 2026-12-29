import { admin, OWNER, resetAndSeed } from "../db/helpers";

/** A small, realistic set of data, dated relative to now. */
export async function seedDashboard(): Promise<{ alpha: number; beta: number }> {
  await resetAndSeed();
  const db = admin();
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const ok = <T extends { error: unknown; data: unknown }>(r: T): NonNullable<T["data"]> => { if (r.error) throw r.error; return r.data as NonNullable<T["data"]>; };
  await Promise.all(["repositories", "organizations", "jobs", "agent_runs"].map(async (t) => ok({ ...(await db.from(t).delete().gte("id", 0).select("id")) })));
  await db.from("profile").update({ skills: ["python"], github_username: "me", time_zone: "Asia/Kolkata" }).eq("email", OWNER.email);
  await db.from("jobs").delete().gte("id", 0);
  const org = ok(await db.from("organizations").insert({ slug: "alpha", name: "Alpha Foundation", years: [2025, 2026], tech_tags: ["python"], match_score: 100, ideas_url: "https://example.test/ideas", next_ideas_url: "https://example.test/2027" }).select("id").single());
  const [alpha, beta] = (ok(await db.from("repositories").insert([
    { full_name: "alpha/a-very-long-repository-name-that-must-wrap-on-a-phone", organization_id: org.id, origin: "gsoc", followed: true, languages: ["Python"], last_checked_at: ago(3) },
    { full_name: "beta/tool", origin: "gsoc", followed: false, languages: ["C"] },
  ]).select("id")) as { id: number }[]).map((r) => r.id);
  const url = "https://github.com/alpha/a";
  const results = await Promise.all([
    db.from("health_scores").insert({ repository_id: alpha, score: 82, checked_at: ago(3), reasons: [
      { signal: "merged", points: 20, max: 25, text: "40 of 50 closed pull requests were merged" }, { signal: "reply", points: 22, max: 25, text: "Maintainers usually reply within 30 hours" },
      { signal: "newcomers", points: 20, max: 20, text: "5 first-time contributors had work merged" }, { signal: "issues", points: null, max: 15, text: "No new issues to measure" }, { signal: "activity", points: 12, max: 15, text: "Active in 10 of the last 13 weeks" },
    ] }),
    db.from("ai_policies").insert({ repository_id: alpha, label: "disclose", quote: "Please disclose any AI assistance.", source_url: `${url}/CONTRIBUTING.md`, content_hash: "h", checked_at: ago(30) }),
    db.from("ai_policies").insert({ repository_id: beta, label: "unclear", checked_at: ago(30) }),
    db.from("maintainers").insert([{ repository_id: alpha, login: "ann", merges: 12 }, { repository_id: alpha, login: "bob", merges: 3 }]),
    db.from("activity_events").insert(["policy_changed", "release", "merged", "review", "issue_reply", "labelled"].map((kind, i) => ({ repository_id: alpha, external_id: `e${i}`, kind, actor: "ann", title: `Event ${kind}`, url, occurred_at: ago(5 + i) }))),
    db.from("issues").insert([1, 2, 3, 4].map((n) => ({ repository_id: alpha, number: n, title: `Newcomer issue ${n}`, url: `${url}/issues/${n}`, labels: ["good first issue"], updated_at: ago(n * 24) }))),
    db.from("replies").insert({ repository_id: alpha, external_id: "reply-1", title: "My date parsing fix", url: `${url}/pull/9`, actor: "ann", occurred_at: ago(6) }),
    db.from("agent_runs").insert(["scout", "watcher", "reporter", "policy"].map((agent) => ({ agent, ok: true, finished_at: ago(2) }))),
  ]);
  results.forEach((r) => { if (r.error) throw r.error; });
  return { alpha, beta };
}
