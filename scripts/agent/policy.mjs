/* eslint-disable @typescript-eslint/explicit-function-return-type --
   plain JS: TypeScript return annotations are not expressible in .mjs.
   Same scoped exemption the repository already uses in scripts/export-db.mjs. */
/**
 * The repository's machine-checkable invariants, in one place.
 *
 * Both scripts/agent/check.mjs and the .claude/hooks/* guards read from here,
 * so a boundary is defined once rather than restated in each control.
 */

/** Posix-style path, as every check compares against these */
export const norm = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '')

/**
 * Authoritative game mechanics. Changing any of these changes what the
 * machine pays, how often, or what is persisted about it. Not forbidden —
 * flagged, so a mechanics change is always a deliberate, stated act.
 */
export const GAME_LOGIC = [
  'src/main/game/config.ts', // reel weights, spin cost, bet multipliers, RNG bucketing
  'src/main/game/rules.ts', // payout table and win evaluation
  'src/main/game/engine.ts', // balance arithmetic, spin transaction, session state
  'src/main/game/types.ts', // persistence port and session shape
  'src/main/persistence/spin.ts', // what a spin persists, and the house log
  'src/main/persistence/leaderboard.ts', // how players are ranked
  'src/main/persistence/migrations.ts', // the schema everything else depends on
  'src/shared/types.ts' // the contract every layer agrees on
]

/**
 * The governance layer itself. An agent editing these while doing ordinary
 * application work is the failure mode this framework most needs to surface.
 */
export const GOVERNANCE = ['CLAUDE.md', '.claude/', 'scripts/agent/']

export const isGameLogic = (file) => GAME_LOGIC.includes(norm(file))

export const isGovernance = (file) => {
  const f = norm(file)
  return GOVERNANCE.some((g) => (g.endsWith('/') ? f.startsWith(g) : f === g))
}

/**
 * Import boundaries that actually exist in this repository, derived from the
 * code rather than from a generic layering diagram.
 *
 * The renderer reaches the main process only through the preload bridge
 * (window.api). The game domain is pure TypeScript with no Electron, SQLite
 * or React in it, which is what makes it unit-testable without launching
 * anything. src/shared is the only module every layer may import.
 */
export const BOUNDARIES = [
  {
    from: 'src/renderer/',
    forbid: [/^electron$/, /^better-sqlite3$/, /^node:/, /^fs$/, /^path$/, /^child_process$/],
    reason: 'the renderer is sandboxed and reaches the main process only via the preload bridge'
  },
  {
    from: 'src/renderer/',
    forbidRelativeTo: ['src/main/', 'src/preload/'],
    reason: 'the renderer must not import main-process or preload modules directly'
  },
  {
    from: 'src/main/game/',
    forbid: [/^electron$/, /^better-sqlite3$/, /^react/, /^node:/],
    reason: 'the game domain is pure: persistence and Electron arrive through injected ports'
  },
  {
    from: 'src/main/game/',
    forbidRelativeTo: ['src/main/persistence/', 'src/main/ipc', 'src/renderer/'],
    reason: 'the domain must not depend on infrastructure or on the renderer'
  },
  {
    from: 'src/shared/',
    forbid: [/^electron$/, /^better-sqlite3$/, /^react/, /^node:/],
    reason: 'shared types are imported by every layer and must stay dependency-free'
  },
  {
    from: 'src/preload/',
    forbidRelativeTo: ['src/main/', 'src/renderer/'],
    reason: 'the preload bridge may only depend on electron and shared types'
  }
]
