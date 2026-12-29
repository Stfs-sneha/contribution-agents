import { withSupabase } from "@supabase/server";
import { createStore } from "../_shared/store.ts";
import { runTick } from "../_shared/tick.ts";
import type { Handler, JobKind } from "../_shared/types.ts";

const notBuilt: Handler = (job) => Promise.reject(new Error(`${job.kind} is not built yet`));

// Called every few minutes by the database schedule. Only the project's secret key is accepted.
const handler = {
  fetch: withSupabase({ auth: "secret" }, async (_request, { supabaseAdmin }) => {
    const store = createStore(supabaseAdmin);
    const handlers: Record<JobKind, Handler> = {
      sync_orgs: notBuilt, expand_org: notBuilt, score_repo: notBuilt,
      check_policy: notBuilt, watch_repo: notBuilt, send_digest: notBuilt,
    };
    return Response.json(await runTick(store, handlers));
  }),
};
export default handler;
