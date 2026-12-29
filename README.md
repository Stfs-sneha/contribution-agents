# Contribution Agents

Finds open-source projects that match your skills, reads their AI rules, watches their maintainers and emails you once a day. It never posts, comments or opens pull requests.

## Run it on this computer

Needs Node.js and Docker Desktop.

1. `npm install`
2. `npx supabase start --exclude edge-runtime`
3. Copy `.env.example` to `.env.local` and fill in the two values that `npx supabase status` prints.
4. `npm run dev`, then open http://localhost:3100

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
   | `GITHUB_TOKEN` | GitHub: a fine-grained token, public repositories only, read-only |
   | `ANTHROPIC_API_KEY` | Claude Console. Also set a US$5 monthly limit there |
   | `RESEND_API_KEY` | Resend |
   | `EMAIL_FROM` | Optional: your own verified address in Resend. Without a domain, Resend sends only to your own Resend address |

5. **Vercel:** import the project and add the two values from `.env.example`. Nothing else belongs there.
6. Sign in to the website and add your skills in Settings.
7. Start the schedule: under Vault, add `project_url` (`https://<reference>.supabase.co`) and `secret_key` (a secret API key of the project). The agents now run every 5 minutes. Removing either entry stops them.

The design and plan are in `docs/superpowers/`.
