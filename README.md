<div align="center">

# Contribution Agents

**Find an open-source project that fits you, know its AI rules, and hear when its maintainers reply.**

Four small agents do the daily reading for students and newcomers who want to make real contributions, starting with Google Summer of Code 2027. You write the code and talk to the maintainers yourself.

[![Checks](https://github.com/Stfs-sneha/contribution-agents/actions/workflows/checks.yml/badge.svg)](https://github.com/Stfs-sneha/contribution-agents/actions/workflows/checks.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[See the live page](https://contribution-agents.vercel.app) · [Run it](#run-it-on-your-computer) · [How it works](docs/architecture.md) · [Contribute](CONTRIBUTING.md)

<img src="docs/images/landing.png" alt="Landing page with a 3D field of blocks, one for each GSoC 2026 organization" width="800">

</div>

## Why

You want to contribute to open source, but before you write a line you have to answer:

- **Which project?** GSoC 2026 alone had 183 organizations.
- **Will anyone reply?** Some projects answer in a day. Some never do.
- **May I use AI?** The rules differ by project and are often buried. Only 1 of those 183 organizations filled in GSoC's own AI-policy link.
- **Did I miss something?** A reply to your pull request is easy to lose.

## What it does

| Agent | What you get |
|---|---|
| **Scout** | GSoC organizations matched to your skills, and a health score that shows its reasons |
| **Policy** | Each project's AI rule as one label, with the exact sentence and a link. If it isn't sure, it says "Unclear" |
| **Watcher** | New beginner issues, maintainer activity and replies to you, in the projects you follow |
| **Reporter** | One short email a day |

<img src="docs/images/today.png" alt="The Today page with replies waiting, suggested issues and project updates" width="800">

<sub>Your private dashboard, shown with sample data.</sub>

**It never posts, comments, opens pull requests or applies for you.** Its GitHub access is read-only.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer (22, 24 or 26) and [Docker](https://www.docker.com/products/docker-desktop/), running.

```bash
git clone https://github.com/Stfs-sneha/contribution-agents.git
cd contribution-agents
npm install
npx supabase start --exclude edge-runtime
npm run setup:local -- you@example.com your-local-password
npm run dev
```

Open http://localhost:3100/login and sign in with that email and password. They only exist on your computer.

This gives you the website and an empty database. The agents run online: [put your own copy online](docs/deploy.md) to use them. To stop the local database, run `npx supabase stop`.

## Status

This is an early version. It is honest about what is and isn't proven:

| | |
|---|---|
| Works | Scout, Policy, Watcher, Reporter, the dashboard and the landing page |
| Tested | More than 280 automatic tests: scoring rules, database access and the website |
| Not measured yet | How often the AI labels 20 known policies correctly. The test exists (`npm run eval:policy -- --paid`) but has not been run |
| One owner per copy | Each copy serves one person. The [waitlist](https://contribution-agents.vercel.app/#waitlist) is for a version open to more people |

### Next

- **Coach:** explains an issue you pick, points to the files to read, and suggests questions for the maintainers. It will follow the project's AI rule.
- **Contribution log:** your merged work, ready for a CV.
- **GSoC 2027:** the new organization list and a proposal checklist. It won't write the proposal.

## Built with

Next.js, TypeScript, Supabase (Postgres and Edge Functions), Claude, Three.js and Resend. [How it works](docs/architecture.md) covers the job queue, scoring and safety rules.

## Help out

- **Know a project's AI rule?** [Send a correction](https://github.com/Stfs-sneha/contribution-agents/issues/new/choose). It's a good first contribution.
- **Tried it?** Tell us where you got stuck.
- **Want to code?** Start with [CONTRIBUTING.md](CONTRIBUTING.md).
- **Found a security problem?** Report it [privately](SECURITY.md).

If you know someone choosing a first project, send them this page.

## License

[MIT](LICENSE). Independent project, not run or endorsed by Google. Organization data comes from the public GSoC lists.
