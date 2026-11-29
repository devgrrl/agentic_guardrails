import type { WebContents } from 'electron'
import { GameEngine } from './game/engine'
import * as games from './persistence/game'
import * as leaderboard from './persistence/leaderboard'
import * as players from './persistence/player'
import * as spins from './persistence/spin'
import type { PersistencePort } from './game/types'
import type { IpcChannel } from '../shared/types'

const MAX_NAME_LENGTH = 24

/**
 * Just enough of an invoke event for the guard. `electron` is imported for
 * the type only, so this file still has no runtime dependency on it and the
 * integration suite can drive it outside a window.
 */
export interface InvokeEvent {
  sender: WebContents
}

/**
 * The slice of ipcMain this module needs, injected so it can be tested.
 *
 * `args` is the one genuinely untyped thing in the application: it is the
 * wire, and a buggy or compromised renderer can put any value on it.
 * Everything past the validation below is concrete — the result type is
 * generic precisely so a channel keeps it instead of decaying to `unknown`.
 */
export interface IpcLike {
  handle<TResult>(
    channel: IpcChannel,
    listener: (event: InvokeEvent, ...args: unknown[]) => TResult
  ): void
}

/**
 * IPC carries runtime values, not TypeScript types — a compromised or buggy
 * renderer can send anything, so arguments crossing the boundary are checked
 * here rather than trusted.
 */
function requirePlayerName(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Player name must be a string')
  const name = value.trim()
  if (!name) throw new Error('Player name must not be empty')
  if (name.length > MAX_NAME_LENGTH) {
    throw new Error(`Player name must be ${MAX_NAME_LENGTH} characters or fewer`)
  }
  return name
}

/** Same contract as requirePlayerName: nothing has checked this yet */
function requireString(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Expected a non-empty string')
  }
  return value
}

/** Same contract as requirePlayerName: nothing has checked this yet */
function requireNumber(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Expected a finite number')
  }
  return value
}

/**
 * Application boundary: wires the pure game engine to Electron IPC and to
 * the SQLite infrastructure. The renderer only ever sees GameState/SpinResult —
 * raw database ids never cross this boundary.
 *
 * `isTrustedSender` rejects invocations from any frame that is not the app's
 * own window, so a stray webview or navigated frame cannot drive the game.
 */
export function registerIpcHandlers(
  ipc: IpcLike,
  isTrustedSender: (event: InvokeEvent) => boolean = () => true
): GameEngine {
  // Composition root: the domain's port is satisfied here by naming a
  // repository function for each capability. The engine never learns that
  // SQLite exists, and the repositories never learn a game engine does.
  const persistence: PersistencePort = {
    getOrCreatePlayer: players.getOrCreatePlayer,
    startGame: games.startGame,
    recordSpin: spins.recordSpin,
    recordTopUp: games.recordTopUp,
    endGame: games.endGame
  }

  const engine = new GameEngine(persistence)

  /**
   * Registers a handler that only runs for trusted senders.
   *
   * Generic in the result so each registration keeps its real return type:
   * `game:spin` goes in as returning SpinResult, not unknown. The arguments
   * stay unknown because at this point nothing has checked them — that is
   * the whole job of the validators the handlers call.
   */
  const handle = <TResult>(channel: IpcChannel, run: (...args: unknown[]) => TResult): void => {
    ipc.handle(channel, (event, ...args): TResult => {
      if (!isTrustedSender(event)) {
        throw new Error(`Rejected ${channel} from an untrusted sender`)
      }
      return run(...args)
    })
  }

  handle('game:new', (playerName) => engine.newGame(requirePlayerName(playerName)))
  handle('game:spin', () => ({ result: engine.spin(), state: engine.getState() }))
  handle('game:restart', () => engine.restart())
  handle('game:insert-credits', () => engine.insertCredits())
  handle('game:set-bet', (multiplier) => engine.setBetMultiplier(requireNumber(multiplier)))
  handle('game:set-lines', (lines) => engine.setLines(requireNumber(lines)))
  handle('game:set-configuration', (id) => engine.setConfiguration(requireString(id)))
  handle('game:end-session', () => engine.endSession())
  handle('game:paytable', () => engine.getPayoutTable())
  handle('game:history', () => spins.getSpinHistory(50))
  handle('leaderboard:get', () => leaderboard.getLeaderboard())

  return engine
}
