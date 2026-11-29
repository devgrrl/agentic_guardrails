import type { PayoutLine, SymbolTier, WinKind } from '../../shared/types'
import { chanceOf, getSlotConfiguration } from './configuration'
import type { SlotConfiguration } from './configuration'

/**
 * Payout evaluation.
 *
 * The evaluator knows nothing about three reels or a single line. It is given
 * the symbols on one payline and the configuration's ordered rule list, and
 * returns the first rule that matches. Precedence is therefore explicit
 * rather than emergent: a run of three T1s pays the three-T1 rule, never the
 * T1 pair rule, because the three-rule is listed first.
 *
 * ── How the challenge economy was tuned ──────────────────────────────────
 * Reels are independent, so with tier probability p over n reels the chance
 * of exactly k of that tier is the binomial C(n, k) · p^k · (1-p)^(n-k).
 *
 * The first draft paid 15-25 for pairs, which land on 48.7% of spins. That
 * put expected return at 10.55 credits on a 10-credit spin — a 105% RTP, so
 * a balance drifted upward and the game could not really be lost.
 *
 * Pairs were trimmed to 12-21, bringing expected return to 9.11 credits:
 *
 *   pairs   7.11  (48.7% of spins)
 *   triples 2.00  ( 5.2% of spins)
 *   nothing 0     (46.1% of spins)
 *   ────────────
 *   RTP     91.1%  → ~8.9% house edge, in line with a real machine
 *
 * The jackpot went 150 → 500. At p³ = 0.04³ = 1 in 15,625 it adds only 0.02
 * to expected return, but it makes the top award worth chasing.
 *
 * The amounts now live in CHALLENGE_CONFIGURATION; tests/game/rules.test.ts
 * recomputes this exhaustively over all 216 outcomes and fails if a payout
 * change moves RTP out of band.
 * ──────────────────────────────────────────────────────────────────────────
 */

import type { LineOutcome } from '../../shared/types'

export const NO_MATCH = 'no-match'

/**
 * The configuration's top award: the highest-paying rule in its table. Used
 * to mark the jackpot row and to classify a win, so neither depends on a
 * rule id spelled a particular way.
 */
export function jackpotRuleId(config: SlotConfiguration = getSlotConfiguration()): string {
  return config.payouts.reduce((best, rule) => (rule.win > best.win ? rule : best)).id
}

/**
 * Classify a spin for presentation. `triple` means the longest run the
 * machine pays for; anything shorter is a `pair`. The renderer uses this
 * rather than matching rule ids, which differ between configurations.
 */
export function classifyWin(
  win: number,
  ruleIds: string[],
  config: SlotConfiguration = getSlotConfiguration()
): WinKind {
  if (win <= 0) return 'none'
  if (ruleIds.includes(jackpotRuleId(config))) return 'jackpot'
  const longest = Math.max(...config.payouts.map((rule) => rule.count))
  const matched = config.payouts.filter((rule) => ruleIds.includes(rule.id))
  return matched.some((rule) => rule.count === longest) ? 'triple' : 'pair'
}

/**
 * Chance a line shows exactly `count` of a symbol with probability `p`.
 *
 * Left-to-right: the run starts on reel 1 and is broken by the next reel, so
 * it is p^count for a full line and p^count·(1-p) for a shorter run — there
 * is only one place such a run can sit.
 *
 * Anywhere: the binomial, since the matching reels may be any of them.
 */
function chanceOfRun(config: SlotConfiguration, p: number, count: number): number {
  if (config.matchMode === 'left-to-right') {
    return count === config.reelCount ? Math.pow(p, count) : Math.pow(p, count) * (1 - p)
  }
  return (
    choose(config.reelCount, count) * Math.pow(p, count) * Math.pow(1 - p, config.reelCount - count)
  )
}

/** n choose k */
function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0
  let result = 1
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i
  return Math.round(result)
}

/**
 * Evaluate the symbols on a single payline. Rules are walked in order and the
 * first match wins; a rule matches when the line holds exactly `count` of its
 * tier.
 */
export function evaluate(
  symbols: SymbolTier[],
  config: SlotConfiguration = getSlotConfiguration()
): { win: number; ruleId: string } {
  const matches = matcher(config.matchMode)

  for (const rule of config.payouts) {
    if (matches(symbols, rule.tier, rule.count)) return { win: rule.win, ruleId: rule.id }
  }
  return { win: 0, ruleId: NO_MATCH }
}

/**
 * `left-to-right`: the run must begin on the leftmost reel and occupy
 * consecutive reels — the rule every real multi-line machine uses. A line of
 * T9 T9 T1 T9 T9 is a run of two, not a count of four.
 *
 * `anywhere`: matching symbols count wherever they land.
 *
 * Both are exact rather than "at least", because the rule list is ordered
 * longest-run-first, so a five-run is found before the three-run could match.
 */
function matcher(
  mode: SlotConfiguration['matchMode']
): (symbols: SymbolTier[], tier: SymbolTier, count: number) => boolean {
  if (mode === 'left-to-right') {
    return (symbols, tier, count) => {
      let run = 0
      while (run < symbols.length && symbols[run] === tier) run++
      return run === count
    }
  }
  return (symbols, tier, count) => symbols.filter((symbol) => symbol === tier).length === count
}

/**
 * Evaluate the paylines a spin was staked on. The grid is reel-major:
 * `grid[reel][row]`. Wins from separate lines add, which is what makes a
 * multi-line machine different from several single-line ones.
 *
 * Only the first `linesPlayed` paylines are evaluated. Lines are bought in
 * order — the same order a cabinet lights its line numbers in — so a player
 * who paid for three lines cannot be paid on the fourth. Unplayed lines are
 * absent from the result rather than present with a zero win: they did not
 * lose, they were not in play.
 */
export function evaluateGrid(
  grid: SymbolTier[][],
  config: SlotConfiguration = getSlotConfiguration(),
  linesPlayed: number = config.paylines.length
): { win: number; lines: LineOutcome[] } {
  const lines = config.paylines.slice(0, linesPlayed).map((payline) => {
    const symbols = payline.rows.map((row, reel) => grid[reel][row])
    const { win, ruleId } = evaluate(symbols, config)
    return { lineId: payline.id, win, ruleId }
  })
  return { win: lines.reduce((sum, line) => sum + line.win, 0), lines }
}

/**
 * Display copy of the rule table, with every payout scaled by the player's
 * stake multiplier.
 *
 * Scaling here rather than in the renderer keeps one source of truth: the
 * table on screen is the table the evaluator pays from, at the same
 * multiplier. Odds are untouched — a bigger stake buys bigger payouts, not
 * better chances.
 */
export function getPayoutTable(
  multiplier = 1,
  config: SlotConfiguration = getSlotConfiguration()
): PayoutLine[] {
  const top = jackpotRuleId(config)
  const lines: PayoutLine[] = config.payouts.map((rule) => {
    const p = chanceOf(config, rule.tier)
    const filler = config.reelCount - rule.count
    return {
      id: rule.id,
      // e.g. "T6 T6 T6" or "T6 T6 —" — the wildcard covers the other reels
      label: [...Array(rule.count).fill(rule.tier), ...Array(filler).fill('—')].join(' '),
      win: rule.win * multiplier,
      jackpot: rule.id === top,
      probability: chanceOfRun(config, p, rule.count)
    }
  })

  const covered = lines.reduce((sum, line) => sum + line.probability, 0)
  lines.push({
    id: NO_MATCH,
    label: 'all different',
    win: 0,
    jackpot: false,
    probability: 1 - covered
  })
  return lines
}
