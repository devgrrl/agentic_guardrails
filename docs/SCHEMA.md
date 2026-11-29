# Database schema

The game keeps its data in SQLite, through `better-sqlite3`. This document describes what
is stored, why it is shaped that way, and how to look at it yourself.

A populated database ships with the submission: **`slotmachine.db`** in the project root.
It holds real play — 4 players, 76 sessions, 816 spins, across both machines. Everything
below can be checked against it with any SQLite client:

```bash
sqlite3 slotmachine.db ".schema"
sqlite3 slotmachine.db "SELECT COUNT(*) FROM spins;"
```

That file is a copy. The running app reads and writes Electron's userData directory
(`%APPDATA%/webai-challenge/slotmachine.db` on Windows), so playing the game will not
change the snapshot; `yarn db:export` refreshes it.

---

## The shape

```
players ──1:N──▶ games ──1:N──▶ spins
```

One row per person, one per session they sit down for, one per lever pull. A session ends
when the player restarts, switches player, switches machine, or quits.

### `players`

| Column            | Type      | Notes                                          |
| ----------------- | --------- | ---------------------------------------------- |
| `player_id`       | INTEGER   | primary key, autoincrement                     |
| `name`            | TEXT      | not null, **unique index** `idx_players_name`  |
| `created_at`      | TIMESTAMP | defaults to now                                |
| `highest_balance` | INTEGER   | best balance ever reached, across all sessions |
| `total_spins`     | INTEGER   | lifetime spin count                            |

Identity is the integer key; the name is a unique lookup key, not the identifier. Typing
an existing name resumes that player's history — there is no authentication behind it, and
that is a deliberate limitation rather than an oversight.

`highest_balance` is maintained with `MAX(highest_balance, ?)` against the balance the
engine reports after each spin. The scaffold recomputed it with a nested subquery that
could not see a top-up; that was replaced.

### `games`

| Column             | Type      | Notes                                     |
| ------------------ | --------- | ----------------------------------------- |
| `game_id`          | INTEGER   | primary key, autoincrement                |
| `player_id`        | INTEGER   | not null, FK → `players.player_id`        |
| `start_time`       | TIMESTAMP | defaults to now                           |
| `end_time`         | TIMESTAMP | null while the session is open            |
| `starting_balance` | INTEGER   | not null — 100 on the shipped machines    |
| `ending_balance`   | INTEGER   | null while the session is open            |
| `credits_added`    | INTEGER   | not null, default 0 — bill-acceptor total |

`credits_added` is an addition to the scaffold schema. Without it, a session that took a
top-up looks like one where the player's money appeared from nowhere, and every
balance-derived statistic quietly lies.

A row with `end_time` still null is a session that never closed — the app crashed, or was
killed. Session state lives in main-process memory, so there is nothing to recover it
from. Listed under limitations in the [README](../README.md).

### `spins`

| Column       | Type      | Notes                                 |
| ------------ | --------- | ------------------------------------- |
| `spin_id`    | INTEGER   | primary key, autoincrement            |
| `game_id`    | INTEGER   | not null, FK → `games.game_id`        |
| `timestamp`  | TIMESTAMP | defaults to now                       |
| `symbols`    | TEXT      | not null — the grid, as JSON          |
| `bet_amount` | INTEGER   | what the spin cost, after all scaling |
| `win_amount` | INTEGER   | what it paid, 0 on a loss             |

**`spins` is append-only.** Nothing updates or deletes a row. The leaderboard and the spin
log are both derived from it rather than from stored counters, so they cannot drift from
what actually happened.

`bet_amount` is the real charge — `spinCost x lines played x bet multiplier` — not the base
stake, so the table is a truthful ledger at any stake.

---

## How a spin is stored

`symbols` holds the reel-major grid as JSON: `grid[reel][row]`. The shape follows the
machine, which is why a three-reel spin and a five-reel spin sit in the same column
without a schema change:

```jsonc
// three reels, one row — the classic machine
[["T1"], ["T3"], ["T3"]]

// five reels, three rows — the extended machine
[
  ["T1", "T2", "T1"],
  ["T6", "T3", "T4"],
  ["T2", "T3", "T4"],
  ["T1", "T5", "T3"],
  ["T3", "T8", "T6"]
]
```

`T1`–`T9` are **symbol tiers**, not glyphs. The domain never knows that T6 is a terminal or
a treasure chest — themes map tiers to emoji, colours and sounds in the renderer. Storing
tiers means switching theme does not invalidate a single row of history, and the same
database reads correctly under all three themes.

Tier order is rarity: `T1` is the most common, and the top tier is the rarest. The weights
live in [`configuration.ts`](../src/main/game/configuration.ts).

---

## Queries a reviewer might want

Actual return, straight from the ledger:

```sql
SELECT SUM(bet_amount)                                AS staked,
       SUM(win_amount)                                AS paid,
       ROUND(1.0 * SUM(win_amount) / SUM(bet_amount), 4) AS rtp
FROM spins;
-- 11990 | 10202 | 0.8509  in the shipped database
```

That 85% is observed across 816 spins on **both** machines mixed together, most of them on
the extended one, which is tuned to 85%. It is not the classic machine's 91.1% — that
figure is a computed expectation over all 216 outcomes, asserted in
[`tests/game/rules.test.ts`](../tests/game/rules.test.ts), and 816 spins is far too small a
sample to confirm it. A ledger and an expectation are different claims.

The leaderboard, as the app computes it:

```sql
SELECT p.name, SUM(s.win_amount) AS winnings, COUNT(s.spin_id) AS total_spins
FROM players p
JOIN games g ON g.player_id = p.player_id
JOIN spins s ON s.game_id = g.game_id
GROUP BY p.player_id, p.name
HAVING COUNT(s.spin_id) >= 10
ORDER BY CAST(SUM(s.win_amount) AS REAL) / COUNT(s.spin_id) DESC, COUNT(s.spin_id) DESC
LIMIT 10;
```

Winnings are **gross** — bets are not subtracted. With a house edge, net figures are
negative for almost every player almost all the time, and a table of losses ranked by who
lost least is not a leaderboard. Ranking by a rate rather than a total stops a long grind
outranking a short sharp session, and stops the bill acceptor buying a position: more
credits buy more spins, and spins are the denominator.

Sessions that took a top-up:

```sql
SELECT game_id, starting_balance, credits_added, ending_balance
FROM games WHERE credits_added > 0;
```

Biggest single wins:

```sql
SELECT p.name, s.win_amount, s.bet_amount, s.symbols, s.timestamp
FROM spins s JOIN games g ON g.game_id = s.game_id JOIN players p ON p.player_id = g.player_id
ORDER BY s.win_amount DESC LIMIT 5;
```

---

## Migrations

Schema creation and changes both go through the additive `migrate()` path in
[`migrations.ts`](../src/main/persistence/migrations.ts): `CREATE TABLE IF NOT EXISTS`, then
`ALTER TABLE ... ADD COLUMN` guarded by a check of `PRAGMA table_info`. Nothing drops or
recreates a table, so a database written by an earlier build keeps its history.

Two changes were made to the scaffold's schema, both additive:

- the unique index on `players.name`, which makes get-or-create a real upsert rather than a
  race
- `games.credits_added`

---

## Where the SQL lives

Only [`src/main/persistence/`](../src/main/persistence/) executes SQL, split so that no one
module owns the connection, the schema and every query at once:

| Module           | Owns                                                          |
| ---------------- | ------------------------------------------------------------- |
| `database.ts`    | the connection, and nothing else                              |
| `migrations.ts`  | schema creation and additive migrations                       |
| `player.ts`      | get-or-create, keyed on the unique name index                 |
| `game.ts`        | opening and closing games, bill-acceptor top-ups              |
| `spin.ts`        | recording spins, reading the house log                        |
| `leaderboard.ts` | the ranking query                                             |
| `rows.ts`        | the shapes SQLite returns, so assertions point at a real type |

Everything is a prepared statement; no SQL is built by string concatenation. The game
engine reaches all of it through an injected `PersistencePort` and never learns SQLite
exists, which is why the whole game lifecycle is unit-testable without a database. The
renderer cannot reach it at all — that boundary is enforced by import analysis in
[`scripts/agent/check.mjs`](../scripts/agent/check.mjs), not by convention.

A spin is one transaction: validate, generate, compute the balance, persist, commit,
return. `better-sqlite3` is synchronous, so the write completes before the result reaches
the renderer. If it throws, no state changes and the spin is rejected — covered in
[`tests/game/engine.test.ts`](../tests/game/engine.test.ts).
