---
name: verify
description: Run full repository verification before claiming a task is complete — changed files, compliance check, typecheck, tests, lint, build, and diff inspection. Use before reporting any task done.
allowed-tools: Bash, Read, Grep, Glob
---

Verify the repository. Report only what actually ran.

## 1. See what changed

```
node scripts/agent/changed-files.mjs
```

This repository is under git, so it reports real changes. If it ever reports
NOT AVAILABLE, say so in your report rather than substituting a guess about what you
changed.

## 2. Deterministic compliance

```
node scripts/agent/check.mjs
```

Non-zero exit is a hard failure: `any` in a type position, a `@ts-*` suppression, or an
architecture boundary violation. Fix it — do not work around it.

Advisories are not failures, but each one requires a statement in your report:

- `game-logic-changed` → go to step 5.
- `governance-changed` → name the files and justify them.
- `dependencies-changed` → justify the dependency.

## 3. Everything else

```
node scripts/agent/verify.mjs
```

Runs agent-check, typecheck, tests, e2e and lint. Add `--build` when the change could
affect packaging (main/preload entry points, `electron.vite.config.ts`,
`electron-builder.yml`, dependencies). The build is slow; skip it for renderer-only work
and report it as NOT RUN.

## 4. Targeted tests

If you changed domain code, also run the relevant suite directly and read the output:

```
npx vitest run tests/game/rules.test.ts   # the economy
npx vitest run tests/renderer             # component behaviour
npm run test:e2e                          # IPC -> engine -> SQLite
```

## 5. Extra steps when game mechanics changed

Only when `src/main/game/**`, `src/main/persistence/**` or `src/shared/types.ts` changed:

- Run `tests/game/` and `tests/integration/`.
- State plainly what behaviour changed, and what did not.
- Confirm the RTP, hit-frequency and jackpot-odds assertions in
  `tests/game/rules.test.ts` still reflect intent. If you changed those numbers, say
  which and why.

## 6. Read the diff

```
git status --short
git diff --stat
git diff
```

Look for files you did not mean to touch, debugging leftovers, and formatting churn.

## Reporting

State each step's real outcome:

```
agent-check: PASS
typecheck:   PASS
tests:       PASS
e2e:         PASS
lint:        PASS
build:       NOT RUN (renderer-only change)
```

Never write PASS for a command you did not run, and never turn NOT RUN or NOT AVAILABLE
into PASS. If something failed, show the output. A partial verification honestly
reported is worth more than a clean summary that is not true.
