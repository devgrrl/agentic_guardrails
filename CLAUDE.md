# CLAUDE.md

Electron + React + TypeScript slot machine, built as a coding challenge. Three reels,
100 starting credits, weighted RNG, tiered payouts, SQLite persistence, three themes.

## Source-of-truth hierarchy

When these conflict, higher wins:

1. Explicit task requirements from the user
2. Architectural invariants (`.claude/rules/architecture.md`)
3. Established domain behaviour (payouts, odds, balance arithmetic)
4. Tests and executable verification
5. Task-specific implementation decisions
6. Agent preference

Your preference is never sufficient reason to violate an invariant. If a task requires
breaking one, say so and stop — do not improvise around it.

## Architecture

The authoritative game engine runs in Electron's **main** process. The renderer is
presentation only.

```
src/main/game/     pure domain — no Electron, SQLite or React imports
src/main/ipc.ts    application boundary: validates IPC input, wires engine to database
src/main/persistence/  SQLite, split by responsibility (better-sqlite3)
src/preload/       contextBridge, exposes window.api
src/renderer/      React presentation
src/shared/types.ts   the contract every layer imports
```

Dependency direction: `renderer → preload/IPC → main → domain → persistence`.
Full rules in `.claude/rules/architecture.md`.

## Domain integrity

These modules own game behaviour. Nothing else may reimplement it:

| Concern | Owner |
| --- | --- |
| Spin outcomes, reel weights, bet multipliers | `src/main/game/config.ts` |
| Payout table, win evaluation | `src/main/game/rules.ts` |
| Balances, spin transaction, session state | `src/main/game/engine.ts` |
| Persistence semantics, leaderboard | `src/main/persistence/**` |
| Cross-layer contract | `src/shared/types.ts` |
| Machine shape: reels, rows, paylines, symbols, payouts | `src/main/game/configuration.ts` |

A machine is data. There is no branch on reel count anywhere: the challenge machine and
the five-reel one differ only in `configuration.ts` and `configurations/extended.ts`.
If a task tempts you to write `if (reelCount === 3)`, that is the signal to stop.

The renderer never decides an outcome. It requests a spin, receives the authoritative
result and state, and animates them. Specifically:

- React state must not become a second implementation of game mechanics.
- Animation and audio must never be a source of truth for outcomes.
- Do not re-derive state the engine already returned (balance, `canSpin`, bet).

A spin is a transaction: validate → generate → compute balance → persist → commit →
return. If persistence throws, no state changes.

## Game mechanics are protected

Changing the files in the table above changes what the machine pays or how often. A
PreToolUse hook flags every edit to them. That is not a prohibition — it exists so a
mechanics change is always deliberate and stated.

If you change them, you must: run `tests/game/`, run typecheck, give an explicit
behavioural summary, and confirm the RTP/probability assertions in
`tests/game/rules.test.ts` still hold. If a UI task appears to require changing them,
stop — it almost certainly does not.

## Type safety

- Strict TypeScript. No new `any` — a PreToolUse hook blocks it.
- No `@ts-ignore` or `@ts-nocheck`. Fix the type.
- Never weaken `tsconfig*.json` or the ESLint config to make an error go away.
- No unsafe widening or casting to silence the compiler.
- `unknown` is correct only at genuine untyped boundaries — thrown values, IPC payloads,
  `JSON.parse` output — and must be narrowed immediately. Everything downstream is
  concrete.

## Minimal change

**Make the smallest coherent change that completely satisfies the task.**

No unrelated refactoring, no drive-by renames, no reformatting files you did not
otherwise need to touch, no new dependencies without asking.

## Verification

Run verification. Never claim a check passed unless it actually ran.

```
node scripts/agent/verify.mjs      # agent-check, typecheck, tests, e2e, lint
node scripts/agent/check.mjs       # deterministic invariants only
```

Package scripts: `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run lint`,
`npm run build`. Tests are vitest; the e2e suite runs under Electron's Node because
better-sqlite3 is built against Electron's ABI.

Report `NOT RUN` when you skipped something. Never convert `NOT RUN` into `PASS`.
Use the `/verify` skill for the full procedure and `/review` before declaring done.

## Governance layer

`CLAUDE.md`, `.claude/**` and `scripts/agent/**` are the controls that constrain you.
Editing them during an ordinary application task is a high-impact change: justify it
explicitly in your final report. Never weaken a control to make a task pass.

## Uncertainty

If a task conflicts with an invariant, needs a high-impact interpretation, or would
change game behaviour when it appears not to be about game behaviour — stop and explain
the conflict. Do not silently pick an interpretation and continue.

## Environment

Windows. `yarn` installed the lockfile; `npm run` drives the scripts. Node is on PATH.
Git is initialised, so the diff-based checks are live: `scripts/agent/changed-files.mjs`
reports real changes and `check.mjs` raises its game-logic and governance advisories.
