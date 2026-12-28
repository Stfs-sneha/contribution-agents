# Open Source Contribution Agents: Design

Date: 2026-12-29
Status: approved by the user on 2026-12-29

Items marked **(my call)** were chosen by Claude, not requested. Change any of them.

## 1. Purpose

A private web app, run by one person, that helps them make real open-source
contributions. The first target is acceptance into Google Summer of Code (GSoC)
2027. The same work should build a public track record for hackathons,
internships and a CV.

### Goals

- Find repositories worth contributing to, from GSoC, companies and hackathons.
- Show each project's AI rules before any work starts.
- Report daily on what maintainers are doing in the chosen repositories.
- Help the user understand and solve issues themselves.
- Keep a record of merged work, ready for a CV.

### Not goals

- Posting, commenting, opening pull requests or applying on the user's behalf.
- Supporting many users, teams or payments.
- Promising selection, an internship or income.

### What would make this a failure

- The user submits code they cannot explain.
- The app helps the user break an organization's AI rules.
- Maintainers receive low-quality or automated messages.
- The daily email is so long that it gets ignored.

## 2. Facts the design depends on

Checked on 2026-12-29.

| Fact | Effect on the design |
|---|---|
| Accepted organizations are published Feb 18, 2027. Contributors apply Mar 15-30. Results are Apr 29. | The app must be useful before the 2027 list exists. |
| GSoC's site returns organization data as JSON: 185 for 2025, 183 for 2026, none yet for 2027. | Scout reads this directly. |
| 144 of the 185 organizations from 2025 appear again in 2026 (matched by name in the URL). | Past organizations are good early candidates, not guaranteed ones. |
| Only 1 of 183 organizations in 2026 filled in the AI-policy link. 174 gave a contributor-guidance link. | Policy must also read guidance pages and repository files. |
| Google says some organizations allow no AI use, including in proposals. | AI help is controlled per project. |
| Supabase free plan: a scheduled function can run for 150 seconds, and a project may be paused after a week of low activity. | Work is split into small jobs. The app reports missed runs. |

The GSoC data address is not a documented public API and could change. Scout
keeps the last good copy and shows a warning if a refresh fails.

Sources:
- https://developers.google.com/open-source/gsoc/timeline
- https://developers.google.com/open-source/gsoc/resources/ai_guidance
- https://summerofcode.withgoogle.com/api/program/2026/organizations/
- https://supabase.com/docs/guides/functions/limits
- https://supabase.com/docs/guides/platform/free-project-pausing

## 3. Approaches considered

| Approach | Good | Bad |
|---|---|---|
| **A. Own app on Supabase (chosen)** | Full control. Runs with the laptop off. The code is itself a portfolio project. | More to build. AI calls cost money. |
| B. Base44 app builder | Quickest first screen. | Less control over scheduled agents and data. Weaker as a portfolio project. |
| C. Scheduled Claude agents with a live dashboard page (as in the second video) | Little code. | Tied to one AI subscription. Harder to test and to show employers. |

The user chose A.

## 4. The five agents

Only three of the five use AI. Scout and Watcher are ordinary code, which makes
them cheaper, faster and easier to test.

### Scout (no AI)

- Loads the 2025 and 2026 GSoC organizations, then checks daily for the 2027 list.
- Accepts any GitHub repository the user pastes in, for companies and hackathons.
  Automatic hackathon discovery is left for later **(my call)**.
- Matches projects to the user's skills using GSoC technology tags and GitHub languages.
- Gives each repository a health score from 0 to 100, with its reasons shown.

Health score **(my call)**, based on the open-source course's advice:

| Signal, over the last 90 days | Points |
|---|---|
| Share of closed pull requests that were merged | 25 |
| Median time to a maintainer's first reply on pull requests | 25 |
| Pull requests merged from first-time contributors | 20 |
| Share of new issues that were labelled or answered | 15 |
| Commits in most weeks | 15 |

Archived repositories score 0. Too little data shows "not enough data", not a low score.

### Policy (AI reads, rules decide)

Reads, in this order: the GSoC AI-policy link, the contributor-guidance page,
then `CONTRIBUTING`, `AGENTS.md`, any AI-policy file and the pull request template.
It stores one label, the exact sentence it relied on, the link and the date checked.

| Label | What the app may do |
|---|---|
| Allowed | Explain, plan, suggest tests, draft code |
| Disclose | Same, plus a reminder of how to disclose |
| No AI content | Explain and point to code. No drafted code or text |
| No AI at all | Coach is off. Only plain facts and links are shown |
| Unclear | Treated as "No AI content" until the user confirms with the maintainers |

- With no supporting sentence, the label must be "Unclear".
- If sources disagree, the stricter one wins.
- Labels are rechecked weekly, and any change appears in the daily email.
- The user can correct a label, but must add a link as evidence.

### Watcher (no AI)

- Checks each followed repository once a day.
- Identifies maintainers as people who merged pull requests there in the last 90 days.
- Records their public activity in that repository only: merges, reviews, issue
  replies, new labels and releases.
- Does not track people anywhere else, or guess at their working hours or private life.
- Flags new "good first issue" and "help wanted" issues, and replies on the user's
  own issues and pull requests.

### Coach (AI, controlled by Policy)

For an issue the user picks, Coach gives:

1. The problem in plain language.
2. The files and functions to read first.
3. Questions worth asking the maintainers.
4. A small plan and the tests that would prove it works.
5. A code draft, only if the label allows it and the user asks for it.

Before an issue can be marked "ready to submit", the user writes their own
explanation of the change and ticks the project's checklist. Submitting always
happens on GitHub, by the user.

### Reporter (AI for the summary only)

Sends one email a day, at 08:00 in the user's time zone **(my call)**:

- replies waiting for the user
- up to 3 suggested issues
- up to 5 important repository updates
- the next deadline
- any agent that failed or did not run

If the AI step fails, a plain version is still sent. Merged pull requests are
added to a contribution log and exported as CV bullet points based only on facts
from GitHub.

## 5. The dashboard

```
+--------------------------------------------------------------+
| Today        GSoC applications open in 76 days     Agents OK |
+--------------------------------------------------------------+
| WAITING FOR YOU                                              |
|   Maintainer replied on your PR   project-a          [Open]  |
+------------------------------+-------------------------------+
| BEST ISSUES FOR YOU          | REPOSITORY UPDATES            |
|  Fix date parsing            |  project-a merged 4 PRs       |
|  project-b  Health 82        |  project-b new release        |
|  AI: disclose      [Study]   |  project-c rules changed      |
+------------------------------+-------------------------------+
| MY CONTRIBUTIONS   2 merged   1 in review   3 studying       |
+--------------------------------------------------------------+
```

Pages: Today, Projects, Project detail, Issue study, My contributions, Settings.

Settings holds skills and level, time zone, email address, followed repositories
and the AI budget. It must work well on a phone.

## 6. How it is built

- **Website:** Next.js and TypeScript, hosted on Vercel **(my call)**.
- **Database, login and secrets:** Supabase.
- **Agents:** Supabase Edge Functions, started by Supabase Cron.
- **AI:** Claude, through one shared module so the model can be changed in one place.
- **Email:** Resend **(my call)**. Its limits are to be confirmed during planning.
- **Voice typing:** Wispr Flow works in any text box, so it needs no integration.

### Flow

```
Cron -> job queue -> Scout / Policy / Watcher -> database -> dashboard
                                                          -> Reporter -> email
User picks an issue -> Policy label checked -> Coach -> Issue study page
```

Each job handles one repository, so it fits the 150-second limit and one failure
does not stop the rest. Failed jobs retry up to 3 times.

### Main tables

`profile`, `organizations`, `repositories`, `health_scores`, `ai_policies`,
`maintainers`, `activity_events`, `issues`, `studies`, `contributions`, `jobs`,
`agent_runs`, `ai_usage`

### Security and cost

- One allowed login. Every table uses row-level security.
- The GitHub token is read-only for public data, so the app cannot post.
- Keys stay on the server, never in the browser or the code repository.
- Text from GitHub and websites is untrusted. AI steps that read it have no tools
  and must return a fixed format, which is checked before saving.
- The AI has a monthly spending limit, starting at US$5 **(my call)**. At the limit,
  AI steps stop, and the app and plain emails keep working.

## 7. Errors the user should see

| Problem | What happens |
|---|---|
| GitHub limit reached | The job waits and resumes. Pages show when data was last updated. |
| GSoC data changed or missing | Last good copy is kept, with a warning. |
| Policy page cannot be read | Label becomes "Unclear". |
| An agent misses a run | Shown on Today and in the next email. |
| Supabase project is paused | No email arrives. A missing daily email is the sign to check. |

## 8. Testing

- Health score, skill matching and policy rules: unit tests with saved sample data.
- Policy: a set of about 20 real policies with known answers. Calling a restricted
  project "Allowed" fails the test run.
- Coach: tests proving that no draft can be produced under a restrictive label.
- Login: tests proving that another account cannot read any data.
- One full run on 3 real repositories before each phase is called done.

## 9. Build order

| Phase | Contains | Target |
|---|---|---|
| 1 | Login, settings, Scout, Policy, Watcher, Today page, daily email | Before Jan 18 |
| 2 | Coach, issue study page, contribution log | Before Feb 18, when organizations are announced |
| 3 | 2027 organization list, proposal checklist and deadlines, CV export | Before Mar 15, when applications open |

Each phase gets its own plan and is usable by itself. Contributing should start
during phase 1, not after the app is finished: contributions matter more to
selection than this app does.

The proposal checklist tracks required sections and deadlines. It does not write
the proposal.

## 10. Needed from the user before phase 1 runs

- Programming languages and experience level
- Accounts for Supabase, GitHub, Vercel, Resend and the Claude API
- Keys entered directly into the services' own secret settings, never into chat
- Confirmation of GSoC eligibility on Google's official rules page

## 11. Left to the builder

Visual style, exact table columns, job timing, prompts and component structure.
