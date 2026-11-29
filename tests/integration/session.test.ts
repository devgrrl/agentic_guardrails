import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { closeDatabase, getDatabase, initDatabase } from '../../src/main/persistence/database'
import { MIN_RANKED_SPINS } from '../../src/main/persistence/leaderboard'
import { registerIpcHandlers } from '../../src/main/ipc'
import type { InvokeEvent, IpcLike } from '../../src/main/ipc'
import type { WebContents } from 'electron'
import type {
  GameState,
  IpcChannel,
  PayoutLine,
  LeaderboardEntry,
  SpinHistoryEntry,
  SpinOutcome
} from '../../src/shared/types'

/**
 * End-to-end through every layer below the renderer:
 *
 *   preload channel name -> IPC handler -> engine -> SQLite
 *
 * The renderer is replaced by invoking the same channels the preload bridge
 * calls, with the real database writing to a temp file. Everything else —
 * handlers, argument validation, sender guard, engine, SQL — is production code.
 *
 * Runs under Electron's Node (see `yarn test:e2e`) because better-sqlite3 is
 * compiled against Electron's ABI.
 */

/**
 * Stands in for ipcMain, capturing handlers so the test can invoke them.
 *
 * The handler store is heterogeneous by nature — one map holding eight
 * different signatures — so it is the one place a result type cannot be
 * named. Each `invoke` call names the type it expects instead.
 */
class FakeIpc implements IpcLike {
  private handlers = new Map<IpcChannel, (event: InvokeEvent, ...args: unknown[]) => unknown>()

  handle<TResult>(
    channel: IpcChannel,
    listener: (event: InvokeEvent, ...args: unknown[]) => TResult
  ): void {
    this.handlers.set(channel, listener)
  }

  invoke<T>(channel: IpcChannel, sender: WebContents, ...args: unknown[]): T {
    const handler = this.handlers.get(channel)
    if (!handler) throw new Error(`no handler registered for ${channel}`)
    return handler({ sender }, ...args) as T
  }

  get channels(): IpcChannel[] {
    return [...this.handlers.keys()].sort()
  }
}

/**
 * Senders to compare by identity. The guard never calls a WebContents
 * method, so bare objects standing in for them are enough — they only have
 * to be distinct from each other.
 */
const TRUSTED = {} as WebContents
const UNTRUSTED = {} as WebContents
let dir: string
let ipc: FakeIpc

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'slot-e2e-'))
  initDatabase(join(dir, 'test.db'))
  ipc = new FakeIpc()
  registerIpcHandlers(ipc, (event) => event.sender === TRUSTED)
})

afterAll(() => {
  closeDatabase()
  rmSync(dir, { recursive: true, force: true })
})

const call = <T>(channel: IpcChannel, ...args: unknown[]): T =>
  ipc.invoke<T>(channel, TRUSTED, ...args)

describe('a session, end to end', () => {
  it('exposes exactly the channels the preload bridge calls', () => {
    // Keeps preload and main from drifting apart
    expect(ipc.channels).toEqual([
      'game:end-session',
      'game:history',
      'game:insert-credits',
      'game:new',
      'game:paytable',
      'game:restart',
      'game:set-bet',
      'game:set-configuration',
      'game:set-lines',
      'game:spin',
      'leaderboard:get'
    ])
  })

  it('rejects invocations from an untrusted sender', () => {
    expect(() => ipc.invoke('game:new', UNTRUSTED, 'mallory')).toThrow(/untrusted sender/i)
  })

  it('validates arguments arriving over IPC', () => {
    expect(() => call('game:new', 42)).toThrow(/must be a string/i)
    expect(() => call('game:new', '   ')).toThrow(/must not be empty/i)
    expect(() => call('game:new', 'x'.repeat(99))).toThrow(/characters or fewer/i)
  })

  it('plays a full session and persists every spin', () => {
    const started = call<GameState>('game:new', 'ada')
    expect(started).toMatchObject({ playerName: 'ada', coins: 100 })

    let spins = 0
    // Play enough to qualify for the leaderboard, topping up when broke
    while (spins < MIN_RANKED_SPINS + 5) {
      const result = call<SpinOutcome>('game:spin').result
      spins++
      if (result.isGameOver) call<GameState>('game:insert-credits')
    }

    // Every spin reached SQLite
    const rows = getDatabase().prepare('SELECT COUNT(*) AS n FROM spins').get() as { n: number }
    expect(rows.n).toBe(spins)

    // ...and comes back through the history channel with the player attached
    const history = call<SpinHistoryEntry[]>('game:history')
    expect(history.length).toBe(Math.min(spins, 50))
    expect(history[0].player).toBe('ada')
    expect(history[0].symbols).toHaveLength(3)
  })

  it('ranks the player on the leaderboard from recorded play alone', () => {
    const board = call<LeaderboardEntry[]>('leaderboard:get')
    const ada = board.find((row) => row.name === 'ada')
    expect(ada).toBeDefined()
    expect(ada!.total_spins).toBeGreaterThanOrEqual(MIN_RANKED_SPINS)

    // winnings must equal what the spins table actually holds, and are
    // gross rather than net, so they can never be negative
    const truth = getDatabase().prepare('SELECT SUM(win_amount) AS won FROM spins').get() as {
      won: number
    }
    expect(ada!.winnings).toBe(truth.won)
    expect(ada!.winnings).toBeGreaterThanOrEqual(0)
  })

  it('records a top-up against the game and keeps player stats truthful', () => {
    const before = getDatabase()
      .prepare('SELECT credits_added FROM games ORDER BY game_id DESC LIMIT 1')
      .get() as { credits_added: number }

    const after = call<GameState>('game:insert-credits')

    const game = getDatabase()
      .prepare('SELECT credits_added FROM games ORDER BY game_id DESC LIMIT 1')
      .get() as { credits_added: number }
    expect(game.credits_added).toBe(before.credits_added + 100)

    const player = getDatabase()
      .prepare('SELECT highest_balance FROM players WHERE name = ?')
      .get('ada') as { highest_balance: number }
    expect(player.highest_balance).toBeGreaterThanOrEqual(after.coins)
  })

  it('reuses one player row when the same name plays again', () => {
    call<GameState>('game:new', 'ada')
    const players = getDatabase()
      .prepare('SELECT COUNT(*) AS n FROM players WHERE name = ?')
      .get('ada') as { n: number }
    expect(players.n).toBe(1)

    // the previous game was closed by the domain, not by the caller
    const open = getDatabase()
      .prepare('SELECT COUNT(*) AS n FROM games WHERE end_time IS NULL')
      .get() as { n: number }
    expect(open.n).toBe(1)
  })

  // These open their own sessions, so they run last — earlier tests assert
  // against the history ada accumulated.
  it('raises the stake and scales the paytable over IPC', () => {
    call<GameState>('game:new', 'betty')
    const raised = call<GameState>('game:set-bet', 5)
    expect(raised).toMatchObject({ multiplier: 5, bet: 50 })

    const jackpot = call<PayoutLine[]>('game:paytable').find((l) => l.id === 'three-T6')
    expect(jackpot!.win).toBe(2500) // 500 at 1x

    const result = call<SpinOutcome>('game:spin').result
    expect(result).toMatchObject({ bet: 50, multiplier: 5 })

    // the scaled amounts are what reach the database, not the base ones
    const row = getDatabase()
      .prepare('SELECT bet_amount, win_amount FROM spins ORDER BY spin_id DESC LIMIT 1')
      .get() as { bet_amount: number; win_amount: number }
    expect(row.bet_amount).toBe(50)
    expect(row.win_amount).toBe(result.win)
  })

  it('refuses a stake the balance cannot cover', () => {
    call<GameState>('game:new', 'shorty') // 100 credits
    call<GameState>('game:set-bet', 10) // exactly affordable
    expect(() => call<GameState>('game:set-bet', 3)).toThrow(/must be one of/i)
  })
})
