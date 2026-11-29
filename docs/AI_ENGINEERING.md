# AI engineering: how this repository governs a coding agent

This repository was built with AI assistance. The governance layer exists so that
assistance stays inside explicit engineering boundaries — the agent keeps useful
autonomy, but the things that must not silently change are protected by mechanisms that
do not depend on the model behaving well.

## The control model

Each control has one primary responsibility. A rule is stated once, in the layer that can
actually enforce it.

```
CLAUDE.md            persistent project context — what is always true here
      ▼
.claude/rules/       detailed architectural contract — loaded when relevant
      ▼
Skills               reusable procedures — /verify, /review
      ▼
Permissions          capability boundaries — what the agent may do at all
      ▼
Hooks                deterministic enforcement — runs whatever the model intends
      ▼
scripts/agent/       repository-specific verification — the checkable invariants
      ▼
Reviewer subagent    independent adversarial review of the diff
      ▼
git diff             human accountability
```

The ordering matters. Instructions are advisory: the model can misread, forget under
context pressure, or rationalise around them. Hooks and permissions are not advisory.
Anything whose violation would be expensive belongs below the instruction line.

### Why each mechanism was chosen

| Concern                  | Mechanism                                        | Why not something else                                               |
| ------------------------ | ------------------------------------------------ | -------------------------------------------------------------------- |
| Destructive commands     | PreToolUse hook + deny rules                     | Judgement is unreliable; the cost is unrecoverable                   |
| New `any` / `@ts-ignore` | PreToolUse hook (TS AST)                         | Mechanically decidable, so decide it mechanically                    |
| Architecture boundaries  | AST import check, run by hook and by `check.mjs` | A regex over imports is fragile; the TS parser is exact              |
| Game-mechanics edits     | Hook advisory, not a block                       | Legitimate changes exist; the goal is that they are never accidental |
| Governance edits         | Hook advisory + `ask` permission                 | Maintenance is legitimate; silent self-weakening is not              |
| Scope, judgement, taste  | `CLAUDE.md`, rules, reviewer                     | Not mechanically decidable — this is what a model is for             |
| "Did it actually pass?"  | `verify.mjs` + Stop hook                         | A summary is not evidence; a command's exit code is                  |

The dividing line: **use hooks where a deterministic check is better than an
instruction, and instructions where judgement is genuinely required.** Trying to enforce
taste with a hook produces false positives that get disabled; trying to enforce
`rm -rf` with a prompt produces one bad day.

## Deterministic checks

`scripts/agent/check.mjs` parses every TypeScript file with the TypeScript compiler
rather than matching text. This matters more than it sounds:

- `any` is reported only as an `AnyKeyword` **in a type position**. The word in a comment,
  in a string literal, or inside an identifier like `company` is not a finding. A regex
  cannot tell the difference, and one that tries produces false positives until someone
  turns it off.
- `@ts-ignore` is found by scanning comment ranges, not lines, so a matching string
  literal is not mistaken for a directive.
- Imports are read from the AST, including dynamic `import()` and `require()`, and
  relative specifiers are resolved to repository paths before being judged.

The boundaries in `scripts/agent/policy.mjs` were derived by reading the code, not from a
generic layering template. Only boundaries this repository actually honours are enforced.

## Advisory versus blocking

One thing blocks outright: new type-system degradation. Destructive commands stop for
human approval, and everything
else reports.

That split is deliberate. A control that blocks legitimate work gets bypassed, and a
bypassed control protects nothing. Editing `src/main/game/rules.ts` is a completely
normal thing to do — the payout table lives there. What must not happen is editing it
_by accident_, while doing something else, without saying so. An advisory that forces a
statement handles that; a block would just be wrong.

## Observed behaviour as an engineering input

`docs/screenshots/` holds 21 states captured from the real renderer in headless Chrome,
and `scripts/screenshot-harness/` can regenerate them. The harness imports the real
`src/main/game/` domain, so every payout, odds figure and paytable value shown is the
shipped math; only SQLite persistence is mocked.

The framework treats this as **evidence of behaviour and regression risk, not
verification**. A screenshot shows what the UI did once, at one viewport, under one
forced outcome. It is genuinely useful for catching what tests do not — clipped text, a
broken layout, a control that vanished — and it is how several real defects in this
repository were found. It proves nothing about correctness.

Correctness claims come from the test suites, which are split by what they can actually
prove: `tests/game/` (115 tests — enumerates all 216 spin outcomes and asserts RTP, hit
frequency and jackpot odds against the shipped rule table), `tests/renderer/` (17, jsdom —
that the UI displays the engine's outcome rather than deriving one), `tests/agent/` (109 —
the guardrails themselves) and `tests/integration/` (9 — real IPC into real SQLite). Where behaviour was
measured rather than asserted — audio levels, for instance — it was measured by rendering
the shipped synth into an `OfflineAudioContext` and checking numbers, not by listening
and saying it sounded fine.

Do not present playtesting or screenshots as proof. Present them as observation.

## Working with this framework

```
node scripts/agent/verify.mjs      # full verification
node scripts/agent/check.mjs       # invariants only, fast
node scripts/agent/changed-files.mjs
```

Skills: `/verify` before claiming done, `/review` to self-review the diff. The
`reviewer` subagent gives an independent read of the same diff.

## Reporting unavailable rather than passing

The diff-based controls — changed-file detection, the game-logic and governance
advisories, dependency-change detection, and the final `git diff` accountability step —
need a git baseline. This repository has one, so they are live.

The property that matters is what they do when they _cannot_ run: they report
`NOT AVAILABLE`, never `PASS`. A control that silently succeeds when it could not execute
is worse than no control at all, because it manufactures confidence rather than evidence.
The same rule governs `verify.mjs`, which distinguishes PASS, FAIL, NOT RUN and
NOT AVAILABLE and never converts one into another. The AST checks need no baseline and
run fully regardless.

## Known limitation: the controls cannot check quality

Nothing here can tell you the code is well designed. Boundaries, types and destructive
operations are mechanically decidable; scope creep, taste and whether an abstraction earns
its keep are not. Those are left to `CLAUDE.md`, the `/review` skill and the reviewer
subagent — a hook that tries to enforce judgement produces false positives until somebody
turns it off, and a disabled control protects nothing.
