# Domain Docs

How the engineering skills (and every agent) consume this repo's domain
documentation. This repo is **multi-context**.

## Before exploring, read these

- **`GLOSSARY-MAP.md`** at the repo root. It points at one `GLOSSARY.md` per
  context: Rules (`packages/engine/GLOSSARY.md`), Rooms
  (`apps/server/GLOSSARY.md`), and Board (`apps/client/GLOSSARY.md`). Read
  each one relevant to the topic.
- **`docs/adr/`**: system-wide decisions. Read the ADRs that touch the area
  you are about to work in. A context may also get its own
  `<context folder>/docs/adr/` for decisions that only matter there.

## File structure

```
/
├── GLOSSARY-MAP.md
├── docs/adr/                         ← system-wide decisions
├── packages/engine/GLOSSARY.md       ← Rules (maps and bots use it too)
├── apps/server/GLOSSARY.md           ← Rooms
└── apps/client/GLOSSARY.md           ← Board
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a type, a
function, a test name, a commit), use the term as defined in that context's
`GLOSSARY.md`. Do not drift to words listed under `_Avoid_`.

Use the word of the context you are in. Code in `apps/server` says Seat;
code in `packages/engine` says Player. Translate only at the seams that
`GLOSSARY-MAP.md` lists.

If the concept you need is not in the glossary yet, that is a signal: either
you are inventing language the project does not use (reconsider) or there is
a real gap. Add the term to the right `GLOSSARY.md` in the same pull request
(see the `domain-modeling` skill), and say so in the pull request body.

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than
silently overriding:

> _Contradicts ADR-0001 (one pure Rules engine), but worth reopening because…_

A change that breaks an ADR needs a new ADR that supersedes it, agreed in a
pull request.
