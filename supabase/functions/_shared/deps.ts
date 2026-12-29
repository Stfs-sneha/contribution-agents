import type { GitHubClient } from "./github.ts";
import type { Store } from "./store.ts";

/** What every agent gets. Tests replace each part. */
export type Deps = { store: Store; github: GitHubClient; fetchFn: typeof fetch; now: () => Date };
