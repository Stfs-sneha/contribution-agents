# Contribution Agents

Finds open-source projects that match your skills, reads their AI rules, watches their maintainers and emails you once a day. It never posts, comments or opens pull requests.

## Run it on this computer

Needs Node.js and Docker Desktop.

1. `npm install`
2. `npx supabase start --exclude edge-runtime`
3. Copy `.env.example` to `.env.local` and fill in the two values that `npx supabase status` prints.
4. Create your local login: in `supabase/config.jsonc` set `studio.enabled` to `true`, restart with `npx supabase stop` and step 2, open http://127.0.0.1:54323, add a user under Authentication, then run this in the SQL editor:
   `insert into public.profile (user_id, email) select id, email from auth.users;`
5. `npm run dev`, then open http://localhost:3100

## Check it

| Command | What it checks |
|---|---|
| `npm test` | Rules and scoring |
| `npm run test:db` | Who can read and change the data (empties the local database first) |
| `npm run test:e2e` | The website in Edge (empties the local database first) |
| `npm run typecheck` and `npm run lint` | The code itself |
| `npm run eval:policy` | Whether 20 real AI policies can still be read. Free |
| `npm run eval:policy -- --paid` | Whether the AI labels them correctly. Costs up to US$1 and needs `ANTHROPIC_API_KEY` in `.env.local` |

## Put it online

Enter every key yourself on the service's own site. Never put one in a file that is committed, or in a chat.

1. **Supabase:** create a project. Under Authentication, turn off new sign-ups, then add one user: you.
2. Connect this folder and send the database and the agents:
   - `npx supabase login`
   - `npx supabase link --project-ref <your project's reference>`
   - `npx supabase db push`
   - `npx supabase functions deploy tick`
3. In the Supabase SQL editor, make your user the owner:
   `insert into public.profile (user_id, email) select id, email from auth.users;`
4. Under Edge Functions, add these secrets:

   | Name | Where it comes from |
   |---|---|
   | `GITHUB_TOKEN` | GitHub: a fine-grained token, public repositories only, read-only. Choose an end date after 29 April 2027, when GSoC results come out |
   | `ANTHROPIC_API_KEY` | Claude Console. Also set a US$5 monthly limit there |
   | `RESEND_API_KEY` | Resend |
   | `EMAIL_FROM` | Optional: a sender on your own domain, verified in Resend |

5. **Website:** put it on Vercel from this folder. No GitHub repository is needed.
   - `npx vercel login`
   - `npx vercel link` and accept the suggested answers
   - On vercel.com, open the project's Settings, then Environment Variables, and add the two names from `.env.example` with your online project's values. Nothing else belongs there.
   - `npx vercel --prod` shows the website's address
6. Sign in to the website. In Settings, add your skills, your GitHub username and your email. Without your own domain in Resend, the email must be the address of your Resend account.
7. Start the schedule: in Supabase, under Vault, add these two entries. The agents then run every 5 minutes. Removing either entry stops them.
   - `project_url`: `https://<reference>.supabase.co`
   - `secret_key`: the secret API key **named `default`**. Keys with another name are refused.
8. After 10 minutes, open Edge Functions, then `tick`, then its logs. Every call should answer 200 and use less than 2 seconds of CPU time.

The design and plan are in `docs/superpowers/`.
