import { withSupabase } from "@supabase/server";
import Anthropic from "@anthropic-ai/sdk";
import process from "node:process";
import { createAi } from "../_shared/ai.ts";
import type { Deps } from "../_shared/deps.ts";
import { GitHubClient } from "../_shared/github.ts";
import { checkPolicy } from "../_shared/policy.ts";
import { expandOrg, scoreRepo, syncOrgs } from "../_shared/scout.ts";
import { createStore } from "../_shared/store.ts";
import { runTick } from "../_shared/tick.ts";
import type { Handler, Job, JobKind } from "../_shared/types.ts";
import { watchRepo } from "../_shared/watcher.ts";

const notBuilt: Handler = (job) => Promise.reject(new Error(`${job.kind} is not built yet`));

function idFrom(job: Job, key: "repositoryId" | "organizationId"): number {
  const id = job.payload[key];
  if (typeof id !== "number") throw new Error(`${job.kind} needs ${key}`);
  return id;
}

// Called every few minutes by the database schedule. Only the project's secret key is accepted.
const handler = {
  fetch: withSupabase({ auth: "secret" }, async (_request, { supabaseAdmin }) => {
    const store = createStore(supabaseAdmin);
    const github = new GitHubClient(process.env.GITHUB_TOKEN ?? "");
    const deps: Deps = { store, github, fetchFn: fetch, now: () => new Date() };
    // Failed calls are retried by the job queue, which checks the budget again.
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY ?? "", maxRetries: 0, timeout: 45_000 });
    const ai = createAi({ client, store, now: deps.now });
    const handlers: Record<JobKind, Handler> = {
      sync_orgs: () => syncOrgs(deps),
      expand_org: (job) => expandOrg(deps, idFrom(job, "organizationId")),
      score_repo: (job) => scoreRepo(deps, idFrom(job, "repositoryId")),
      check_policy: (job) => checkPolicy({ ...deps, ai }, idFrom(job, "repositoryId")),
      watch_repo: (job) => watchRepo(deps, idFrom(job, "repositoryId")), send_digest: notBuilt,
    };
    return Response.json(await runTick(store, handlers));
  }),
};
export default handler;
