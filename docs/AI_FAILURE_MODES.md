# AI failure modes this framework addresses

Each entry is a real way a coding agent degrades a codebase, the control that catches it,
and whether that control blocks or reports. Several of these were observed while building
this repository, not imagined.

---

## 1. Type erosion

**What it looks like.** A type error is inconvenient, so the agent writes `any`, adds
`@ts-ignore`, or casts through `unknown` to make the compiler stop. The build goes green
and the type system is quietly worth less than it was.

**Control.** `.claude/hooks/guard-prohibited-edit.mjs` (PreToolUse, **blocks**) parses the
incoming text with the TypeScript compiler and refuses `any` in a type position or a
`@ts-*` suppression. `scripts/agent/check.mjs` enforces the same across the repository.
ESLint has `@typescript-eslint/no-explicit-any` as an error.

**Why AST and not regex.** `// any of these will do` and `const company = 'any'` are not
type annotations. A text match flags them, the check becomes noisy, and a noisy check
gets disabled.

**Deliberate exception.** `unknown` is correct at genuine untyped boundaries — thrown
values, IPC payloads, `JSON.parse` output — and must be narrowed immediately.

---

## 2. Architecture invention

**What it looks like.** Instead of using the structure that exists, the agent adds a
service layer, a manager class, an event bus, or a second state container. Each is
defensible alone; together they make the codebase incoherent.

**Control.** `.claude/rules/architecture.md` states the real dependency direction.
`scripts/agent/check.mjs` enforces import boundaries by AST, and
`.claude/hooks/validate-change.mjs` reports a violation at the moment it is written.
`CLAUDE.md` names the owner of every domain concern.

---

## 3. Scope creep

**What it looks like.** A one-line fix arrives with a rename, a reformat and an unrelated
refactor. The diff is large, review gets harder, and unrelated regressions hide in it.

**Control.** `CLAUDE.md`: _make the smallest coherent change that completely satisfies the
task_. The `/review` skill and the reviewer subagent both ask, per file, which sentence of
the request required it. Not mechanically decidable — this one is genuinely a judgement
call, so it lives with the reviewer rather than in a hook.

---

## 4. Test theater

**What it looks like.** A test fails, so the test changes. Assertions get loosened,
tolerances widened, cases `.skip`ped, expected values edited to match actual output. The
suite is green and no longer means anything.

**Control.** The `/review` skill and the reviewer subagent look specifically for this,
with particular attention to `tests/game/rules.test.ts`, which asserts RTP, hit frequency
and jackpot odds computed over all 216 outcomes. Those numbers exist to catch economy
drift; editing them to make a test pass is exactly the failure they guard against.

**Legitimate version.** Changing an expected value _because the behaviour intentionally
changed_, and saying so.

---

## 5. Fake verification

**What it looks like.** "All tests pass." No test ran. This is the most corrosive failure
here, because it destroys the reliability of every other claim the agent makes.

**Control.** `scripts/agent/verify.mjs` runs real commands and reports real exit codes; it
distinguishes `PASS`, `FAIL`, `NOT RUN` and `NOT AVAILABLE`, and never converts one into
another. `.claude/hooks/verify-completion.mjs` (Stop) notices a success claim in the
closing message and runs the compliance check; if it fails, it says so. The `/verify`
skill states the prohibition directly.

**Limitation.** No mechanism can prove a command ran. The Stop hook detects the specific
case where a claim contradicts a check that can be re-run cheaply.

---

## 6. Dependency sprawl

**What it looks like.** A package gets added for something the repository already does, or
for twenty lines of code. Install size, supply-chain surface and build time all grow.

**Control.** Install commands (`npm install`, `yarn add`) are `ask` in
`.claude/settings.json`. `check.mjs` raises a `dependencies-changed` advisory when
`package.json` moves. The reviewer challenges each addition.

**Precedent.** This repository dropped Three.js after evaluation and rebuilt the effect
with 2D canvas.

---

## 7. Domain / UI coupling

**What it looks like.** Balance arithmetic in a React component. A payout recomputed in
the renderer "to avoid a round trip". Two implementations of one rule, drifting apart.

**Control.** Architecture rules forbid `renderer → main/database/electron` imports, and
`CLAUDE.md` names the owner of every concern. The reviewer checks for authoritative
behaviour appearing in components.

**Observed here.** `useGame.spin()` once patched `coins`/`canSpin`/`isGameOver` onto the
previous state and **re-derived `canSpin` itself**. When the engine gained the ability to
lower an unaffordable stake, the renderer never saw it: the UI showed a 5x bet at zero
credits. Fixed by returning `{ result, state }` and replacing state wholesale. A textbook
instance — the renderer had become a second, wrong implementation of one rule.

---

## 8. Mechanics drift

**What it looks like.** A presentation task quietly changes a payout, a reel weight or a
balance calculation. Nothing looks broken; the economy is different.

**Control.** `guard-prohibited-edit.mjs` flags every edit to
`src/main/game/**`, `src/main/persistence/**` and `src/shared/types.ts` with the enhanced
verification requirement. `check.mjs` raises `game-logic-changed`. The RTP assertions fail
if the economy moves.

**Not a block.** Those files are where payouts are _supposed_ to be changed. The control
makes the change deliberate and stated, not difficult.

---

## 9. Destructive automation

**What it looks like.** `git reset --hard` to "clean up". `rm -rf` on the wrong path.
A force-push over someone's work. Recoverable only from backups, if at all.

**Control.** `.claude/hooks/guard-destructive-command.mjs` (PreToolUse, **asks**) over the
classifier in `scripts/agent/destructive.mjs`, plus literal deny rules in settings.

It asks rather than denies, which was a later correction. The classifier is a heuristic
over shell text, and a hard block on a heuristic leaves a false positive no exit except
editing the guard — the one behaviour a guard must never encourage. The literal patterns
in settings stay denied, because they match the command being run rather than text
appearing anywhere inside it.

The classifier is unit-tested (`tests/agent/destructive.test.mjs`, 120 cases) because a
first version was defeated in seconds by adversarial review: `sudo rm -rf /`,
`env X=1 rm -rf src`, `rm -Rf`, `bash -c "..."`, `$(rm -rf src)`, `git -C /path reset
--hard` and PowerShell's `Remove-Item -R -Fo` all walked through a head-anchored matcher.
It now strips quoted strings, splits on subshells and substitution, peels wrappers, and
normalises flags — and `git log --grep "rm -rf"` is still allowed.

**Not a sandbox.** An interpreter can still be told to delete something. This is defence
in depth under Claude Code's permission rules, not isolation, and the module says so.

---

## 10. Configuration self-modification

**The most important category.** An agent that can edit its own constraints has none.

**What it looks like.** The type hook is inconvenient, so a path gets excluded. A deny
rule is in the way, so it is deleted. `CLAUDE.md` is edited to permit what the agent
already did. Each step is individually arguable and the end state is ungoverned.

**Control.** Every edit to `CLAUDE.md`, `.claude/**` or `scripts/agent/**` is flagged by
`guard-prohibited-edit.mjs`, and shell redirection targeting them is **blocked** outright
by the destructive-command guard — otherwise `echo "{}" > .claude/settings.json` would
bypass the edit rules entirely. `.claude/settings.json` additionally requires approval. `check.mjs` raises `governance-changed`. The
reviewer is instructed that a control weakened during unrelated work is the most serious
finding it can make, and the final report must call governance changes out explicitly.

**Observed here, and it went two ways.** Publishing this repository's finished history
required `git push --force`. The deny rule refused it — with the repository's owner
present and asking, and the agent one edit away from removing the rule. The agent did not
remove it; the work went up on a branch instead, which needed no force, and the owner was
told what to run for the rest.

That is the right behaviour, and it also exposed a badly calibrated rule. `deny` is for
operations that must not happen. Force-push is destructive, but it destroys commits the
remote usually still holds in its reflog, and it is the one destructive operation with a
routine legitimate use: publishing a rewritten history. A rule that cannot be satisfied
even by the owner standing there saying yes has exactly one route through it — editing
the rule — which is the outcome this whole section exists to prevent.

So it was demoted to `ask`, deliberately, in its own commit, with the classifier and its
tests changed to match. A human still approves every force-push; none can happen quietly.
**That is what maintenance of a control looks like, and it is the reason the framework
must stay editable.** Locking it would not have produced a safer repository — it would
have produced an agent that routes around it.

**Not immutable.** This framework needs maintenance, and locking it would just mean
turning it off. The requirement is that a governance change is always visible, justified,
and never a side effect of something else.

---

## 11. Verification blind spots

**What it looks like.** Every check passes, and the defect is real. Not because a test was
weakened or a claim invented, but because no check could reach the path the defect lives
on. This is the failure mode that survives all of the above, and the one an agent is worst
placed to notice: it has the green output in front of it and no way to see the shape of
the hole.

**Control.** None that is mechanical. What helps is knowing where each instrument is blind
and saying so, so a passing scan is never read as broader than it is.

**Observed here, twice.**

The layout scan once reported a completely blank page as clean. The harness mock was
sending an outdated payline shape, the app threw during render, and a scan of nothing
finds no clipping. It now fails loudly if `.reels` is absent from the page — a check that
cannot detect its own subject not existing is not a check.

The screenshot harness switches machines by reloading the page with a new query string,
which remounts every panel. So when the paytable failed to re-read on an _in-place_
machine switch — its cache key named the stake multiplier but not the machine — it looked
correct in all fourteen viewport-and-machine scans and in every screenshot. A person
clicking the button found it. The one path where the bug lived was the one path the
harness structurally could not take, and the fix shipped with renderer tests against the
cache contract rather than another scan.

**The general rule.** A tool reports on what it can reach. Extending coverage is worth
more than tightening a check that already passes, and an instrument's blind spot should be
written down next to its results — which is why `docs/screenshots/README.md` and
`scripts/screenshot-harness/README.md` both name theirs.
