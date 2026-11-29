import { beforeEach, describe, expect, it } from 'vitest'
import { GameEngine } from '../../src/main/game/engine'
import type { PersistencePort } from '../../src/main/game/types'
import type { SymbolTier } from '../../src/shared/types'

/** rng stub that replays a fixed sequence of values */
function rngSequence(values: number[]): () => number {
  let i = 0
  return () => values[i++ % values.length]
}

// rng triplets producing known outcomes (see bucket table in rules.test.ts)
const LOSS = [0.0, 0.4, 0.99] // T1 T2 T6 — all different, win 0
const JACKPOT = [0.99, 0.99, 0.99] // T6 T6 T6 — the 500 jackpot
const PAIR_T1 = [0.0, 0.0, 0.99] // T1 T1 T6 — a pair, win 12

interface RecordedSpin {
  gameId: number
  playerId: number
  reels: SymbolTier[][]
  bet: number
  win: number
  balance: number
}

class StubPersistence implements PersistencePort {
  players = new Map<string, number>()
  spins: RecordedSpin[] = []
  endedGames: Array<{ gameId: number; endingBalance: number }> = []
  topUps: Array<{ gameId: number; playerId: number; amount: number; balance: number }> = []
  startedGames: Array<{ playerId: number; startingBalance: number }> = []
  failNextRecordSpin = false
  private nextPlayerId = 1
  private nextGameId = 1

  getOrCreatePlayer(name: string): { playerId: number } {
    if (!this.players.has(name)) this.players.set(name, this.nextPlayerId++)
    return { playerId: this.players.get(name)! }
  }

  startGame(playerId: number, startingBalance: number): { gameId: number } {
    this.startedGames.push({ playerId, startingBalance })
    return { gameId: this.nextGameId++ }
  }

  recordSpin(spin: RecordedSpin): void {
    if (this.failNextRecordSpin) {
      this.failNextRecordSpin = false
      throw new Error('disk on fire')
    }
    this.spins.push(spin)
  }

  recordTopUp(topUp: { gameId: number; playerId: number; amount: number; balance: number }): void {
    this.topUps.push(topUp)
  }

  endGame(gameId: number, endingBalance: number): void {
    this.endedGames.push({ gameId, endingBalance })
  }
}

describe('GameEngine', () => {
  let persistence: StubPersistence

  beforeEach(() => {
    persistence = new StubPersistence()
  })

  it('newGame starts at 100 coins, spinnable, not game over', () => {
    const engine = new GameEngine(persistence)
    const state = engine.newGame('Ada')
    expect(state).toEqual({
      playerName: 'Ada',
      coins: 100,
      canSpin: true,
      isGameOver: false,
      spinCost: 10,
      startCoins: 100,
      bet: 10,
      multiplier: 1,
      // The classic machine has one payline, so it is always fully played
      linesPlayed: 1,
      betMultipliers: [1, 2, 5, 10],
      // The challenge machine's shape, surfaced so the renderer assumes nothing
      reelCount: 3,
      rows: 1,
      paylines: [{ id: 'line-1', label: 'centre', rows: [0, 0, 0] }],
      configurationId: 'challenge',
      configurations: [
        { id: 'challenge', name: '3 reel' },
        { id: 'extended', name: '5 reel' }
      ]
    })
    expect(persistence.startedGames).toEqual([{ playerId: 1, startingBalance: 100 }])
  })

  it('newGame rejects an empty name', () => {
    const engine = new GameEngine(persistence)
    expect(() => engine.newGame('   ')).toThrow(/name/i)
  })

  it('spinning before newGame is rejected', () => {
    const engine = new GameEngine(persistence)
    expect(() => engine.spin()).toThrow(/no active game/i)
  })

  it('a losing spin deducts exactly the bet', () => {
    const engine = new GameEngine(persistence, rngSequence(LOSS))
    engine.newGame('Ada')
    const result = engine.spin()
    expect(result).toEqual({
      reels: [['T1'], ['T2'], ['T6']],
      lines: [{ lineId: 'line-1', win: 0, ruleId: 'no-match' }],
      kind: 'none',
      bet: 10,
      win: 0,
      multiplier: 1,
      coins: 90,
      ruleId: 'no-match',
      isGameOver: false
    })
    expect(engine.getState().coins).toBe(90)
  })

  it('a winning spin deducts the bet and credits the win', () => {
    const engine = new GameEngine(persistence, rngSequence(JACKPOT))
    engine.newGame('Ada')
    const result = engine.spin()
    expect(result.win).toBe(500)
    expect(result.coins).toBe(590) // 100 - 10 + 500
    expect(result.ruleId).toBe('three-T6')
  })

  it('every spin is persisted with the post-spin balance', () => {
    const engine = new GameEngine(persistence, rngSequence(PAIR_T1))
    engine.newGame('Ada')
    engine.spin()
    expect(persistence.spins).toEqual([
      {
        gameId: 1,
        playerId: 1,
        reels: [['T1'], ['T1'], ['T6']],
        bet: 10,
        win: 12,
        balance: 102
      }
    ])
  })

  it('spin is allowed with exactly 10 coins and game over follows at < 10', () => {
    const engine = new GameEngine(persistence, rngSequence(LOSS))
    engine.newGame('Ada')
    for (let i = 0; i < 9; i++) engine.spin() // 100 → 10
    expect(engine.getState()).toMatchObject({ coins: 10, canSpin: true, isGameOver: false })

    const last = engine.spin() // 10 → 0
    expect(last.coins).toBe(0)
    expect(last.isGameOver).toBe(true)
    expect(engine.getState()).toMatchObject({ coins: 0, canSpin: false, isGameOver: true })
  })

  it('spinning with fewer than 10 coins is rejected without state change', () => {
    const engine = new GameEngine(persistence, rngSequence(LOSS))
    engine.newGame('Ada')
    for (let i = 0; i < 10; i++) engine.spin() // down to 0
    const spinsPersisted = persistence.spins.length
    expect(() => engine.spin()).toThrow(/not enough credits/i)
    expect(engine.getState().coins).toBe(0)
    expect(persistence.spins).toHaveLength(spinsPersisted)
  })

  it('persistence failure → spin rejected, no state transition', () => {
    const engine = new GameEngine(persistence, rngSequence(JACKPOT))
    engine.newGame('Ada')
    persistence.failNextRecordSpin = true
    expect(() => engine.spin()).toThrow('disk on fire')
    expect(engine.getState().coins).toBe(100)
    expect(persistence.spins).toHaveLength(0)

    // The engine recovers once persistence works again
    const result = engine.spin()
    expect(result.coins).toBe(590)
  })

  it('restart ends the current game with its balance and starts fresh at 100', () => {
    const engine = new GameEngine(persistence, rngSequence(LOSS))
    engine.newGame('Ada')
    engine.spin() // 90
    const state = engine.restart()
    expect(persistence.endedGames).toEqual([{ gameId: 1, endingBalance: 90 }])
    expect(state).toMatchObject({ playerName: 'Ada', coins: 100, canSpin: true, isGameOver: false })
    expect(persistence.startedGames).toHaveLength(2)
    // Same player, no duplicate row
    expect(persistence.players.size).toBe(1)
  })

  it('insertCredits adds 100 to the current balance without ending the game', () => {
    const engine = new GameEngine(persistence, rngSequence(LOSS))
    engine.newGame('Ada')
    engine.spin() // 90
    const state = engine.insertCredits()
    expect(state).toMatchObject({ coins: 190, canSpin: true, isGameOver: false })
    expect(persistence.endedGames).toHaveLength(0)
    expect(persistence.startedGames).toHaveLength(1)
  })

  it('a top-up is a persisted event, so player stats cannot fall behind', () => {
    const engine = new GameEngine(persistence, rngSequence(LOSS))
    engine.newGame('Ada')
    engine.insertCredits()
    expect(persistence.topUps).toEqual([{ gameId: 1, playerId: 1, amount: 100, balance: 200 }])
  })

  it('newGame closes an open session rather than leaking it', () => {
    const engine = new GameEngine(persistence, rngSequence(LOSS))
    engine.newGame('Ada')
    engine.spin() // 90
    engine.newGame('Bob')
    // the domain closed Ada's game itself; the caller did not have to
    expect(persistence.endedGames).toEqual([{ gameId: 1, endingBalance: 90 }])
    expect(persistence.startedGames).toHaveLength(2)
    expect(engine.getState()).toMatchObject({ playerName: 'Bob', coins: 100 })
  })

  it('insertCredits clears a game-over state', () => {
    const engine = new GameEngine(persistence, rngSequence(LOSS))
    engine.newGame('Ada')
    for (let i = 0; i < 10; i++) engine.spin() // down to 0, game over
    expect(engine.getState().isGameOver).toBe(true)
    const state = engine.insertCredits()
    expect(state).toMatchObject({ coins: 100, canSpin: true, isGameOver: false })
  })

  it('endSession closes the open game and is a no-op without one', () => {
    const engine = new GameEngine(persistence, rngSequence(LOSS))
    engine.endSession() // no session yet — must not throw
    engine.newGame('Ada')
    engine.spin()
    engine.endSession()
    expect(persistence.endedGames).toEqual([{ gameId: 1, endingBalance: 90 }])
    engine.endSession() // idempotent
    expect(persistence.endedGames).toHaveLength(1)
  })

  describe('bet multiplier', () => {
    it('starts at 1x and reports the base bet', () => {
      const engine = new GameEngine(persistence, rngSequence(LOSS))
      const state = engine.newGame('Ada')
      expect(state.multiplier).toBe(1)
      expect(state.bet).toBe(10)
      expect(state.betMultipliers).toEqual([1, 2, 5, 10])
    })

    it('scales the stake and the payout by the same factor', () => {
      const engine = new GameEngine(persistence, rngSequence(JACKPOT))
      engine.newGame('Ada')
      engine.setBetMultiplier(5)
      const result = engine.spin()
      expect(result.bet).toBe(50)
      expect(result.multiplier).toBe(5)
      expect(result.win).toBe(2500) // 500 at 1x
      expect(result.coins).toBe(2550) // 100 - 50 + 2500
    })

    it('persists the scaled bet and win, not the base amounts', () => {
      const engine = new GameEngine(persistence, rngSequence(PAIR_T1))
      engine.newGame('Ada')
      engine.setBetMultiplier(2)
      engine.spin()
      expect(persistence.spins[0]).toMatchObject({ bet: 20, win: 24, balance: 104 })
    })

    it('rejects a stake the balance cannot cover', () => {
      const engine = new GameEngine(persistence, rngSequence(LOSS))
      engine.newGame('Ada')
      engine.setBetMultiplier(10) // exactly the 100-credit balance
      engine.spin() // down to 0
      expect(() => engine.setBetMultiplier(10)).toThrow(/not enough credits/i)
    })

    it('rejects a multiplier that is not on the list', () => {
      const engine = new GameEngine(persistence, rngSequence(LOSS))
      engine.newGame('Ada')
      expect(() => engine.setBetMultiplier(3)).toThrow(/must be one of/i)
      expect(() => engine.setBetMultiplier(0)).toThrow(/must be one of/i)
    })

    it('drops the stake to what the balance can still cover after a spin', () => {
      const engine = new GameEngine(persistence, rngSequence(LOSS))
      engine.newGame('Ada')
      engine.setBetMultiplier(5) // 50 a spin
      engine.spin() // 100 -> 50
      expect(engine.getState().multiplier).toBe(5)
      engine.spin() // 50 -> 0, so 5x is no longer payable
      expect(engine.getState().multiplier).toBe(1)
    })

    it('game over is the base bet being unaffordable, not the current one', () => {
      const engine = new GameEngine(persistence, rngSequence(LOSS))
      engine.newGame('Ada')
      engine.setBetMultiplier(10)
      engine.spin() // 100 -> 0
      expect(engine.getState()).toMatchObject({ isGameOver: true, canSpin: false, multiplier: 1 })
    })

    it('the payout table follows the session stake', () => {
      const engine = new GameEngine(persistence, rngSequence(LOSS))
      engine.newGame('Ada')
      const atOne = engine.getPayoutTable()
      engine.setBetMultiplier(2)
      engine.getPayoutTable().forEach((line, i) => expect(line.win).toBe(atOne[i].win * 2))
    })

    it('a new game resets the stake to 1x', () => {
      const engine = new GameEngine(persistence, rngSequence(LOSS))
      engine.newGame('Ada')
      engine.setBetMultiplier(5)
      expect(engine.newGame('Ada').multiplier).toBe(1)
    })
  })
})
