import { EXTENDED_CONFIGURATION } from './configurations/extended'

// Re-exported so callers have one import site for the machines
export { EXTENDED_CONFIGURATION }
import type { SymbolTier } from '../../shared/types'

/**
 * A slot machine, described as data.
 *
 * The engine consumes one of these; it contains no knowledge that three reels
 * or a single payline are special. The challenge's machine is simply the
 * configuration that happens to have three reels, one row and one line.
 *
 * This exists so that accidental challenge constraints are configuration
 * rather than domain assumptions — adding a reel, a payline or a symbol is a
 * data change, not surgery on the evaluator.
 */

/** One reel position's symbol and how often it appears */
export interface SymbolDefinition {
  tier: SymbolTier
  /** Relative frequency; the weights of a configuration need not total 100 */
  weight: number
}

/**
 * A line across the reels, given as the row index taken from each reel.
 * `rows: [0, 0, 0]` is the middle line of a one-row machine; `[0, 1, 2]` is a
 * diagonal on a three-row machine. Length must equal the reel count.
 */
export interface Payline {
  id: string
  label: string
  rows: number[]
}

/**
 * One payout: N of a given tier anywhere on a line. Rules are ordered and the
 * first match on a line wins, which makes precedence explicit rather than
 * emergent — a run of three T1s pays the three-T1 rule, never the pair rule.
 */
export interface PayoutRule {
  id: string
  tier: SymbolTier
  /** How many of `tier` must appear on the line */
  count: number
  win: number
}

/**
 * How a run is counted along a payline.
 *
 * `left-to-right` is what a real multi-line machine does: the run must start
 * on reel 1 and occupy consecutive reels, so T9 T9 T1 T9 T9 pays for two, not
 * four. `anywhere` counts matching symbols wherever they fall, which is the
 * looser rule a simple three-reel classic uses.
 *
 * It is configuration rather than a constant because the two machines here
 * genuinely differ: the classic pays "any two matching", the five-reel one
 * pays adjacency from the leftmost reel.
 */
export type MatchMode = 'anywhere' | 'left-to-right'

export interface SlotConfiguration {
  id: string
  /** Shown on the configuration switch */
  name: string
  reelCount: number
  matchMode: MatchMode
  /** Visible rows per reel; paylines index into these */
  rows: number
  symbols: SymbolDefinition[]
  paylines: Payline[]
  /** Ordered; first match on a line wins */
  payouts: PayoutRule[]
  spinCost: number
  startCoins: number
  betMultipliers: readonly number[]
}

/* ------------------------------------------------------------- challenge */

/**
 * The challenge machine. These numbers are the tuned economy documented in
 * rules.ts: 91.1% RTP over a 10-credit spin, verified exhaustively over all
 * 216 outcomes in tests/game/rules.test.ts.
 */
const CHALLENGE_SYMBOLS: SymbolDefinition[] = [
  { tier: 'T1', weight: 30 },
  { tier: 'T2', weight: 25 },
  { tier: 'T3', weight: 18 },
  { tier: 'T4', weight: 14 },
  { tier: 'T5', weight: 9 },
  { tier: 'T6', weight: 4 }
]

const THREE_OF_A_KIND: Record<string, number> = { T6: 500, T5: 100, T4: 60, T3: 50, T2: 40, T1: 30 }
const PAIR: Record<string, number> = { T6: 21, T5: 19, T4: 17, T3: 17, T2: 15, T1: 12 }

/** Rare to common, so the biggest win a line qualifies for is found first */
const RARE_TO_COMMON: SymbolTier[] = ['T6', 'T5', 'T4', 'T3', 'T2', 'T1']

const CHALLENGE_PAYOUTS: PayoutRule[] = [
  ...RARE_TO_COMMON.map((tier) => ({
    id: `three-${tier}`,
    tier,
    count: 3,
    win: THREE_OF_A_KIND[tier]
  })),
  ...RARE_TO_COMMON.map((tier) => ({ id: `pair-${tier}`, tier, count: 2, win: PAIR[tier] }))
]

export const CHALLENGE_CONFIGURATION: SlotConfiguration = {
  id: 'challenge',
  name: '3 reel',
  reelCount: 3,
  // A three-reel classic pays any two matching, in any position
  matchMode: 'anywhere',
  rows: 1,
  symbols: CHALLENGE_SYMBOLS,
  paylines: [{ id: 'line-1', label: 'centre', rows: [0, 0, 0] }],
  payouts: CHALLENGE_PAYOUTS,
  spinCost: 10,
  startCoins: 100,
  betMultipliers: [1, 2, 5, 10]
}

/* ------------------------------------------------------------- selection */

export const CONFIGURATIONS: Record<string, SlotConfiguration> = {
  [CHALLENGE_CONFIGURATION.id]: CHALLENGE_CONFIGURATION,
  [EXTENDED_CONFIGURATION.id]: EXTENDED_CONFIGURATION
}

/**
 * Which machine to run. A flag selects a whole coherent configuration; it
 * never leaks into the engine or the renderer as `if (fiveReels)`.
 *
 * Defaults to the challenge machine, so the shipped behaviour is the
 * behaviour the challenge asks for.
 */
export function getSlotConfiguration(id = readModeFromEnvironment()): SlotConfiguration {
  return (id && CONFIGURATIONS[id]) || CHALLENGE_CONFIGURATION
}

/**
 * SLOT_MODE when there is an environment to read it from.
 *
 * Guarded because the domain has to stay runnable outside Node: the
 * screenshot harness imports these modules straight into a browser so that
 * the paytable and odds it renders are the shipped ones, and an unguarded
 * `process` reference would break that.
 */
function readModeFromEnvironment(): string | undefined {
  return typeof process === 'undefined' ? undefined : process.env?.SLOT_MODE
}

/** Total symbol weight for a configuration */
export const totalWeight = (config: SlotConfiguration): number =>
  config.symbols.reduce((sum, symbol) => sum + symbol.weight, 0)

/** Chance a single reel position shows a given tier */
export function chanceOf(config: SlotConfiguration, tier: SymbolTier): number {
  const symbol = config.symbols.find((s) => s.tier === tier)
  return symbol ? symbol.weight / totalWeight(config) : 0
}
