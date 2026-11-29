import type { SymbolTier } from '../../shared/types'
import { getSlotConfiguration, totalWeight } from './configuration'
import type { SlotConfiguration } from './configuration'

/**
 * Values the rest of the app reads, derived from the active configuration
 * rather than hard-coded. Selecting a different machine changes these; no
 * caller needs an `if`.
 */
const active = getSlotConfiguration()

/** Cost of one spin at 1x. The player's multiplier scales it. */
export const SPIN_COST = active.spinCost

/**
 * Bet multipliers the player can select. The stake and every payout are
 * multiplied by the same factor, so RTP is identical at every level — a
 * bigger bet buys proportionally bigger wins and losses, never better odds.
 * tests/game/rules.test.ts asserts that invariance.
 */
export const BET_MULTIPLIERS = active.betMultipliers

/** Symbol weights of the active machine, common → rare */
export const TIER_WEIGHTS: ReadonlyArray<{ tier: SymbolTier; weight: number }> = active.symbols

export const TOTAL_WEIGHT = totalWeight(active)

/**
 * Weighted pick via cumulative-weight bucketing: rng() yields [0, 1), scaled
 * by the configuration's total weight, then walked through cumulative
 * buckets.
 */
export function pickTier(
  rng: () => number,
  config: SlotConfiguration = getSlotConfiguration()
): SymbolTier {
  const roll = rng() * totalWeight(config)
  let cumulative = 0
  for (const { tier, weight } of config.symbols) {
    cumulative += weight
    if (roll < cumulative) return tier
  }
  // Unreachable for rng in [0, 1); guards a pathological rng returning exactly 1
  return config.symbols[config.symbols.length - 1].tier
}
