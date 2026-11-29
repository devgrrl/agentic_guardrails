# SLOT.MACHINE

A complete Electron / React / TypeScript implementation of the supplied slot-machine
coding challenge.

The submission demonstrates two things:

1. A production-quality implementation of the game that was asked for.
2. An agent-assisted development workflow with explicit architectural, type-safety,
   security, verification and review guardrails — the controls ship in the repository.

Game logic runs in the Electron **main** process and persists players, games and spins to
SQLite. The renderer handles presentation, animation, themes and input, and never
computes an outcome.

---

## Start here

Pick the path that matches what you want to know. Nothing below assumes you read the
section before it.

### If you are not going to read the code

```bash
yarn          # install (better-sqlite3 rebuilds against Electron's ABI)
yarn dev      # run the app
```

Then, in order — this is the whole product in about three minutes:

1. Enter a player name.
2. Press **SPIN**. Watch the reels stop one at a time onto the result.
3. Change **BET** to 5x and spin again — the paytable beside the reels re-reads at the
   new amounts.
4. Flip **AUTO** on, then press SPIN: five spins run and count down on the button.
5. Open **LOG**, and read the **PAYTABLE** and **TOP.10** panels down the left.
6. Cycle the theme button: hacker, pirate, space. The machine changes its look and its
   sound, never its odds.
7. Press **?** for the keyboard controls.
8. Drag the window narrow. The side panels fold into a rail inside the reel window.
9. Keep spinning until you run out, then use **reset** or **insert 100**.
10. Top-right, switch **3 reel** to **5 reel** for the five-payline machine, and use the
    **LINES** row to buy fewer of them.

You can judge the entire user experience without opening a file.

### If you are reviewing the engineering

The shortest honest path through the implementation:

| Start here                                                               | What it demonstrates                                        |
| ------------------------------------------------------------------------ | ----------------------------------------------------------- |
| [`src/main/game/engine.ts`](src/main/game/engine.ts)                     | Authoritative game state, the spin transaction, stake rules |
| [`src/main/game/rules.ts`](src/main/game/rules.ts)                       | Outcome evaluation, ordered payout precedence               |
| [`src/main/game/configuration.ts`](src/main/game/configuration.ts)       | Machine shape as data — reels, rows, paylines, payouts      |
| [`src/main/ipc.ts`](src/main/ipc.ts)                                     | The application boundary and its input validation           |
| [`src/main/persistence/`](src/main/persistence/)                         | SQLite, split by responsibility                             |
| [`src/renderer/src/hooks/useGame.ts`](src/renderer/src/hooks/useGame.ts) | The renderer as a mirror of engine state, holding no rules  |
| [`tests/game/`](tests/game/)                                             | Domain and economy verification                             |
| [`tests/integration/`](tests/integration/)                               | IPC to engine to real SQLite                                |

[**REVIEWER_GUIDE.md**](docs/REVIEWER_GUIDE.md) is the long version: the questions a reviewer
would ask, each answered with a path.

### If you are here for the agentic engineering

The repository ships the controls used to develop it. The distinction that matters is
between **instruction** and **enforcement**:

| Control                                                      | Kind                                                     |
| ------------------------------------------------------------ | -------------------------------------------------------- |
| [`CLAUDE.md`](CLAUDE.md), [`.claude/rules/`](.claude/rules/) | persistent guidance — advisory                           |
| [`.claude/hooks/`](.claude/hooks/)                           | four hooks that run at tool time — enforcement           |
| [`scripts/agent/check.mjs`](scripts/agent/check.mjs)         | deterministic AST checks — enforcement                   |
| [`scripts/agent/verify.mjs`](scripts/agent/verify.mjs)       | verification evidence, with honest PASS / FAIL / NOT RUN |
| [`.claude/agents/reviewer.md`](.claude/agents/reviewer.md)   | an independent read-only review pass                     |
| [`tests/agent/`](tests/agent/)                               | tests for the guardrails themselves                      |

**Why bother.** A model can follow written instructions, but instructions are not
enforcement: they can be misread, forgotten under context pressure, or rationalised
around. So the things that must not silently change are protected by mechanisms that do
not depend on the model behaving well. The system is built to stop an agent quietly:

- crossing an Electron security boundary
- adding type-system escape hatches (`any`, `@ts-ignore`)
- weakening a test to make it pass
- changing the game economy while doing something else
- claiming verification it did not run
- editing its own governance controls

Design rationale in [docs/AI_ENGINEERING.md](docs/AI_ENGINEERING.md); the failure modes
it targets, with real examples from this build, in
[docs/AI_FAILURE_MODES.md](docs/AI_FAILURE_MODES.md).

**Inspect the controls yourself.** They are development-time constraints, not part of the
game's runtime, and they are testable:

```bash
node scripts/agent/check.mjs      # AST checks: types + architecture boundaries, ~1s
npx vitest run tests/agent        # 120 tests for the destructive-command classifier
```

---

## Verification

Everything below was run on the submitted commit.

| Check                                                     | Command             | Status                                  |
| --------------------------------------------------------- | ------------------- | --------------------------------------- |
| Unit tests — domain, renderer, agent tooling              | `yarn test`         | **PASS** — 252 tests                    |
| Integration / e2e under Electron                          | `yarn test:e2e`     | **PASS** — 9 tests                      |
| TypeScript, main + renderer                               | `yarn typecheck`    | **PASS**                                |
| Lint (prettier runs through eslint)                       | `yarn lint`         | **PASS**                                |
| Agent compliance — `any`, suppressions, import boundaries | `yarn agent:check`  | **PASS**                                |
| All of the above, one summary                             | `yarn agent:verify` | **PASS**                                |
| Renderer + main build                                     | `yarn build`        | **PASS**                                |
| Layout scan — 7 viewports x 2 machines                    | `yarn test:layout`  | **PASS** — 0 clipped elements           |
| Accessibility — axe-core, WCAG 2.1 AA, 5 app states       | `yarn test:a11y`    | **PASS** — 0 violations                 |
| Windows packaging                                         | `yarn build:win`    | **NOT RUN** — configured, not exercised |

The layout and accessibility scans need Chrome and a running dev server; see
[scripts/screenshot-harness/README.md](scripts/screenshot-harness/README.md).

Other commands:

| Command                              | Does                                                  |
| ------------------------------------ | ----------------------------------------------------- |
| `yarn test:all`                      | unit + e2e                                            |
| `yarn screenshots`                   | regenerate `docs/screenshots/` from the real renderer |
| `yarn db:export`                     | copy the SQLite file out of Electron's userData       |
| `yarn build:mac`, `yarn build:linux` | the other packaging targets                           |

---

## What it looks like

![Jackpot](docs/screenshots/04-wide-jackpot.png)

|                                                                                             |                                                                                  |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| ![Compact](docs/screenshots/11-compact-win.png)                                             | ![Five reel](docs/screenshots/18-extended-idle.png)                              |
| **Compact layout** — below ~1024px the side panels fold into a rail inside the reel window. | **Five-reel machine** — same engine, same components, a different configuration. |

All 21 states are in [docs/screenshots/](docs/screenshots/), captured from the real
renderer in headless Chrome. What each one is there to show:

| Screenshot           | Why it matters                                            |
| -------------------- | --------------------------------------------------------- |
| Idle, spinning, win  | Core interaction and immediate feedback                   |
| Jackpot              | Outcome presentation — animation, confetti, audio         |
| Paytable             | The rules are visible to the player, read from the engine |
| Log and Top 10       | Persisted game data, read back                            |
| Themes               | Presentation changes without touching game rules          |
| Auto-spin armed      | A more complex interaction state                          |
| Game over            | The full lifecycle, including recovery                    |
| Compact layout       | Responsive behaviour                                      |
| Five-reel, two lines | Machine shape and stake are configuration, not code       |

---

## What I built

Core requirements: three reels, 100 starting credits, 10 per spin, spin blocked below the
bet, tiered payouts, per-spin feedback, game over with restart, always-visible balance,
responsive UI, and componentised React.

Beyond that:

- **Cabinet layout** modelled on a stepper: marquee, reel window with the strip's
  neighbours half-visible, payline markers, message line, WINNER PAID / CREDITS / BET
  meters, and a button deck with a bill acceptor.
- **Responsive** — the wide layout shows paytable, leaderboard and spin log alongside the
  cabinet; below ~1024px they collapse into a rail inside the reel window and open as
  modals.
- **Three themes** — hacker, pirate, space. A theme is a palette, a glyph set and a
  sound voice, nothing else: geometry and type live in `:root` and are shared, so all
  three are recognisably the same machine.
- **Bet multiplier** — 1x, 2x, 5x, 10x. The stake and every payout scale by the same
  factor, so the paytable re-reads at the new amounts the moment it changes. RTP is
  identical at every level: a bigger stake buys bigger swings, never better odds, and a
  test asserts that. A multiplier the balance cannot cover is greyed out.
- **Lines played** — a spin costs one base stake per payline, so the player chooses how
  many to buy. Lines are bought in order, as a cabinet lights them: playing three stakes
  and evaluates paylines 1-3 and leaves the rest dark in the window. Per-line odds and
  payouts do not move, so fewer lines is a cheaper spin with fewer ways to win rather
  than a worse-value one — a test asserts both return the same per-line RTP over 50,000
  spins. The row is hidden on the single-line classic, which has no choice to offer.
- **A stake is never a dead end.** If a losing spin puts the current bet out of reach,
  the engine lowers it rather than leaving the player unable to spin with credits still
  on the machine — the multiplier gives way first, then the line count.
- **Auto-spin** as an armed queue: the switch loads five spins, SPIN starts the run.
- **Synthesized audio**, no sample files. What comes from shared hardware is shared: the
  reel click and the hollow thump on a loss. The theme supplies the musical voice over
  it (waveform, scale, landing thunk, reverb). Output runs through a tanh soft clipper,
  because a sub transient outruns a compressor's detector and would otherwise hard-clip
  at the DAC.
- **Accessibility** — one live region for results, per-reel screen-reader labels, visible
  focus, focus return from modals, reduced-motion support, and a keyboard-control switch
  with a legend (`?`) that can be turned off.
- **No failure is silent.** Every catch in the codebase reports to a one-line error bar
  at the bottom of the window, which is absent from the DOM until something actually
  fails. Main-process faults have no other route to the player, so they are pushed over a
  dedicated channel; anything that fails before the window exists (or after it is gone)
  falls back to a native dialog. A database that will not open is fatal and says so
  rather than opening a window that fails on every action.

### The multi-reel bonus, as configuration

A switch in the top-right corner — behind the single feature flag in
[lib/features.ts](src/renderer/src/lib/features.ts) — swaps the three-reel classic for a
five-reel, three-row, nine-symbol machine with five paylines including two diagonals.

The five-reel machine uses the real rules: wins are left-to-right runs starting on reel
1, one win per line, line wins add, and the stake is one base cost per line — for as many
lines as the player buys. That is a `matchMode` on the configuration, because a
three-reel classic genuinely does pay any two matching while a multi-line machine does
not.

The engine contains no branch on reel count and no `if (fiveReels)` anywhere — see
[configuration.ts](src/main/game/configuration.ts) and
[configurations/extended.ts](src/main/game/configurations/extended.ts). The default is the
three-reel machine the brief asks for.

---

## Architecture

```
Game domain (src/main/game)          pure TypeScript, no Electron or SQLite imports
        |
Application layer (src/main/ipc.ts)  IPC handlers, argument + sender validation
        |                    \
        |                     Infrastructure (src/main/persistence/) SQLite
        |
Electron IPC via the preload bridge
        |
Renderer (src/renderer)              presentation only
```

**Main process** owns game state, RNG, payout evaluation and balance changes; writes
completed spins to SQLite; imports nothing from React or Electron in the domain layer.

**Renderer** owns presentation and interaction. It receives state through the preload
API and never calculates an outcome — the engine decides the symbols before the reels
start, and the animation settles on them.

**Themes** map T1 to T9 onto glyphs, names, colours and an audio voice. The domain only
knows the tiers, so a theme change cannot affect the rules or the stored data.

A spin is one transaction: validate, generate, compute balance, persist, commit,
return. `better-sqlite3` is synchronous, so the spin is persisted before the result
reaches the renderer; if the write throws, no state changes.

The full set of invariants, and how each one is mechanically checked, is in
[.claude/rules/architecture.md](.claude/rules/architecture.md).

---

## Game rules

A spin costs 10 per line at 1x. Rules are ordered and the first match wins. Weights are
out of 100. The bet multiplier scales both the stake and every payout below, so the ratio
between them — and therefore RTP — is the same at every stake.

| Tier | Symbol    | Weight |   Three | Pair |
| ---- | --------- | -----: | ------: | ---: |
| T6   | terminal  |      4 | **500** |   21 |
| T5   | satellite |      9 |     100 |   19 |
| T4   | bug       |     14 |      60 |   17 |
| T3   | key       |     18 |      50 |   17 |
| T2   | floppy    |     25 |      40 |   15 |
| T1   | pager     |     30 |      30 |   12 |

Ordering makes precedence explicit: `T1 T1 T6` pays the T1 pair, never anything else. The
table lives in [configuration.ts](src/main/game/configuration.ts), is applied by
[rules.ts](src/main/game/rules.ts), and feeds the evaluator, the in-game paytable and this
document — there is no second copy.

The shipped economy returns **91.1%**, tuned against exhaustive enumeration of all 216
possible three-reel outcomes. `tests/game/rules.test.ts` recomputes RTP, hit frequency and
jackpot odds from the shipped rule table on every run, so the figures here cannot drift
from the implementation, and an accidental economy change fails the suite.

<details>
<summary>How the payout table was tuned</summary>

The first payout table paid 15-25 on a pair. Pairs land on 48.7% of spins, so expected
return came to 10.55 coins on a 10-coin spin — **105% RTP**. The machine had positive
expected value, balances drifted upward, and game over was effectively unreachable.

Pairs are the volume business, not the jackpot, so that is where the correction had to
happen. Pairs were trimmed to 12-21, which puts expected return at 9.11 coins:

| outcome         | share of spins |   contribution to return |
| --------------- | -------------: | -----------------------: |
| pair            |          48.7% |                     7.11 |
| three of a kind |           5.2% |                     2.00 |
| nothing         |          46.1% |                        0 |
| **total**       |                | **9.11, i.e. 91.1% RTP** |

The jackpot went 150 to 500 in the same pass: at 1 in 15,625 it moves expected return by
0.02, but at 150 it was 422x rarer than three T1s while paying 5x more, which is not worth
chasing.

Hit frequency and RTP are separate dials: the first decides how often anything pays, the
second how fast the balance falls. Frequent small pays against a negative drift is the
feel that was wanted, so the correction went into pay size rather than pay rate.

</details>

---

## Persistence

SQLite via better-sqlite3 in Electron's userData directory
(`%APPDATA%/webai-challenge/slotmachine.db` on Windows).

| Table     | Holds                                                                                       |
| --------- | ------------------------------------------------------------------------------------------- |
| `players` | `name` (unique index), `highest_balance`, `total_spins`                                     |
| `games`   | one row per session: start/end time, starting/ending balance, `credits_added`               |
| `spins`   | append-only: `symbols` (the grid as JSON tier ids), `bet_amount`, `win_amount`, `timestamp` |

**A populated database ships with the submission**, as the brief asks. `slotmachine.db` in
the project root is a snapshot of real play: 4 players, 76 sessions, 816 spins, across both
machines. Open it with any SQLite client — `spins.symbols` stores the reel-major grid, so a
three-reel spin reads `[["T1"],["T3"],["T3"]]` and a five-reel one is 5x3.

It is a copy, not the live file. The app reads and writes Electron's userData directory, so
running the game will not touch this snapshot; `yarn db:export` refreshes it.

Every table and column is documented in [docs/SCHEMA.md](docs/SCHEMA.md), with queries a
reviewer can run against the shipped file.

## Submission

The brief allows a ZIP or a private repository, so both are here.
`fe-challenge-submission.zip` in the project root is the packaged source at the previous
commit — 178 entries, including `slotmachine.db` and the screenshots, and excluding
`node_modules` and git history. It is built with `git archive --format=zip -o
fe-challenge-submission.zip HEAD`, so it never contains itself and is one commit behind by
construction. The repository is the authoritative copy.

Only [`src/main/persistence/`](src/main/persistence/) executes SQL, and it is split by
responsibility rather than being one module that owns the connection, the schema and every
query at once:

| Module           | Owns                                                              |
| ---------------- | ----------------------------------------------------------------- |
| `database.ts`    | the connection, and nothing else                                  |
| `migrations.ts`  | schema creation and additive migrations                           |
| `player.ts`      | get-or-create, keyed on the unique name index                     |
| `game.ts`        | opening and closing games, bill-acceptor top-ups                  |
| `spin.ts`        | recording spins, reading the house log                            |
| `leaderboard.ts` | the ranking query                                                 |
| `rows.ts`        | the shapes SQLite returns, so assertions point at a declared type |

`ipc.ts` is the composition root: it names a repository function for each capability of
`PersistencePort`. The engine never learns SQLite exists, and the repositories never learn
a game engine does. Prepared statements only, no string-built SQL.

**The leaderboard** ranks by winnings per spin, computed from the spins table. Winnings
are gross, not net of bets: with a house edge, net figures are negative for nearly every
player nearly all the time, and a table of losses sorted by who lost least is not a
leaderboard. Ranking by balance would let the bill acceptor buy a position, and a rate
rather than a total stops a long grind outranking a short sharp session — more credits buy
more spins, and spins are the denominator. Ten spins minimum to qualify.

Changes to the scaffold schema: a unique index on `players.name`, and a
`games.credits_added` column, both applied by an additive migration.

---

## Tests

261 tests in four suites, each with a different job.

| Suite                                      | Count | Scope                        | Runtime         |
| ------------------------------------------ | ----: | ---------------------------- | --------------- |
| [`tests/game/`](tests/game/)               |   115 | Domain and economy           | plain Node      |
| [`tests/renderer/`](tests/renderer/)       |    17 | Component behaviour          | jsdom           |
| [`tests/agent/`](tests/agent/)             |   120 | The guardrails themselves    | plain Node      |
| [`tests/integration/`](tests/integration/) |     9 | IPC to engine to real SQLite | Electron's Node |

`yarn test` runs the first three (252). `yarn test:e2e` runs the fourth, under Electron
because better-sqlite3 is compiled against Electron's ABI.

**`tests/game/`** — every payout rule, pair precedence, the weighted picker at its bucket
boundaries, the exhaustive 216-outcome RTP check, balance and lifecycle behaviour,
persistence-failure rollback, top-up persistence, both match modes, the extended machine's
economy by seeded Monte Carlo, and line-selection staking.

**`tests/renderer/`** — that the reel window renders whatever machine is configured, that
winning positions come from the engine's per-line outcomes rather than being worked out in
the UI, and that the paytable re-reads when the machine or the stake changes.

**`tests/agent/`** — the destructive-command classifier, against 120 cases including the
bypasses that defeated its first version.

**`tests/integration/`** — real IPC handlers against a real SQLite file in a temp
directory: spins reach the database, history and leaderboard read back what was written,
argument validation and the sender guard reject bad input, and the preload's channel names
match the registered handlers.

No snapshot tests. The highest-value assertion is the RTP check: it fails if anyone
changes the economy by accident.

---

## Known limitations

Stated plainly, because a submission that hides these is worse than one that names them.

- **Packaging was not exercised.** `electron-builder` is configured for all three
  platforms and `yarn build` passes, but no installer was produced or installed.
  Developed on Windows via `yarn dev`.
- **The five-reel machine is a demonstration of the engine's generality, not a tuned
  product.** It returns 85% against a 50-credit five-line stake and is deliberately high
  volatility: something pays on roughly 14% of spins against the classic machine's 49%.
  Buying fewer lines does not change that return, only how often and how much.
- No wild or scatter symbols, and no free-spin round; those are the parts of a real
  multi-line machine that are not needed to show the engine is configuration-driven.
- The e2e suite invokes IPC handlers directly rather than through a live contextBridge,
  so the preload is verified by channel-name agreement, not execution.
- Rows use surrogate integer keys; a player's name is a unique lookup key, not the
  identifier. Entering an existing name resumes that player's history, and there is no
  authentication behind it.
- Session state is held in main-process memory, so a hard crash leaves the open game row
  without an ending balance.
- The half-visible symbols above and below the payline are presentational; only the
  payline row is evaluated.
- No CI. Verification is local, via `yarn agent:verify`.
- Audio needs one user gesture before it starts, per browser autoplay policy.

---

## Documentation map

| Document                                                                     | For                                                                                                 |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| **README.md** (this file)                                                    | What it is, how to run it, how it works                                                             |
| [REVIEWER_GUIDE.md](docs/REVIEWER_GUIDE.md)                                  | Interrogating the implementation — every reviewer question, answered with a path                    |
| [SCHEMA.md](docs/SCHEMA.md)                                                  | The database: every table and column, what ships in `slotmachine.db`, and queries to run against it |
| [PAIR_PROGRAMMING.md](docs/PAIR_PROGRAMMING.md)                              | Running a live session — what to run, what it prints, what to ask                                   |
| [docs/AI_ENGINEERING.md](docs/AI_ENGINEERING.md)                             | How the coding agent was governed, and why each control sits where it does                          |
| [docs/AI_FAILURE_MODES.md](docs/AI_FAILURE_MODES.md)                         | The eleven failure modes those controls target, with real examples from this build                  |
| [docs/screenshots/README.md](docs/screenshots/README.md)                     | What each of the 21 screenshots shows, and how they were captured                                   |
| [scripts/screenshot-harness/README.md](scripts/screenshot-harness/README.md) | Running the capture, layout and accessibility harnesses                                             |
| [CLAUDE.md](CLAUDE.md)                                                       | The agent's persistent contract                                                                     |
| [.claude/rules/architecture.md](.claude/rules/architecture.md)               | The architectural invariants, in full                                                               |

Suggested depth:

| You have       | Read                                                                                           |
| -------------- | ---------------------------------------------------------------------------------------------- |
| 2 minutes      | The screenshots above, then `yarn dev`                                                         |
| 10 minutes     | This README, then [REVIEWER_GUIDE.md](docs/REVIEWER_GUIDE.md)                                  |
| 30 minutes     | Add `src/main/game/`, `src/main/ipc.ts`, `tests/game/`                                         |
| An hour        | Add the agentic controls: `CLAUDE.md`, `.claude/`, `scripts/agent/`, `tests/agent/`            |
| A live session | [PAIR_PROGRAMMING.md](docs/PAIR_PROGRAMMING.md) — it is written to be followed at the keyboard |
