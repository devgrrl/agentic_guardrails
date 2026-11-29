import { describe, expect, it } from 'vitest'
import {
  BET_MULTIPLIERS,
  pickTier,
  SPIN_COST,
  TIER_WEIGHTS,
  TOTAL_WEIGHT
} from '../../src/main/game/config'
import { evaluate, getPayoutTable, NO_MATCH } from '../../src/main/game/rules'
import type { SymbolTier } from '../../src/shared/types'

const TIERS: SymbolTier[] = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6']

// The challenge machine's six tiers; the type allows nine.
const THREE_WINS: Partial<Record<SymbolTier, number>> = {
  T1: 30,
  T2: 40,
  T3: 50,
  T4: 60,
  T5: 100,
  T6: 500
}

const PAIR_WINS: Partial<Record<SymbolTier, number>> = {
  T1: 12,
  T2: 15,
  T3: 17,
  T4: 17,
  T5: 19,
  T6: 21
}

describe('evaluate — three of a kind', () => {
  for (const tier of TIERS) {
    it(`3x ${tier} pays ${THREE_WINS[tier]}`, () => {
      expect(evaluate([tier, tier, tier])).toEqual({
        win: THREE_WINS[tier],
        ruleId: `three-${tier}`
      })
    })
  }
})

describe('evaluate — pairs', () => {
  for (const tier of TIERS) {
    const filler: SymbolTier = tier === 'T1' ? 'T2' : 'T1'
    it(`2x ${tier} + ${filler} pays ${PAIR_WINS[tier]}`, () => {
      expect(evaluate([tier, filler, tier])).toEqual({
        win: PAIR_WINS[tier],
        ruleId: `pair-${tier}`
      })
    })
  }

  it('precedence: [T1, T1, T6] pays the T1 pair, not anything T6-related', () => {
    expect(evaluate(['T1', 'T1', 'T6'])).toEqual({ win: 12, ruleId: 'pair-T1' })
  })

  it('pair position does not matter', () => {
    expect(evaluate(['T5', 'T2', 'T5'])).toEqual({ win: 19, ruleId: 'pair-T5' })
    expect(evaluate(['T2', 'T5', 'T5'])).toEqual({ win: 19, ruleId: 'pair-T5' })
    expect(evaluate(['T5', 'T5', 'T2'])).toEqual({ win: 19, ruleId: 'pair-T5' })
  })

  it('a triple still beats the pair rule for the same tier', () => {
    expect(evaluate(['T5', 'T5', 'T5'])).toEqual({ win: 100, ruleId: 'three-T5' })
  })
})

describe('evaluate — no match', () => {
  it('three different symbols pay 0', () => {
    expect(evaluate(['T1', 'T2', 'T3'])).toEqual({ win: 0, ruleId: 'no-match' })
    expect(evaluate(['T4', 'T5', 'T6'])).toEqual({ win: 0, ruleId: 'no-match' })
  })
})

describe('payout table', () => {
  it('exposes every rule with its win amount', () => {
    const table = getPayoutTable()
    expect(table).toHaveLength(13) // 6 triples + 6 pairs + no-match
    expect(table[0]).toMatchObject({ id: 'three-T6', label: 'T6 T6 T6', win: 500 })
    expect(table[table.length - 1]).toMatchObject({
      id: 'no-match',
      label: 'all different',
      win: 0
    })
  })

  // A line matching no rule must resolve to the no-match outcome rather than
  // falling off the end of the rule list.
  it('an unmatched line resolves to no-match', () => {
    expect(evaluate(['T1', 'T2', 'T3'])).toEqual({ win: 0, ruleId: NO_MATCH })
    expect(getPayoutTable()[getPayoutTable().length - 1].id).toBe(NO_MATCH)
  })
})

/**
 * Walks all 6³ = 216 reel outcomes, weighting each by its probability and
 * scoring it with the real evaluator — so this measures the shipped rules
 * and weights rather than restating the arithmetic.
 */
function outcomeDistribution(): { probability: number; win: number; ruleId: string }[] {
  const chance = new Map(TIER_WEIGHTS.map(({ tier, weight }) => [tier, weight / TOTAL_WEIGHT]))
  const outcomes: { probability: number; win: number; ruleId: string }[] = []
  for (const a of TIERS) {
    for (const b of TIERS) {
      for (const c of TIERS) {
        const { win, ruleId } = evaluate([a, b, c])
        outcomes.push({
          probability: chance.get(a)! * chance.get(b)! * chance.get(c)!,
          win,
          ruleId
        })
      }
    }
  }
  return outcomes
}

const expectedReturn = (): number =>
  outcomeDistribution().reduce((sum, o) => sum + o.probability * o.win, 0)

const chanceOf = (predicate: (ruleId: string) => boolean): number =>
  outcomeDistribution().reduce((sum, o) => sum + (predicate(o.ruleId) ? o.probability : 0), 0)

describe('payout math — return to player', () => {
  it('every outcome is accounted for exactly once', () => {
    const total = outcomeDistribution().reduce((sum, o) => sum + o.probability, 0)
    expect(total).toBeCloseTo(1, 10)
  })

  it('RTP is ~91%, i.e. the house keeps an edge', () => {
    const rtp = expectedReturn() / SPIN_COST
    // Documented in rules.ts: 9.11 coins returned per 10-coin spin
    expect(expectedReturn()).toBeCloseTo(9.105, 3)
    expect(rtp).toBeGreaterThan(0.85)
    expect(rtp).toBeLessThan(0.95)
  })

  it('outcome frequencies match the tuning notes', () => {
    expect(chanceOf((id) => id.startsWith('pair-'))).toBeCloseTo(0.4866, 4)
    expect(chanceOf((id) => id.startsWith('three-'))).toBeCloseTo(0.052, 4)
    expect(chanceOf((id) => id === 'no-match')).toBeCloseTo(0.4614, 4)
  })

  it('the jackpot is 1 in 15,625 and pays 500', () => {
    expect(chanceOf((id) => id === 'three-T6')).toBeCloseTo(1 / 15625, 10)
    expect(evaluate(['T6', 'T6', 'T6']).win).toBe(500)
  })

  it('the odds published on the paytable match the simulated outcomes', () => {
    const simulated = new Map<string, number>()
    for (const o of outcomeDistribution()) {
      simulated.set(o.ruleId, (simulated.get(o.ruleId) ?? 0) + o.probability)
    }
    for (const line of getPayoutTable()) {
      expect(line.probability).toBeCloseTo(simulated.get(line.id) ?? 0, 10)
    }
    const published = getPayoutTable().reduce((sum, l) => sum + l.probability, 0)
    expect(published).toBeCloseTo(1, 10)
  })

  it('pairs carry most of the payout, triples the minority', () => {
    const paidBy = (prefix: string): number =>
      outcomeDistribution().reduce(
        (sum, o) => sum + (o.ruleId.startsWith(prefix) ? o.probability * o.win : 0),
        0
      )
    expect(paidBy('pair-')).toBeCloseTo(7.109, 3)
    expect(paidBy('three-')).toBeCloseTo(1.996, 3)
  })
})

describe('bet multiplier', () => {
  it('scales every payout and leaves the odds alone', () => {
    const base = getPayoutTable()
    for (const m of BET_MULTIPLIERS) {
      const scaled = getPayoutTable(m)
      expect(scaled).toHaveLength(base.length)
      scaled.forEach((line, i) => {
        expect(line.id).toBe(base[i].id)
        expect(line.win).toBe(base[i].win * m)
        expect(line.probability).toBe(base[i].probability)
      })
    }
  })

  it('leaves RTP identical at every stake, so a bigger bet buys no edge', () => {
    // Stake and payout scale by the same factor, so the ratio cannot move.
    const baseRtp = expectedReturn() / SPIN_COST
    for (const m of BET_MULTIPLIERS) {
      const scaledReturn = outcomeDistribution().reduce(
        (sum, o) => sum + o.probability * o.win * m,
        0
      )
      expect(scaledReturn / (SPIN_COST * m)).toBeCloseTo(baseRtp, 10)
    }
  })

  it('keeps every scaled payout a whole number of credits', () => {
    for (const m of BET_MULTIPLIERS) {
      for (const line of getPayoutTable(m)) {
        expect(Number.isInteger(line.win)).toBe(true)
      }
    }
  })
})

describe('pickTier — cumulative-weight bucket boundaries', () => {
  // Weights: T1 30, T2 25, T3 18, T4 14, T5 9, T6 4 (total 100)
  // Buckets: [0,30) T1 · [30,55) T2 · [55,73) T3 · [73,87) T4 · [87,96) T5 · [96,100) T6
  const cases: Array<[number, SymbolTier]> = [
    [0.0, 'T1'],
    [0.299, 'T1'],
    [0.3, 'T2'],
    [0.549, 'T2'],
    [0.55, 'T3'],
    [0.729, 'T3'],
    [0.73, 'T4'],
    [0.869, 'T4'],
    [0.87, 'T5'],
    [0.959, 'T5'],
    [0.96, 'T6'],
    [0.99999, 'T6']
  ]

  for (const [roll, expected] of cases) {
    it(`rng ${roll} → ${expected}`, () => {
      expect(pickTier(() => roll)).toBe(expected)
    })
  }

  it('weights total 100', () => {
    expect(TOTAL_WEIGHT).toBe(100)
    expect(TIER_WEIGHTS.map(({ tier }) => tier)).toEqual(TIERS)
  })
})
