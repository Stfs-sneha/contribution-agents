# How it works

```mermaid
flowchart LR
  cron[Schedule, every 5 minutes] --> tick[tick function]
  tick --> queue[(Job queue)]
  queue --> scout[Scout]
  queue --> policy[Policy]
  queue --> watcher[Watcher]
  queue --> reporter[Reporter]
  scout --> db[(Postgres)]
  policy --> db
  watcher --> db
  db --> dashboard[Dashboard]
  db --> reporter
  reporter --> email[Daily email]
```

## The agents

| Agent | Uses AI | What it does | Code |
|---|---|---|---|
| Scout | No | Loads the GSoC organizations, matches them to your skills and scores their repositories | `scout.ts`, `match.ts`, `health.ts` |
| Policy | Yes | Reads a project's AI rules, checks the quoted sentence is really there, then code picks the label | `policy.ts`, `policy-rules.ts`, `policy-sources.ts` |
| Watcher | No | Follows maintainers' public work, newcomer issues and replies to you, in the projects you follow | `watcher.ts`, `people.ts` |
| Reporter | Summary only | Sends one email a day. If the AI step fails, a plain version still goes out | `reporter.ts`, `digest.ts`, `email.ts` |

All of them live in `supabase/functions/_shared/` and take their outside connections as arguments, so the unit tests run without a network.

## One run

Every 5 minutes the database calls the `tick` function. It adds the work that is due today, takes up to 10 jobs from the queue and stops before Supabase's time limit. One job handles one repository, so one failure does not stop the rest. A failed job is tried up to 3 times.

## AI labels

| Label | Meaning |
|---|---|
| Allowed | AI help is allowed |
| Disclose | Allowed if you say so |
| No AI-written content | AI may explain, not write |
| No AI at all | Do not use AI |
| Unclear | Treat as "No AI-written content" until you ask the maintainers |

- A label needs an exact sentence from the source. Without one, the answer is "Unclear".
- If two sources disagree, the stricter one wins.
- If a page could not be read in full, a permissive label is not trusted.
- You can correct a label, but only with a link as evidence.

## Health score

0 to 100, from the last 90 days. Signals that cannot be measured are left out, and the reasons are always shown.

| Signal | Points |
|---|---|
| Closed pull requests that were merged | 25 |
| Time to a maintainer's first reply | 25 |
| Work merged from first-time contributors | 20 |
| New issues that were labelled or answered | 15 |
| Active weeks | 15 |

With fewer than 5 closed pull requests it says "Not enough data" instead of giving a low score.

## Safety

- One owner. Every table uses row-level security, and tests check that another account and a signed-out visitor see nothing.
- The GitHub token is read-only, so the app cannot post.
- Text from GitHub and websites is untrusted. The AI step that reads it has no tools, and its answer is checked before saving.
- AI spending is checked against your monthly limit before every call.

## Where things are

| Folder | Contents |
|---|---|
| `src/app/(app)` | The private dashboard |
| `src/app/welcome` | The public landing page |
| `supabase/functions` | The agents |
| `supabase/migrations` | Tables, access rules and the schedule |
| `tests` | Unit, database and browser tests, and the AI-rule evaluation |

Background: [design](superpowers/specs/2026-12-29-contribution-agents-design.md), [plan](superpowers/plans/2026-12-29-phase-1-scout-policy-watcher.md) and [decisions](phase-1-decisions.md).
