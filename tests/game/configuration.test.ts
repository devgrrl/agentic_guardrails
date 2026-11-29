import { describe, expect, it } from 'vitest'
import {
  CHALLENGE_CONFIGURATION,
  chanceOf,
  EXTENDED_CONFIGURATION,
  getSlotConfiguration,
  totalWeight
} from '../../src/main/game/configuration'
import type { SlotConfiguration } from '../../src/main/game/configuration'
import { GameEngine } from '../../src/main/game/engine'
import { evaluate, evaluateGrid, getPayoutTable, NO_MATCH } from '../../src/main/game/rules'
import type { PersistencePort } from '../../src/main/game/types'
import type { SymbolTier } from '../../src/shared/types'

/**
 * These tests exist to prove one claim: the engine consumes a configuration
 * and contains no knowledge that three reels or one payline are special.
 *
 * The strongest evidence is negative — the challenge configuration's economy
 * is asserted exhaustively in rules.test.ts and must not move. What follows
 * checks that a *different* configuration runs through the same code.
 */

const noopPersistence = (): PersistencePort => ({
  getOrCreatePlayer: () => ({ playerId: 1 }),
  startGame: () => ({ gameId: 1 }),
  recordSpin: (): void => {},
  recordTopUp: (): void => {},
  endGame: (): void => {}
})

/** rng stub replaying a fixed sequence */
const rngSequence = (values: number[]): (() => number) => {
  let i = 0
  return () => values[i++ % values.length]
}

/** Deterministic pseudo-random stream, for Monte Carlo runs that must repeat */
const seeded = (seed: number): (() => number) => {
  let x = seed
  return () => {
    x = (x * 1664525 + 1013904223) % 4294967296
    return x / 4294967296
  }
}

describe('configuration selection', () => {
  it('defaults to the challenge machine', () => {
    expect(getSlotConfiguration().id).toBe('challenge')
    expect(getSlotConfiguration(undefined).id).toBe('challenge')
  })

  it('selects a named configuration, and ignores an unknown one', () => {
    expect(getSlotConfiguration('extended').id).toBe('extended')
    expect(getSlotConfiguration('nonsense').id).toBe('challenge')
  })

  it('the challenge machine is exactly what the brief asks for', () => {
    expect(CHALLENGE_CONFIGURATION).toMatchObject({
      reelCount: 3,
      rows: 1,
      spinCost: 10,
      startCoins: 100
    })
    expect(CHALLENGE_CONFIGURATION.paylines).toHaveLength(1)
    expect(CHALLENGE_CONFIGURATION.symbols).toHaveLength(6)
  })

  it('the extended machine exercises what the challenge one cannot', () => {
    expect(EXTENDED_CONFIGURATION.reelCount).toBeGreaterThan(3)
    expect(EXTENDED_CONFIGURATION.rows).toBeGreaterThan(1)
    expect(EXTENDED_CONFIGURATION.paylines.length).toBeGreaterThan(1)
    expect(EXTENDED_CONFIGURATION.symbols).toHaveLength(9)
  })
})

describe('configuration integrity', () => {
  const configs: SlotConfiguration[] = [CHALLENGE_CONFIGURATION, EXTENDED_CONFIGURATION]

  for (const config of configs) {
    describe(config.id, () => {
      it('every payline covers every reel and stays inside the visible rows', () => {
        for (const line of config.paylines) {
          expect(line.rows).toHaveLength(config.reelCount)
          for (const row of line.rows) {
            expect(row).toBeGreaterThanOrEqual(0)
            expect(row).toBeLessThan(config.rows)
          }
        }
      })

      it('every payout names a symbol the machine actually has', () => {
        const tiers = new Set(config.symbols.map((s) => s.tier))
        for (const rule of config.payouts) {
          expect(tiers.has(rule.tier)).toBe(true)
          expect(rule.count).toBeGreaterThanOrEqual(2)
          expect(rule.count).toBeLessThanOrEqual(config.reelCount)
        }
      })

      it('payout rule ids are unique', () => {
        const ids = config.payouts.map((rule) => rule.id)
        expect(new Set(ids).size).toBe(ids.length)
      })

      it('symbol probabilities sum to one', () => {
        const total = config.symbols.reduce((sum, s) => sum + chanceOf(config, s.tier), 0)
        expect(total).toBeCloseTo(1, 10)
        expect(totalWeight(config)).toBeGreaterThan(0)
      })

      it('published odds match the frequencies the machine actually produces', () => {
        // Summing the published column proves nothing: getPayoutTable builds
        // the catch-all row as 1 - covered, so it totals 1 by construction.
        // Simulating and comparing per rule is what makes this a real check.
        const engine = new GameEngine(noopPersistence(), Math.random, config)
        engine.newGame('Ada')
        const spins = 60000
        const seen = new Map<string, number>()
        // Counted rather than assumed: the engine lowers the line count when
        // the balance cannot cover it, so the number of lines a run produces
        // is not the number of spins times the machine's payline count.
        let observedLines = 0
        for (let i = 0; i < spins; i++) {
          if (!engine.getState().canSpin) engine.insertCredits()
          for (const line of engine.spin().lines) {
            seen.set(line.ruleId, (seen.get(line.ruleId) ?? 0) + 1)
            observedLines++
          }
        }

        for (const line of getPayoutTable(1, config)) {
          // Only rules common enough for a simulation of this size to resolve
          if (line.probability < 0.002) continue
          const observed = (seen.get(line.id) ?? 0) / observedLines
          expect(observed).toBeGreaterThan(line.probability * 0.75)
          expect(observed).toBeLessThan(line.probability * 1.25)
        }
      })

      it('the table ends with the catch-all row', () => {
        const table = getPayoutTable(1, config)
        expect(table[table.length - 1].id).toBe(NO_MATCH)
      })

      it('the engine generates a grid matching the configured shape', () => {
        const engine = new GameEngine(noopPersistence(), Math.random, config)
        engine.newGame('Ada')
        const result = engine.spin()
        expect(result.reels).toHaveLength(config.reelCount)
        for (const reel of result.reels) expect(reel).toHaveLength(config.rows)
        expect(result.lines).toHaveLength(config.paylines.length)
      })

      it('every generated symbol belongs to the configured set', () => {
        const engine = new GameEngine(noopPersistence(), Math.random, config)
        engine.newGame('Ada')
        const allowed = new Set(config.symbols.map((s) => s.tier))
        for (let spin = 0; spin < 40; spin++) {
          if (!engine.getState().canSpin) engine.insertCredits()
          for (const reel of engine.spin().reels) {
            for (const tier of reel) expect(allowed.has(tier)).toBe(true)
          }
        }
      })
    })
  }
})

describe('multi-line evaluation', () => {
  const config = EXTENDED_CONFIGURATION

  /** A 5x3 grid where every position is the same tier */
  const uniform = (tier: SymbolTier): SymbolTier[][] =>
    Array.from({ length: config.reelCount }, () => Array.from({ length: config.rows }, () => tier))

  it('adds the wins of separate paylines', () => {
    const { win, lines } = evaluateGrid(uniform('T1'), config)
    expect(lines).toHaveLength(5)
    // Every line is five T1s, so every line pays the same five-of-a-kind rule
    for (const line of lines) expect(line.ruleId).toBe('5x-T1')
    expect(win).toBe(lines[0].win * 5)
  })

  it('pays nothing when no line qualifies', () => {
    const grid: SymbolTier[][] = [
      ['T1', 'T2', 'T3'],
      ['T4', 'T5', 'T6'],
      ['T7', 'T8', 'T9'],
      ['T1', 'T3', 'T5'],
      ['T2', 'T4', 'T6']
    ]
    const { win, lines } = evaluateGrid(grid, config)
    expect(win).toBe(0)
    for (const line of lines) expect(line.ruleId).toBe(NO_MATCH)
  })

  it('a diagonal pays when the straight lines do not', () => {
    // The V line takes rows [0,1,2,1,0]. T9 sits exactly on those positions;
    // every other position is chosen so no straight line reaches three alike.
    const grid: SymbolTier[][] = [
      ['T9', 'T1', 'T2'],
      ['T3', 'T9', 'T4'],
      ['T5', 'T6', 'T9'],
      ['T7', 'T9', 'T8'],
      ['T9', 'T1', 'T3']
    ]
    const { lines } = evaluateGrid(grid, config)
    const v = lines.find((line) => line.lineId === 'line-4')
    expect(v?.ruleId).toBe('5x-T9')
    expect(lines.find((line) => line.lineId === 'line-1')?.ruleId).toBe(NO_MATCH)
  })

  it('longer runs pay more than shorter ones for the same symbol', () => {
    const five = config.payouts.find((r) => r.id === '5x-T9')!.win
    const four = config.payouts.find((r) => r.id === '4x-T9')!.win
    const three = config.payouts.find((r) => r.id === '3x-T9')!.win
    expect(five).toBeGreaterThan(four)
    expect(four).toBeGreaterThan(three)
  })

  it('rarer symbols pay more than common ones for the same run length', () => {
    const rare = config.payouts.find((r) => r.id === '5x-T9')!.win
    const common = config.payouts.find((r) => r.id === '5x-T1')!.win
    expect(rare).toBeGreaterThan(common)
    expect(chanceOf(config, 'T9')).toBeLessThan(chanceOf(config, 'T1'))
  })
})

describe('switching machines', () => {
  it('swaps every dimension at once', () => {
    const engine = new GameEngine(noopPersistence(), Math.random, CHALLENGE_CONFIGURATION)
    engine.newGame('Ada')
    expect(engine.getState()).toMatchObject({ configurationId: 'challenge', reelCount: 3, rows: 1 })

    const after = engine.setConfiguration('extended')
    expect(after).toMatchObject({ configurationId: 'extended', reelCount: 5, rows: 3 })
    expect(after.paylines).toHaveLength(5)
    // Five lines at the base stake
    expect(after.bet).toBe(50)
    expect(engine.spin().reels).toHaveLength(5)
  })

  it('starts a fresh session rather than carrying a balance across', () => {
    const engine = new GameEngine(noopPersistence(), Math.random, CHALLENGE_CONFIGURATION)
    engine.newGame('Ada')
    engine.insertCredits()
    expect(engine.getState().coins).toBe(200)

    // Stake and symbol set both change, so a carried balance would be meaningless
    expect(engine.setConfiguration('extended').coins).toBe(100)
  })

  it('keeps the player', () => {
    const engine = new GameEngine(noopPersistence(), Math.random, CHALLENGE_CONFIGURATION)
    engine.newGame('Ada')
    expect(engine.setConfiguration('extended').playerName).toBe('Ada')
  })

  it('rejects a machine that does not exist', () => {
    const engine = new GameEngine(noopPersistence(), Math.random, CHALLENGE_CONFIGURATION)
    engine.newGame('Ada')
    expect(() => engine.setConfiguration('roulette')).toThrow(/unknown machine/i)
  })

  it('offers both machines to the renderer, so the switch invents no list', () => {
    const engine = new GameEngine(noopPersistence(), Math.random, CHALLENGE_CONFIGURATION)
    const ids = engine.newGame('Ada').configurations.map((c) => c.id)
    expect(ids).toEqual(['challenge', 'extended'])
  })
})

describe('match modes', () => {
  const ext = EXTENDED_CONFIGURATION

  it('the classic machine pays matching symbols in any position', () => {
    expect(CHALLENGE_CONFIGURATION.matchMode).toBe('anywhere')
    // T1 _ T1 is a pair on a classic three-reeler
    expect(evaluate(['T1', 'T6', 'T1'], CHALLENGE_CONFIGURATION).ruleId).toBe('pair-T1')
    expect(evaluate(['T1', 'T1', 'T6'], CHALLENGE_CONFIGURATION).ruleId).toBe('pair-T1')
  })

  it('the five-reel machine requires a run from the leftmost reel', () => {
    expect(ext.matchMode).toBe('left-to-right')
    // Four T9s, but the run from reel 1 is only two long
    expect(evaluate(['T9', 'T9', 'T1', 'T9', 'T9'], ext).ruleId).toBe('2x-T9')
    // The same four, now consecutive from the left
    expect(evaluate(['T9', 'T9', 'T9', 'T9', 'T1'], ext).ruleId).toBe('4x-T9')
  })

  it('a run that does not start on reel 1 pays nothing', () => {
    expect(evaluate(['T1', 'T9', 'T9', 'T9', 'T9'], ext).ruleId).toBe(NO_MATCH)
  })

  it('a full line pays the longest rule, never a shorter one', () => {
    expect(evaluate(['T9', 'T9', 'T9', 'T9', 'T9'], ext).ruleId).toBe('5x-T9')
  })

  it('only premium symbols pay a two-run', () => {
    expect(evaluate(['T9', 'T9', 'T1', 'T2', 'T3'], ext).ruleId).toBe('2x-T9')
    // T1 is not premium, so two of them is nothing
    expect(evaluate(['T1', 'T1', 'T2', 'T3', 'T4'], ext).ruleId).toBe(NO_MATCH)
  })

  it('published odds follow the match mode', () => {
    // Left-to-right runs can sit in only one place, so a short run is
    // p^count * (1-p) rather than the binomial the classic machine uses.
    const table = getPayoutTable(1, ext)
    const threeT9 = table.find((line) => line.id === '3x-T9')!
    const p = chanceOf(ext, 'T9')
    expect(threeT9.probability).toBeCloseTo(p ** 3 * (1 - p), 12)

    const fiveT9 = table.find((line) => line.id === '5x-T9')!
    expect(fiveT9.probability).toBeCloseTo(p ** 5, 14)
  })
})

describe('extended machine economy', () => {
  const config = EXTENDED_CONFIGURATION

  /**
   * Monte Carlo rather than exhaustive: 9^15 grids cannot be enumerated. A
   * fixed seed keeps it deterministic, and the band is wide enough that only
   * a real economy change trips it.
   *
   * This test exists because it was missing: the extended machine originally
   * charged a one-line stake for five lines and returned ~398% RTP, which
   * only the structural assertions above were watching for, and they cannot
   * see it.
   */
  it('returns less than it takes, so the machine can be lost', () => {
    const rng = seeded(20260821)
    const engine = new GameEngine(noopPersistence(), rng, config)
    engine.newGame('Ada')

    const spins = 200000
    let staked = 0
    let paid = 0
    for (let i = 0; i < spins; i++) {
      if (!engine.getState().canSpin) engine.insertCredits()
      const result = engine.spin()
      // Sum the bet the engine actually charged. It lowers the stake when
      // the balance runs short, so a fixed multiplicand would be measuring
      // returns against money that was never put in.
      staked += result.bet
      paid += result.win
    }

    const rtp = paid / staked
    expect(rtp).toBeGreaterThan(0.6)
    expect(rtp).toBeLessThan(0.95)
  })

  it('charges one base stake per payline', () => {
    const engine = new GameEngine(noopPersistence(), Math.random, config)
    const state = engine.newGame('Ada')
    expect(state.bet).toBe(config.spinCost * config.paylines.length)
  })

  it('the challenge machine still costs exactly its base stake', () => {
    const engine = new GameEngine(noopPersistence(), Math.random, CHALLENGE_CONFIGURATION)
    expect(engine.newGame('Ada').bet).toBe(10)
  })
})

describe('choosing how many lines to play', () => {
  const config = EXTENDED_CONFIGURATION
  const lineCount = config.paylines.length

  it('comes up with every line lit', () => {
    const engine = new GameEngine(noopPersistence(), Math.random, config)
    const state = engine.newGame('Ada')
    expect(state.linesPlayed).toBe(lineCount)
    expect(state.bet).toBe(config.spinCost * lineCount)
  })

  it('charges one base stake per line played, at the chosen multiplier', () => {
    const engine = new GameEngine(noopPersistence(), Math.random, config)
    engine.newGame('Ada')
    expect(engine.setLines(3).bet).toBe(config.spinCost * 3)
    expect(engine.setBetMultiplier(2).bet).toBe(config.spinCost * 3 * 2)
    expect(engine.setLines(1).bet).toBe(config.spinCost * 1 * 2)
  })

  it('rejects a line count the machine does not have, or is not a whole number', () => {
    const engine = new GameEngine(noopPersistence(), Math.random, config)
    engine.newGame('Ada')
    for (const bad of [0, -1, lineCount + 1, 1.5, Number.NaN]) {
      expect(() => engine.setLines(bad)).toThrow(/whole number from 1 to/i)
    }
    // The rejected calls left the session alone
    expect(engine.getState().linesPlayed).toBe(lineCount)
  })

  it('rejects a line count the balance cannot cover', () => {
    const engine = new GameEngine(noopPersistence(), Math.random, config)
    engine.newGame('Ada')
    engine.setBetMultiplier(2)
    // 100 credits: five lines at 2x is 100, and the tenth multiplier is not
    expect(() => engine.setBetMultiplier(10)).toThrow(/not enough credits/i)
    expect(engine.setLines(5).bet).toBe(100)
  })

  it('pays only the lines that were staked', () => {
    // Every reel lands on T1, so every payline is a five-run and would pay
    const engine = new GameEngine(noopPersistence(), rngSequence([0]), config)
    engine.newGame('Ada')

    const all = engine.spin()
    expect(all.lines).toHaveLength(lineCount)

    engine.setLines(1)
    const one = engine.spin()
    expect(one.lines).toHaveLength(1)
    expect(one.lines[0].lineId).toBe(config.paylines[0].id)
    // One line staked, one line paid: a fifth of the stake and a fifth of the win
    expect(one.bet).toBe(all.bet / lineCount)
    expect(one.win).toBe(all.win / lineCount)
  })

  it('lines are bought in order, so line 2 is never live before line 1', () => {
    const engine = new GameEngine(noopPersistence(), rngSequence([0]), config)
    engine.newGame('Ada')
    engine.setLines(3)
    expect(engine.spin().lines.map((line) => line.lineId)).toEqual(
      config.paylines.slice(0, 3).map((payline) => payline.id)
    )
  })

  it('per-line RTP does not move with the number of lines played', () => {
    // The point of the feature: fewer lines is a cheaper spin with fewer ways
    // to win, not a worse-value one. Same seed, same reels, both counts.
    const perLineReturn = (lines: number): number => {
      const engine = new GameEngine(noopPersistence(), seeded(20260821), config)
      engine.newGame('Ada')
      engine.setLines(lines)
      let staked = 0
      let paid = 0
      const spins = 50000
      for (let i = 0; i < spins; i++) {
        if (!engine.getState().canSpin) engine.insertCredits()
        const result = engine.spin()
        staked += result.bet
        paid += result.win
      }
      return paid / staked
    }
    expect(perLineReturn(1)).toBeCloseTo(perLineReturn(lineCount), 1)
  })

  it('drops the stake before it drops a line, and is game over below one', () => {
    // Every reel is uniform and reels 1 and 2 differ, so every payline reads
    // T1 T2 T1 T2 T1 — a left-to-right run of one, which no rule pays. The
    // sequence is fifteen long, exactly one grid, so every spin is this one.
    const losing = [0, 0, 0, 0.25, 0.25, 0.25, 0, 0, 0, 0.25, 0.25, 0.25, 0, 0, 0]
    const engine = new GameEngine(noopPersistence(), rngSequence(losing), config)
    engine.newGame('Ada')
    engine.setLines(3)
    engine.setBetMultiplier(2)
    expect(engine.getState().bet).toBe(60)

    // 100 - 60 = 40: three lines at 2x no longer fits, three at 1x does, so
    // the stake gives way and the player keeps the lines they chose.
    expect(engine.spin()).toMatchObject({ win: 0, coins: 40 })
    expect(engine.getState()).toMatchObject({ multiplier: 1, linesPlayed: 3, bet: 30 })

    // 40 - 30 = 10, which no multiplier can stretch across three lines, so
    // now the lines give way — down to the one the balance still covers.
    expect(engine.spin()).toMatchObject({ win: 0, coins: 10 })
    expect(engine.getState()).toMatchObject({
      multiplier: 1,
      linesPlayed: 1,
      bet: 10,
      canSpin: true,
      isGameOver: false
    })

    // One line at 1x is the cheapest spin the machine takes; below it the
    // game is over, where before this change it ended with 49 credits left.
    expect(engine.spin()).toMatchObject({ win: 0, coins: 0, isGameOver: true })
  })

  it('the single-line machine has no choice to offer', () => {
    const engine = new GameEngine(noopPersistence(), Math.random, CHALLENGE_CONFIGURATION)
    expect(engine.newGame('Ada').linesPlayed).toBe(1)
    expect(() => engine.setLines(2)).toThrow(/whole number from 1 to 1/i)
  })
})

describe('the challenge configuration is unchanged by generalisation', () => {
  it('a single-row machine evaluates exactly as the old flat evaluator did', () => {
    // These are the amounts asserted throughout rules.test.ts
    expect(evaluate(['T6', 'T6', 'T6'])).toEqual({ win: 500, ruleId: 'three-T6' })
    expect(evaluate(['T1', 'T1', 'T6'])).toEqual({ win: 12, ruleId: 'pair-T1' })
    expect(evaluate(['T1', 'T2', 'T3'])).toEqual({ win: 0, ruleId: NO_MATCH })
  })

  it('a one-row grid and a flat line agree', () => {
    const grid: SymbolTier[][] = [['T5'], ['T5'], ['T2']]
    expect(evaluateGrid(grid, CHALLENGE_CONFIGURATION).win).toBe(
      evaluate(['T5', 'T5', 'T2'], CHALLENGE_CONFIGURATION).win
    )
  })

  it('running the extended machine does not disturb the default', () => {
    const engine = new GameEngine(noopPersistence(), rngSequence([0.5]), EXTENDED_CONFIGURATION)
    engine.newGame('Ada')
    engine.spin()
    expect(getSlotConfiguration().id).toBe('challenge')
    expect(evaluate(['T6', 'T6', 'T6'])).toEqual({ win: 500, ruleId: 'three-T6' })
  })
})
