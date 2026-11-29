import type { SlotConfiguration, SymbolDefinition, PayoutRule } from '../configuration'

/**
 * A five-reel, three-row, five-line machine built the way a real one is.
 *
 * It exists to prove the engine is configuration-driven, not to be a second
 * product — but the rules it uses are the genuine ones, because a fake
 * multi-line machine would not demonstrate anything:
 *
 *   - wins are left-to-right runs starting on reel 1, not "N anywhere on the
 *     line", so T9 T9 T1 T9 T9 pays for two, not four
 *   - one win per line, the longest run, since the rule list is ordered
 *     longest-first and the first match wins
 *   - line wins add
 *   - the stake is one base cost per line, so five lines cost fifty
 *   - only the premium symbols pay a two-run, which is what lifts the hit
 *     rate on a real cabinet without inflating the return
 *
 * ── Tuning ────────────────────────────────────────────────────────────────
 * Weights total 100. Payouts are proportional to 1/sqrt(probability), scaled
 * to land on 85% RTP over a 50-credit spin. That exponent is the dial between
 * two bad extremes: at 1.0 every rule contributes equal expected value and
 * the top award becomes astronomical, at 0 the rare symbols pay the same as
 * the common ones and are pointless to chase.
 *
 * The result is a high-volatility machine: something pays on about 14% of
 * spins, and the top award is 449x the stake at roughly 1 in 640,000. That is
 * a deliberate contrast with the classic machine's 49% hit rate and 50x top
 * award — same engine, different feel, entirely from this file.
 *
 * tests/game/configuration.test.ts measures the result by simulation rather
 * than trusting these numbers.
 * ──────────────────────────────────────────────────────────────────────────
 */
const EXTENDED_SYMBOLS: SymbolDefinition[] = [
  { tier: 'T1', weight: 20 },
  { tier: 'T2', weight: 17 },
  { tier: 'T3', weight: 14 },
  { tier: 'T4', weight: 12 },
  { tier: 'T5', weight: 10 },
  { tier: 'T6', weight: 9 },
  { tier: 'T7', weight: 8 },
  { tier: 'T8', weight: 5 },
  { tier: 'T9', weight: 5 }
]

/** Ordered longest-run-first, so a five-run is never paid as a three-run */
const EXTENDED_PAYOUTS: PayoutRule[] = [
  { id: '5x-T9', tier: 'T9', count: 5, win: 22450 },
  { id: '5x-T8', tier: 'T8', count: 5, win: 22450 },
  { id: '5x-T7', tier: 'T7', count: 5, win: 6950 },
  { id: '5x-T6', tier: 'T6', count: 5, win: 5150 },
  { id: '5x-T5', tier: 'T5', count: 5, win: 3950 },
  { id: '5x-T4', tier: 'T4', count: 5, win: 2500 },
  { id: '5x-T3', tier: 'T3', count: 5, win: 1700 },
  { id: '5x-T2', tier: 'T2', count: 5, win: 1050 },
  { id: '5x-T1', tier: 'T1', count: 5, win: 700 },
  { id: '4x-T9', tier: 'T9', count: 4, win: 5150 },
  { id: '4x-T8', tier: 'T8', count: 4, win: 5150 },
  { id: '4x-T7', tier: 'T7', count: 4, win: 2050 },
  { id: '4x-T6', tier: 'T6', count: 4, win: 1600 },
  { id: '4x-T5', tier: 'T5', count: 4, win: 1300 },
  { id: '4x-T4', tier: 'T4', count: 4, win: 930 },
  { id: '4x-T3', tier: 'T3', count: 4, win: 690 },
  { id: '4x-T2', tier: 'T2', count: 4, win: 475 },
  { id: '4x-T1', tier: 'T1', count: 4, win: 350 },
  { id: '3x-T9', tier: 'T9', count: 3, win: 1150 },
  { id: '3x-T8', tier: 'T8', count: 3, win: 1150 },
  { id: '3x-T7', tier: 'T7', count: 3, win: 580 },
  { id: '3x-T6', tier: 'T6', count: 3, win: 485 },
  { id: '3x-T5', tier: 'T5', count: 3, win: 420 },
  { id: '3x-T4', tier: 'T4', count: 3, win: 320 },
  { id: '3x-T3', tier: 'T3', count: 3, win: 260 },
  { id: '3x-T2', tier: 'T2', count: 3, win: 195 },
  { id: '3x-T1', tier: 'T1', count: 3, win: 155 },
  // Premium symbols only, as on a real cabinet
  { id: '2x-T9', tier: 'T9', count: 2, win: 255 },
  { id: '2x-T8', tier: 'T8', count: 2, win: 255 },
  { id: '2x-T7', tier: 'T7', count: 2, win: 165 }
]

export const EXTENDED_CONFIGURATION: SlotConfiguration = {
  id: 'extended',
  name: '5 reel',
  reelCount: 5,
  rows: 3,
  matchMode: 'left-to-right',
  symbols: EXTENDED_SYMBOLS,
  paylines: [
    { id: 'line-1', label: 'centre', rows: [1, 1, 1, 1, 1] },
    { id: 'line-2', label: 'top', rows: [0, 0, 0, 0, 0] },
    { id: 'line-3', label: 'bottom', rows: [2, 2, 2, 2, 2] },
    { id: 'line-4', label: 'V', rows: [0, 1, 2, 1, 0] },
    { id: 'line-5', label: 'inverted V', rows: [2, 1, 0, 1, 2] }
  ],
  payouts: EXTENDED_PAYOUTS,
  spinCost: 10,
  startCoins: 100,
  betMultipliers: [1, 2, 5, 10]
}
