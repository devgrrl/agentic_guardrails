---
name: review
description: Review the current change before declaring it done — architecture, type safety, scope creep, game-mechanics integrity, tests, security, dependencies and verification claims. Reviews the diff, not the whole repository.
allowed-tools: Bash, Read, Grep, Glob
---

Review **the current change**, not the repository. Start from the diff and only open
files it touches.

```
node scripts/agent/changed-files.mjs
git diff
```

Without git, review the files you edited this session.

## What to look for

**Architecture** — Does anything cross a boundary in `.claude/rules/architecture.md`?
Renderer reaching Electron, Node or SQLite. Domain importing React, Electron or the
database. New logic in a component that belongs in the engine. A new abstraction where
the existing structure already had a place for the code.

**Type safety** — New `any`, `@ts-ignore`, casts that assert rather than prove, `unknown`
spread past the boundary where it belongs, or a loosened `tsconfig`/ESLint rule.

**Scope creep** — Files changed that the task did not require. Renames, reformatting and
refactoring bundled into an unrelated task. Every changed file should be explainable in
one sentence tied to the request.

**Game-mechanics integrity** — Did `src/main/game/**`, `src/main/persistence/**` or
`src/shared/types.ts` change? If the task was about UI, audio or animation, that is a
red flag. Check payouts, weights, bet multipliers, balance arithmetic, spin-state
transitions and persistence semantics specifically.

**Test quality** — Were tests changed to match the implementation instead of the
implementation fixed to match behaviour? Loosened assertions, deleted cases, `.skip`,
widened tolerances, an RTP figure edited to make a test pass. New behaviour should come
with a test that fails without it.

**Security** — Anything weakening `sandbox`, `contextIsolation` or the sender guard.
Unvalidated IPC input reaching the domain. Secrets or absolute personal paths committed.
SQL built by string concatenation instead of a prepared statement.

**Dependencies** — Any `package.json` change. Is the package necessary, or does the
repository already do this? Is it in the right section?

**User-visible regressions** — Layout, text clipping, focus handling, keyboard access,
reduced-motion support, audio behaviour. Would a screenshot need regenerating?

**Verification claims** — Compare what was reported against what actually ran. A claim of
PASS with no corresponding command is the finding.

## Output

For each finding: file and line, what is wrong, why it matters, and the fix.

End with exactly one of:

```
REVIEW: PASS
```

```
REVIEW: CHANGES REQUIRED
```

Do not soften a real finding to reach PASS, and do not manufacture findings to look
thorough. If the change is clean, say so.
