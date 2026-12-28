# AGENTS.md

Four people build this game, and each of them works with coding agents.
This file is the shared contract for every agent and every person.
`CLAUDE.md` only points here.

We work domain-driven, in the style of Matt Pocock's engineering skills: a
glossary per bounded context, short ADRs, deep modules, and test-driven
vertical slices.

## Start of every session

1. Read `README.md`, `GLOSSARY-MAP.md`, and the `GLOSSARY.md` of every
   context you will touch.
2. Read the ADRs in `docs/adr/` that touch your area, and `docs/rules.md`
   if you touch the Rules context.
3. Run `git fetch` and read your issue, including its comments.

## Agent skills

We use [Matt Pocock's skills](https://github.com/mattpocock/skills). In
Claude Code, install them once with
`/plugin install mattpocock-skills@claude-plugins-official`. Other agents can
read the same `SKILL.md` files from that repo.

### Issue tracker

GitHub Issues in this repo, through the `gh` CLI. See
`docs/agents/issue-tracker.md`.

### Triage labels

The five default roles: `needs-triage`, `needs-info`, `ready-for-agent`,
`ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Multi-context: Rules, Rooms, Board. See `docs/agents/domain.md`.

### The skills we lean on

- `tdd`: every rule and behaviour starts as a failing test, one vertical
  slice at a time.
- `domain-modeling`: when a new concept appears, sharpen it and add it to the
  right glossary in the same pull request.
- `codebase-design`: design deep modules. Small interface, lots behind it.
- `pr`: the shape of every pull request body.
- `code-review`: review a teammate's pull request on Standards and Spec.
- `to-tickets`: split a plan into issues with real blocking links.

## Domain rules

- **Speak the context's language.** Types, functions, files, tests, and
  issue titles use the glossary words of the context they live in. Never a
  word from its `_Avoid_` list. Names in code may use the short forms Card and
  Ticket. Nobody renames a shared type inside an issue's pull request.
- **Contexts meet only at the seams** in `GLOSSARY-MAP.md`. Rooms calls the
  Rules interface. Board renders a Player view and sends Actions. Nothing
  else crosses.
- **Rules is pure** (ADR-0001). No I/O, no clock, no `Math.random`, no DOM,
  no network in `packages/engine`. Randomness comes only from the Seed in
  the Game state.
- **The server decides** (ADR-0001). A client never decides an outcome, and
  hidden information leaves the server only in its owner's Player view.
- **Deep modules.** Each context exposes a small interface and hides the
  rest. The Rules interface is `setup`, `apply`, `view`, `legalActions`, and
  `score`. Per-Action files inside the engine are implementation.
- **Test through the interface.** Tests call the same interface that callers
  use. A test that reaches past it means the module has the wrong shape. A pure
  helper with its own contract, such as the random generator, may have its own
  test.
- **Every rule has a test.** A rule change without a test does not merge. Rooms
  and Board never copy a rule.
- **Maps are data.** A Map is a JSON file that the Map validator accepts. No
  Map-specific code.
- **Our own game** (ADR-0003). Nothing from any existing commercial board
  game. Every asset is our own or CC0, listed in `ASSETS.md`.

## The workflow

- **A task is a GitHub issue.** Assign yourself to claim it. If somebody else
  is assigned, do not start. An issue with an open blocker (GitHub's native
  "blocked by" link) is not ready.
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
- **The pull request body** follows the `pr` skill: what changed and why, the
  evidence that it works (the command and its result), what you did not test,
  and how risky the merge is.
- Work outside your issue goes into a new issue, not into the pull request.

## Code style

- TypeScript in strict mode, ES modules, Node 24.
- English for code, comments, commits, and docs.
- Commit messages: an imperative subject under 70 characters, and a body that
  says why. Keep the agent's co-author trailer when an agent wrote the code.

## Map of the repo

| Path | What |
|------|------|
| `GLOSSARY-MAP.md` | The three contexts and their seams |
| `packages/engine` | Rules context: the pure engine, and its `GLOSSARY.md` |
| `packages/maps` | Rules context: Map data and the Map validator. Design notes and balance numbers in its `DESIGN.md` |
| `apps/server` | Rooms context: the Room server on Cloudflare (see `apps/server/PROTOCOL.md`), and its `GLOSSARY.md` |
| `apps/client` | Board context: the front page, Lobby, 3D table, Tutorial and end screen, and its `GLOSSARY.md`. `sandbox.html` shows the real table on a local Game, with no server (development only) |
| `art` | The Blender scripts that make every 3D model. Read `art/README.md` first |
| `docs/adr/` | Decisions that are hard to reverse, one short file each |
| `docs/rules.md` | The rules of v1 in our own words |
| `docs/architecture.md` | How the contexts fit together at runtime |
| `docs/roadmap.md` | The v1 scope and the milestones |
| `docs/agents/` | How agents use the issue tracker, labels, and domain docs |

## Where things go

- A word for a concept: the right context's `GLOSSARY.md`. Nothing else
  goes in a glossary: no implementation, no rationale.
- A decision that is hard to reverse, surprising, and a real trade-off: a new
  ADR in `docs/adr/`. Anything less does not need one.
- A rule of the game: `docs/rules.md`.
- Scope and order of work: `docs/roadmap.md` and the issues.
- A task: a GitHub issue.
