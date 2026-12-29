# Contributing

Thanks for helping. First contributions are welcome, and questions count as help too.

## Good places to start

- **Correct an AI rule.** The 20 checked policies are in `tests/evals/policies.ts`. If a project changed its rules, or we read them wrongly, send the link and the sentence.
- **Report something confusing** in the setup steps. Say which step and what you saw.
- **Fix a small point** from "Smaller points left for later" in [docs/phase-1-decisions.md](docs/phase-1-decisions.md).

For anything larger, open an issue first so we can agree on it before you spend your time.

## Make a change

1. Fork the repository, clone your fork and create a branch.
2. Follow "Run it on your computer" in the [README](README.md).
3. Add or change a test that fails without your change.
4. Run the checks:

   ```bash
   npm run lint
   npm run typecheck
   npm test
   ```

   If you changed the database, also run `npm run test:db`. If you changed a page, run `npm run test:e2e`, which needs Microsoft Edge. **Both empty the local database first.**
5. Open a pull request. Say what changed, why, and how you checked it.

This project uses a recent Next.js version. Its guides are in `node_modules/next/dist/docs/` after `npm install`.

## Using AI

AI help is allowed if you disclose it. Say in the pull request what you used it for. You must understand every line and be able to explain it. Please write issues, replies and pull request descriptions yourself.

## What we won't accept

- Anything that posts, comments, opens pull requests or applies on someone's behalf.
- Tracking people outside the projects a user follows, or guessing about their private lives.
- Promises that the app gets anyone into Google Summer of Code.

## Behaviour

Be kind and assume good intent. Criticise code, not people. Harassment, insults and publishing someone's private details are not accepted, and maintainers may remove such comments or block the account.

By contributing, you agree that your work is released under the [MIT License](LICENSE).
