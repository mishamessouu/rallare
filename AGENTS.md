# AGENTS.md

Four people build this game, and each of them works with coding agents.
This file is the shared contract for every agent and every person.
`CLAUDE.md` only points here.

## Start of every session

1. Read `README.md`, `CONTEXT.md`, `docs/rules.md`, `docs/architecture.md`,
   and `docs/decisions.md`.
2. Run `git fetch` and read the issue you work on, including its comments.
3. Use the words in `CONTEXT.md`. If a concept has no word there, add the word
   to `CONTEXT.md` in the same pull request.

## The workflow

- **A task is a GitHub issue.** Assign yourself to claim it. If somebody else
  is assigned, do not start. Pick another issue or comment on that one.
- **One branch and one pull request for each issue.** Branch name:
  `<your-github-name>/<issue-number>-<short-slug>`. Put `Closes #N` in the
  pull request body.
- **Small pull requests.** If a task grows past about 400 changed lines,
  split it and open a new issue for the rest.
- **Another person approves** every pull request before it goes into `main`.
  Nobody merges their own pull request. `main` is protected.
- **Never force-push** `main` or a branch that somebody else works on.
- **Run the checks before you push:** `npm test` and `npm run typecheck`.
  CI runs the same checks, and a red pull request does not merge.
- **The pull request body says** what changed, why, how you tested it (the
  command and its result), and what you did not test.
- If you find work outside your issue, open a new issue. Do not grow the
  pull request.

## Invariants

A change that breaks one of these needs a new row in `docs/decisions.md`
first, agreed in a pull request, not a workaround.

- **The engine is pure.** `packages/engine` has no I/O, no clock, no
  `Math.random`, no DOM, and no network. All randomness comes from the seeded
  random generator in the game state. The same seed and the same actions
  always give the same game.
- **The server decides.** The server runs the engine and holds the true game
  state. A client sends actions and draws what the server tells it. A client
  never decides an outcome.
- **Hidden information stays hidden.** A player's hand and destination
  tickets leave the server only in that player's own view.
- **The engine is the only home of the rules.** The server, the client, and
  the bots call the engine. They never copy a rule.
- **Every rule has a test.** A rule change without a test does not merge.
- **Our own game.** No names, text, art, maps, or other assets from any
  existing commercial board game. Every asset is our own or CC0, listed in
  `ASSETS.md` with its source and license.
- **Maps are data.** A map is a JSON file that the map validator accepts.
  No map-specific code.

## Code style

- TypeScript in strict mode, ES modules, Node 24.
- English for code, comments, commits, and docs.
- Short functions with names from `CONTEXT.md`.
- Commit messages: an imperative subject under 70 characters, and a body that
  says why.
- If an agent wrote the code, keep the agent's co-author trailer in the
  commit.

## Map of the repo

| Path | What |
|------|------|
| `packages/engine` | The rules engine: pure TypeScript, deterministic |
| `packages/maps` | Map data and the map validator (to be made, see issues) |
| `packages/bots` | Bots that play through the engine (to be made) |
| `apps/server` | The room server on Cloudflare (to be made) |
| `apps/client` | The 3D browser client (waits for the look decision) |
| `docs/` | Rules, architecture, decisions, roadmap |

## Where things go

- A rule of the game: `docs/rules.md`.
- A decision and its reason: `docs/decisions.md`.
- A word for a concept: `CONTEXT.md`.
- Structure and protocols: `docs/architecture.md`.
- A task: a GitHub issue.
