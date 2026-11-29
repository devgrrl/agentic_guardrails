/**
 * Types shared across all layers (game domain, application/IPC, preload, renderer).
 *
 * The game deals in abstract symbol tiers (T1 = most common … T6 = jackpot).
 * Themes map tiers to glyphs in the renderer — the domain never knows about glyphs.
 */

/**
 * Every symbol slot a configuration may use. The challenge machine uses the
 * first six; the extended configuration uses all nine. Themes supply a glyph
 * for each, so a configuration can widen its symbol set without the renderer
 * or the domain changing.
 */
export const SYMBOL_TIERS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9'] as const

export type SymbolTier = (typeof SYMBOL_TIERS)[number]

export interface GameState {
  playerName: string
  coins: number
  canSpin: boolean
  isGameOver: boolean
  /** Cost of one spin at 1x — surfaced so the renderer never hardcodes rules */
  spinCost: number
  /** Balance a new game starts with */
  startCoins: number
  /** What this spin will actually cost: spinCost * linesPlayed * multiplier */
  bet: number
  /** Selected stake multiplier */
  multiplier: number
  /**
   * How many of the machine's paylines are live. Lines are bought in order,
   * so playing three means paylines 1-3 are staked and evaluated and the
   * rest are dark. Each one costs spinCost * multiplier.
   */
  linesPlayed: number
  /** Every multiplier the engine accepts, so the renderer lists no rules of its own */
  betMultipliers: readonly number[]
  /** Machine shape, so the renderer never assumes three reels of one row */
  reelCount: number
  rows: number
  /** Every payline the machine has, in the order they are bought */
  paylines: Array<{ id: string; label: string; rows: number[] }>
  /** Which machine is running, and which are available to switch to */
  configurationId: string
  configurations: Array<{ id: string; name: string }>
}

/** How big a win is, for presentation. Decided by the engine, never the UI. */
export type WinKind = 'none' | 'pair' | 'triple' | 'jackpot'

/** What one payline paid on a spin */
export interface LineOutcome {
  lineId: string
  win: number
  ruleId: string
}

export interface SpinResult {
  /** Reel-major grid of the symbols that landed: reels[reel][row] */
  reels: SymbolTier[][]
  /** Outcome of each line that was played; unplayed paylines are absent */
  lines: LineOutcome[]
  /** Coins deducted for this spin */
  bet: number
  /** Coins won on this spin (0 on a loss), already scaled by the multiplier */
  win: number
  /** Stake multiplier this spin was played at */
  multiplier: number
  /**
   * Size of the win, classified against the active configuration's own rule
   * table. The renderer must not infer this from rule ids — those are
   * configuration-specific strings.
   */
  kind: WinKind
  /** Authoritative balance after bet and win */
  coins: number
  /** Id of the payout rule that matched, e.g. 'three-T6' or 'no-match' */
  ruleId: string
  isGameOver: boolean
}

/**
 * What a spin returns over IPC: the outcome, plus the engine's authoritative
 * state after it. Both travel together so the renderer never has to derive
 * follow-on state — a spin can change the stake (the engine drops it when the
 * balance can no longer cover it), and patching fields onto the previous
 * state would silently miss that.
 */
export interface SpinOutcome {
  result: SpinResult
  state: GameState
}

/** One line of the payout table, for display in the renderer */
export interface PayoutLine {
  id: string
  /** True for the configuration's top award, so the table can mark it */
  jackpot: boolean
  /** Tier pattern, e.g. ['T6', 'T6', 'T6'] — pairs use a wildcard null third */
  label: string
  win: number
  /** Chance of this rule matching on a spin, derived from the reel weights */
  probability: number
}

export interface LeaderboardEntry {
  name: string
  /** Total paid out across all recorded spins. Never negative — bets are not
      subtracted, so this is winnings, not profit. */
  winnings: number
  total_spins: number
}

/** One recorded spin, read back from the append-only spins table */
export interface SpinHistoryEntry {
  /** Who played this spin */
  player: string
  /** UTC timestamp as stored by SQLite (YYYY-MM-DD HH:MM:SS) */
  timestamp: string
  symbols: SymbolTier[]
  bet: number
  win: number
}

/** The contract exposed to the renderer via the preload bridge */
/**
 * Every channel the preload bridge may invoke. Naming them once means the
 * two ends cannot drift apart on a typo, and `handle` below can require a
 * real channel rather than any string.
 */
export type IpcChannel =
  | 'game:new'
  | 'game:spin'
  | 'game:restart'
  | 'game:insert-credits'
  | 'game:set-bet'
  | 'game:set-lines'
  | 'game:set-configuration'
  | 'game:end-session'
  | 'game:paytable'
  | 'game:history'
  | 'leaderboard:get'

/** Pushed from main to the renderer, so not an IpcChannel */
export const MAIN_ALERT_CHANNEL = 'main:alert'

/** A failure raised by the main process, for the renderer to show the user */
export interface MainAlert {
  /** Short sentence naming what failed */
  message: string
  /** The underlying error text, when there is one */
  detail?: string
}

export interface GameApi {
  newGame(playerName: string): Promise<GameState>
  spin(): Promise<SpinOutcome>
  restart(): Promise<GameState>
  /** Add credits to the current balance (bill acceptor) */
  insertCredits(): Promise<GameState>
  /** Choose a stake multiplier; rejected if the balance cannot cover it */
  setBet(multiplier: number): Promise<GameState>
  /**
   * Choose how many paylines to play, from 1 to the machine's total. Each
   * line costs one base stake at the current multiplier, so this scales the
   * bet as much as the multiplier does. Rejected if the balance cannot cover
   * the result.
   */
  setLines(lines: number): Promise<GameState>
  /**
   * Switch the machine being played. Starts a fresh session, because reel
   * count, stake and symbol set all change with it.
   */
  setConfiguration(id: string): Promise<GameState>
  /** Close the current game session (before switching players) */
  endSession(): Promise<void>
  getPayoutTable(): Promise<PayoutLine[]>
  getLeaderboard(): Promise<LeaderboardEntry[]>
  /** Recent spins across all players, newest first */
  getHistory(): Promise<SpinHistoryEntry[]>
  /**
   * Subscribe to failures raised in the main process. Returns an unsubscribe
   * function. Main-process errors have no other route to the user, so they
   * are pushed rather than polled.
   */
  onMainAlert(listener: (alert: MainAlert) => void): () => void
}
