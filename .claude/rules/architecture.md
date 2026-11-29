# Architectural invariants

This file preserves the layering this repository already has. It is not general coding
guidance — every rule below is mechanically checked by `scripts/agent/check.mjs` or is a
boundary the code currently honours.

## Dependency direction

```
src/renderer/          React presentation, sandboxed
      │  window.api only
      ▼
src/preload/           contextBridge over ipcRenderer.invoke
      │  named IPC channels
      ▼
src/main/ipc.ts        application boundary: validates untrusted input
      │
      ├──────────────► src/main/game/     pure domain
      │                                    (engine, rules, config)
      └──────────────► src/main/persistence/  SQLite infrastructure

src/shared/types.ts    imported by every layer, depends on nothing
```

The domain does not depend on infrastructure. `GameEngine` writes through an injected
`PersistencePort` and takes an injected `rng`, which is why the whole game lifecycle is
unit-testable without launching Electron or touching SQLite.

## Allowed dependencies

| Layer | May import |
| --- | --- |
| `src/renderer/**` | React, other renderer modules, `src/shared/types` |
| `src/preload/**` | `electron`, `src/shared/types` |
| `src/main/ipc.ts` | domain, repositories, `src/shared/types`, Electron **types** only |
| `src/main/game/**` | other domain modules, `src/shared/types` |
| `src/main/persistence/**` | `electron`, `better-sqlite3`, `src/shared/types`, `../alerts` |
| `src/shared/**` | nothing |

## Forbidden dependencies

Enforced by `scripts/agent/check.mjs` (AST import analysis) and reported at edit time by
`.claude/hooks/validate-change.mjs`:

| Rule | Why |
| --- | --- |
| `renderer → electron` | the renderer runs sandboxed; the bridge is the only channel |
| `renderer → better-sqlite3` | the UI must never reach persistence directly |
| `renderer → node:*` / `fs` / `path` / `child_process` | no Node surface in a sandboxed renderer |
| `renderer → src/main/**`, `src/preload/**` | crossing the process boundary by import |
| `domain → electron`, `better-sqlite3`, `react`, `node:*` | keeps the domain pure and testable |
| `domain → src/main/persistence/`, `src/main/ipc` | the domain must not know its infrastructure |
| `src/shared → anything` | shared types are imported everywhere |
| `preload → src/main/**`, `src/renderer/**` | the bridge spans processes; it belongs to neither |

`src/main/ipc.ts` imports `WebContents` from `electron` as a **type-only** import. That is
allowed and deliberate: it erases at compile time, so the integration suite can drive the
IPC layer outside a window.

## Authoritative state

The engine's in-memory `Session` plus the SQLite rows are the truth. `GameState` and
`SpinResult` are snapshots the renderer displays.

- `game:spin` returns `{ result, state }`. The renderer replaces state wholesale.
- The renderer must not recompute `coins`, `canSpin`, `bet`, `multiplier` or
  `isGameOver`. A spin can change the stake (the engine lowers it when the balance can no
  longer cover it), and patching fields onto a previous state silently misses that.
- `spinCost`, `startCoins` and `betMultipliers` are surfaced in `GameState` so the
  renderer never hardcodes a rule.

## IPC boundary

`src/main/ipc.ts` is the application boundary and the only place untrusted input exists.

- Handler arguments are `unknown[]`. That is the wire: a compromised or buggy renderer
  can send anything, so `requirePlayerName` / `requireNumber` validate before the domain
  sees a value. Typing them as the expected type would assert something nothing checked.
- Every handler result keeps its concrete type — `handle` is generic in the result so
  `game:spin` registers as returning `SpinOutcome`, not `unknown`.
- Channel names live in `IpcChannel` in `src/shared/types.ts` so preload and main cannot
  drift apart. `tests/integration/session.test.ts` asserts the registered channel list.
- `isTrustedSender` rejects any sender that is not the app's own window.

## Persistence boundary

Only `src/main/persistence/**` executes SQL, and it is split by responsibility rather than
being one module that owns the connection, the schema and every query at once:

| Module | Owns |
| --- | --- |
| `database.ts` | the connection, and nothing else |
| `migrations.ts` | schema creation and additive migrations |
| `player.ts` | get-or-create, keyed on the unique name index |
| `game.ts` | opening and closing games, bill-acceptor top-ups |
| `spin.ts` | recording spins, and reading the house log |
| `leaderboard.ts` | the ranking query |
| `rows.ts` | the shapes SQLite returns, so assertions point at a declared type |

`src/main/ipc.ts` is the composition root: it names a repository function for each
capability of `PersistencePort`. The engine never learns SQLite exists, and the
repositories never learn a game engine does.

The domain reaches all of it through `PersistencePort`.

- `spins` is append-only. History and the leaderboard are derived from it, never from a
  stored counter, so they cannot drift from what happened.
- Schema changes go through the additive `migrate()` path.
- Player identity is an integer surrogate key; raw database ids never cross IPC.

## Domain / UI separation

- Outcomes are decided by the engine before any animation starts. The reels settle on
  exactly the tiers the engine returned.
- `src/renderer/src/hooks/useGame.ts` is a mirror of engine state and holds no game logic.
- `useSpinOrchestrator` owns presentation timing only.
- Themes map tiers to glyphs, colours and sound. A theme is presentation: it can never
  change an outcome, and the domain never knows a glyph exists.

## Test boundaries

| Suite | Scope | Runtime |
| --- | --- | --- |
| `tests/game/**` | pure domain, injected rng and stub persistence | plain Node (`npm test`) |
| `tests/integration/**` | IPC → engine → real SQLite in a temp dir | Electron's Node (`npm run test:e2e`) |

`tests/game/rules.test.ts` enumerates all 216 outcomes and asserts RTP, hit frequency and
jackpot odds from the shipped rule table. Those assertions are the guard against silent
economy drift — do not relax them to accommodate a change; change them deliberately and
say why.

## Asset ownership

- Symbols are emoji supplied by theme files, not image assets.
- Audio is synthesised in `src/renderer/src/audio/synth.ts`; there are no sound files.
- `docs/screenshots/` is generated by the gitignored `scripts/screenshot-harness/`, which
  is documentation tooling and not part of the application.
