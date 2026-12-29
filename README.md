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

The design and plan are in `docs/superpowers/`.
