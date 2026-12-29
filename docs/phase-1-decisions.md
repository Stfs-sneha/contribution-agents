# Phase 1: decisions and open points

Decisions taken while building, in order. Each line gives the decision, the reason, and what it costs if it is wrong.

- Setup: repo-local placeholder git identity — no git name/email is set on this PC and the user's email is private — commits show a placeholder author until changed
- Setup: work on a branch in this folder, no separate worktree — new repo, nobody else working here, only 7.8 GB free — no isolation from the user's own edits
- Task 1: app runs on port 3100 — port 3000 is used by another project's container on this PC — none
- Task 1: unused Supabase services (studio, storage, realtime, analytics, mail) are off locally — under 10 GB free and the app does not use them — no local Studio screen
- Task 1: config file is supabase/config.jsonc, not config.toml — the installed CLI 3.8.0 creates that — none
- Task 1: @types/node raised to ^26 — vitest 5 rejects ^20 — none
- Task 1: job payload key is repositoryId; owner may also set followed when adding a manual repository — plan names neither — later tasks must use the same key
- Task 1: cacheComponents/partialPrefetching turned off — every page is private and per-request — slightly slower page changes
- Task 1: no src/lib/supabase/client.ts — login and edits use server actions, so no browser client is needed — add it if a page ever needs one
- Task 1: browser tests use the installed Edge, not a downloaded browser — saves disk space — Chromium-family only
- Task 1-2: browser tests run on a finished build — dev-mode compiling made them time out (276s to 75s) — needs a build before each run
- Task 2: the tick function is tested in Node with the same package, not in Supabase's local runner — its image does not fit on the disk — a Deno-only problem would first show at the test deployment in task 9
- Task 3: "may merge outside GitHub" applies when nothing was merged and more than half of 13 weeks were active — plan gives one example only — a quiet project of that kind gets a low score
- Task 4: reply times are measured only on pull requests from outsiders, and a merge by someone else counts as a reply — a maintainer's own work says nothing about how newcomers are treated — scores differ slightly from a count of all pull requests
- Task 4: only organizations with a match above 0 are expanded; ties prefer the newest GSoC year — no skills set means nothing to expand — carry to task 8: changing skills must queue sync_orgs
- Task 4: Scout no longer writes repositories.last_checked_at — Watcher uses it as its starting point, so Scout's writes would hide activity — none
- Task 5: sources that never mention AI terms are not sent to the AI — saves cost; the result is "unclear", the safe side — an unusual wording ("automated tools") stays unclear
- Task 5: classifyPolicy/summarizeDay return null for an unusable answer and messages.create is used instead of parse() — usage must be saved even then, and a failed answer must be retried — none
- Task 5: no fallback model — a refusal safely becomes "unclear" and keeps the budget sum simple — a few more unclear labels
- Task 5: handlers may return a short note that tick stores with the run — needed for "AI limit reached" and "Busy repository" — none
- Task 5: file names match in any letter case and .md/.rst/.txt/.adoc — many projects use contributing.md — none
- Task 6: maintainers already saved stay maintainers — a busy project's sample covers only a few days — someone who left may stay listed
- Task 6: releases count whoever publishes them; "labelled" events only for newcomer labels — releases are often published by a bot, and other labels are noise — none
- Task 6: every run also reads currently open newcomer issues — looking back 7 days alone would miss older open ones — one more small query
- Task 6: an issue that loses its newcomer label is stored as not open — keeps it out of suggestions — it may still be open on GitHub
- Task 7: "since the last email" uses when an event was found, not when it happened — an event at 6:00 found the next morning would otherwise never be reported — none
- Task 7: the model name is a constant in ai.ts, not a CLAUDE_MODEL secret — prices sit next to it and must change together — changing the model needs a deployment
- Task 7: Watcher is only expected to run when something is followed, and Reporter only after its first email — avoids false alarms — none
- Task 7: no AI summary on a day without replies or updates — nothing to summarise — none
- Task 8: changing skills queues sync_orgs through a database trigger (migration 0003) — the owner may not queue it directly — none
- Task 8: the time zone is checked by trying it, not against Intl.supportedValuesOf — that list has "Asia/Calcutta" but not the default "Asia/Kolkata" — none
- Task 8: Today shows the last 7 days of updates; the email shows only what is new since the last one — a dashboard should not go blank after each email — none
- Task 8: access is checked again in getProfile, not only in the layout — pages may load before the layout decides — none
- Task 5: the evaluation keeps links, labels and a few proof words, not copies of the pages — the texts belong to others — a changed page must be relabelled by hand
- Task 5: Jenkins is a "no rule" case — no AI rule was found on its contributor page — one label to correct
- Task 5: npm run eval:policy is free by default and pays only with --paid — nobody spends by accident — none
- Task 9: the schedule is migration 0004, sends the key in the apikey header, and does nothing until both Vault entries exist — local databases stay quiet — none
- Final: the reviewer runs on Opus, not Fable — Fable needs paid usage credits the user has not approved — a slightly less thorough review
- Final: "Preparing for GSoC 2027" means an ideas page for 2027 exists, never that Google accepted the organization — an early sign helps before 18 February — a page may be an unfinished draft
- Final: your requests run before daily work, and Scout's long list runs last — with 10 jobs a run the first day would otherwise block you — none
- Final: the 20 expected labels are confirmed by the user on 2026-12-29

Changed after the final review: the Task 3 rule about merging outside GitHub and the Task 5 rule about sources that never mention AI are now stricter, and the Task 1 key `repositoryId` is unchanged.

## Smaller points left for later

- If Resend sends an email but its answer is lost, the retry is refused and that day counts as failed. The next email repeats the items. No email is sent twice.
- In very busy projects (over 150 changed issues a day), a closed issue can stay suggested until it changes again.
- When the AI limit is reached, an old AI rule stays visible with only a general warning, even if the page changed.
- GitHub's hourly limit is recognised by one error word. Another word would use up the three tries of a job.
- Members who hide their membership of an organization look like outsiders, so some maintainers and replies can be missed.
- The check that policy links are public looks at the name, not at the address it leads to.
- Skills saved while Scout is already refreshing are used the next day.
- On the first day, Scout needs about an hour or more for its long list.

## Landing page

- Signed-out visitors see `/welcome` at the address `/` (rewritten in `src/proxy.ts`). All other pages still send them to `/login`.
- The 3D field shows 183 blocks: one per GSoC 2026 organization, and in the last part one per day from 29 October 2026 to results day, 29 April 2027. `src/app/welcome/orgs.json` is a fixed copy of the public list.
- In the Policy and Watcher parts the colors and heights only explain the idea. They are not real results for real organizations, so names are not shown there.
- Without 3D support the field is drawn flat. With reduced motion nothing moves.

## Waitlist

- The form on the landing page stores an email, a main skill and the time of joining in `public.waitlist` (migration 0006). App sign-ups stay closed.
- Visitors can only call `join_waitlist`. Nobody can read the list with a public key, signed in or not. The owner reads it in the Supabase dashboard, under Table Editor.
- Joining twice gives the same answer, so the form does not tell who is on the list.
- Spam protection: a hidden field, a limit of 300 new entries an hour and 20,000 in total. Addresses are not confirmed by email, so some may be mistyped or belong to someone else.
- The skills are in `src/app/welcome/skills.ts` and in the table's check. Change both together.
