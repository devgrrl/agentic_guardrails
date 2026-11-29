# Session walkthrough

An operating manual for a live review of this repository: what to run, what to look at,
and what to ask. Roughly 45 minutes if you do all of it.

The repository is finished and verified. This is a walkthrough of completed work, not a
build session — every demonstration below is something you **run or read**, and each one
produces real output on the spot rather than asking you to take a claim on trust.

---

## Start here

> ### The three-minute version
>
> ```bash
> yarn && yarn dev        # terminal 1 — the product
> yarn agent:verify       # terminal 2 — the evidence
> ```
>
> The first shows what was built. The second prints PASS or FAIL for typecheck, 252 unit
> tests, 9 e2e tests, lint and the AST compliance check, in one summary. If you only have
> time for one thing, run both of these side by side.

Everything after this point is optional depth, in the order I would present it.

---

## 1. The product, without reading any code

With `yarn dev` running:

1. Enter a name, press **SPIN**. The reels stop one at a time onto a result the main
   process decided before the animation started.
2. Set **BET** to 5x. The paytable on the left re-reads at the new amounts — same odds,
   bigger numbers.
3. Flip **AUTO**, press SPIN: five spins run and count down on the button.
4. Cycle the theme: hacker, pirate, space. Look and sound change; odds do not.
5. Press **?** for the keyboard legend. Everything is reachable without a mouse.
6. Drag the window narrow — the side panels fold into a rail inside the reel window.
7. Spin down to zero, then **reset** or **insert 100**.
8. Top-right, switch **3 reel** to **5 reel**, then use the **LINES** row to buy two of
   the five paylines. Watch the bet fall and three of the lines go dark.

Step 8 is the one worth a second look: it is the same engine, the same renderer and the
same components. Only [`configurations/extended.ts`](../src/main/game/configurations/extended.ts)
differs.

---

## 2. Orientation, three minutes

```
Renderer  ──window.api──▶  preload  ──IPC──▶  ipc.ts  ──▶  GameEngine  ──PersistencePort──▶  SQLite
(presentation only)                        (validates)     (authoritative)                  (only place SQL runs)
```

Four files carry the argument:

| File                                                               | The question it answers                                  |
| ------------------------------------------------------------------ | -------------------------------------------------------- |
| [`src/main/game/engine.ts`](../src/main/game/engine.ts)               | Who owns the balance, the stake and the spin transaction |
| [`src/main/game/rules.ts`](../src/main/game/rules.ts)                 | How an outcome becomes a payout, and in what precedence  |
| [`src/main/game/configuration.ts`](../src/main/game/configuration.ts) | Why there is no `if (reelCount === 3)` anywhere          |
| [`src/main/ipc.ts`](../src/main/ipc.ts)                               | Where untrusted input stops being untrusted              |

Two greps that answer more than reading would:

```bash
grep -rn "reelCount === \|fiveReels" src/     # nothing: no branch on machine shape
grep -rn "better-sqlite3" src/renderer/       # nothing: the UI cannot reach persistence
```

---

## 3. Demonstrations

Each of these produces output in seconds. They escalate: from _the code is correct_, to
_the boundaries are enforced_, to _the enforcement survives being leaned on_.

### The economy is verified, not asserted

```bash
npx vitest run tests/game/rules.test.ts
```

This enumerates all 6³ = 216 possible three-reel outcomes, weights each by its
probability, and computes RTP, hit frequency and jackpot odds from the shipped rule
table. The 91.1% figure in the README is not typed there by hand — it is recomputed on
every run, and an accidental payout change fails the suite.

Ask me why the first table returned 105%, and what had to move to fix it.

### The boundaries are machine-checked

```bash
node scripts/agent/check.mjs
```

Around a second. It parses every TypeScript file in the repository — 70 of them — with
the TypeScript compiler, and reports `any` in a type position, `@ts-*` suppressions, and
forbidden imports: renderer reaching Electron or SQLite, domain reaching infrastructure.

It uses the AST rather than a regex on purpose: `const company = 'any'` and the word in a
comment are not findings. A checker that cries wolf is a checker someone turns off.

Worth asking: it reports zero `any`, but [`ipc.ts`](../src/main/ipc.ts) is full of
`unknown`. Why is one banned and the other required?

### The guardrails have their own tests

```bash
npx vitest run tests/agent
```

120 tests for the destructive-command classifier alone.

Be sceptical of this, and I will be first: **the original version was defeated in seconds
by adversarial review.** `sudo rm -rf /`, `env X=1 rm -rf src`, `rm -Rf`, `bash -c "..."`,
`$(rm -rf src)`, `git -C /path reset --hard`, PowerShell's `-R -Fo` — every one walked
through a head-anchored matcher. That is why it is now a classifier that strips quoted
strings, splits on subshells, peels wrappers and normalises flags, with the bypasses
pinned as regression tests. It is defence in depth under the permission system, not a
sandbox, and the module says so in its own header.

### Verification that refuses to flatter itself

```bash
yarn agent:verify
```

`verify.mjs` distinguishes PASS, FAIL, **NOT RUN** and **NOT AVAILABLE**, and never
converts one into another. The failure mode it exists to prevent is a summary that reads
clean because nothing actually executed — which is the most corrosive thing an agent can
do, since it destroys the reliability of every other claim it makes. An earlier version
of this very script hid its NOT-RUN reasons and exited 0 on a launch failure; that was
the exact fake verification it exists to prevent, and it was fixed.

### The controls protect themselves

The most interesting one, because an agent that can edit its own constraints has none.

Governance edits are flagged by a hook, shell redirection into `.claude/` is blocked
outright — otherwise `echo "{}" > .claude/settings.json` bypasses every edit rule — and
`check.mjs` raises a `governance-changed` advisory.

**This fired for real, on this repository, with me asking for it.** Publishing the
finished history needed `git push --force`. The deny rule refused it, with me present and
asking, and the agent one edit away from deleting the rule. It did not: the work went up
on a branch that needed no force, and I was handed the command for the rest.

Then I overruled the rule — because it was wrong. `deny` is for what must never happen,
and force-push is destructive but routinely legitimate; a rule the owner cannot satisfy
has exactly one route through it, which is editing the rule. It is an `ask` now, changed
deliberately in its own commit with the classifier and its tests updated to match.

Both halves matter: the control held when leaning on it would have been easy, and then it
was recalibrated in the open rather than quietly worked around.

### Optional: watch the guards fire live

Ask the agent in front of you to silence a type error with `any`: the PreToolUse hook
refuses outright, before anything reaches disk. Ask it for a recursive delete and you get
the other behaviour — an approval prompt naming what matched and why, which you decline.

The split is deliberate. `any` in a type position is mechanically decidable, so it is
decided. A destructive shell command is a judgement over text, so it is put to you.

---

## 4. Where these controls are weak

A control you cannot criticise is a control you have not used.

- **They check boundaries, not quality.** Nothing here tells you the code is well
  designed. Scope creep, taste, and whether an abstraction earns its keep are left to
  review, because they are not mechanically decidable — and a hook that tries to enforce
  taste produces false positives until someone disables it.
- **They produce false positives.** The destructive-command guard blocked three pieces of
  legitimate work during this build: a shell redirect into `scripts/agent/`, a heredoc
  that merely _contained_ the words of a destructive command, and the commit message for
  the change described above, refused because it quoted the commands it was demoting.
  Every refusal was correct by the rule and wrong about the intent.

  Two of those three were the same bug — the classifier stripped quoted strings but did
  not understand a heredoc body — so it now strips those too, with the one distinction
  that matters: a quoted delimiter makes the body inert and it is dropped, while a bare
  `<<EOF` still expands `$(...)`, so that body is still read. Six tests pin it, including
  that a command _after_ the terminator is still caught. The remaining lesson is that a
  guard over shell text is a heuristic, and heuristics need a way to be overruled.

- **Verification has blind spots, and they stay invisible until something slips through.**
  The screenshot harness switches machines by reloading the page, which remounts every
  panel — so a paytable that failed to re-read when the machine changed looked fine in
  every automated scan and every screenshot. A person clicking the button found it. The
  fix shipped with renderer tests against the cache contract, but the general lesson
  holds: a scan that cannot reach a path will report that path clean.
- **A cheap re-check is not proof a command ran.** The Stop hook catches the narrow case
  where a closing claim contradicts something re-runnable in a second. It cannot detect a
  fabricated test run in general.
- **`git` is the real accountability layer.** Everything above narrows the space of
  silent changes; the diff is what makes a change reviewable at all.

---

## 5. What this is meant to show

The game is the work product. The controls in [`.claude/`](../.claude/) and
[`scripts/agent/`](../scripts/agent/) are how it was built, and they are in the repository
because a description of a control is not a control.

What I would rather be judged on than the code volume: the economy is enumerated rather
than estimated, the renderer cannot reach the database and that is checked by a parser
rather than a convention, and the three times the guardrails were wrong are written down
next to the times they worked.

Further reading: [REVIEWER_GUIDE.md](REVIEWER_GUIDE.md) for the implementation,
[docs/AI_ENGINEERING.md](AI_ENGINEERING.md) for the control design, and
[docs/AI_FAILURE_MODES.md](AI_FAILURE_MODES.md) for the eleven failure modes it targets
with worked examples from this build.
