# Put your own copy online

One copy serves one person: you. The free plans of Supabase, Vercel and Resend are enough to start. Claude costs money, and the app stops its AI steps at a monthly limit you set (US$5 to begin with).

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

5. **Website:** put it on Vercel from this folder.
   - `npx vercel login`
   - `npx vercel link` and accept the suggested answers
   - On vercel.com, open the project's Settings, then Environment Variables, and add the two names from `.env.example` with your online project's values. Nothing else belongs there.
   - `npx vercel --prod` shows the website's address
6. Sign in to the website. In Settings, add your skills, your GitHub username and your email. Without your own domain in Resend, the email must be the address of your Resend account.
7. Start the schedule: in Supabase, under Vault, add these two entries. The agents then run every 5 minutes. Removing either entry stops them.
   - `project_url`: `https://<reference>.supabase.co`
   - `secret_key`: the secret API key **named `default`**. Keys with another name are refused.
8. After 10 minutes, open Edge Functions, then `tick`, then its logs. Every call should answer 200 and use less than 2 seconds of CPU time.

## Before you share your copy

The landing page still carries this project's name, address and waitlist wording. Change them in `src/app/welcome/page.tsx` and `src/app/welcome/waitlist.tsx`, or delete `src/app/welcome/` and the rewrite in `src/proxy.ts` if you don't need a public page.

## Update your copy

1. Get the new code and run `npm install`.
2. `npx supabase db push`
3. `npx supabase functions deploy tick`
4. `npx vercel --prod`

## Stop or remove it

Remove the `project_url` or `secret_key` entry from the Vault to stop the agents. To remove everything, delete the Supabase and Vercel projects, then revoke the GitHub, Claude and Resend keys.
