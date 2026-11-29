import type { GameState, PayoutLine, SpinResult, SymbolTier } from '../../shared/types'
import { pickTier } from './config'
import { CONFIGURATIONS, getSlotConfiguration } from './configuration'
import type { SlotConfiguration } from './configuration'
import { classifyWin, evaluateGrid, getPayoutTable } from './rules'
import type { PersistencePort, Session } from './types'

/**
 * Authoritative game engine, running in Electron's main process.
 *
 * Pure domain: no Electron, no SQLite — persistence goes through an injected
 * port, randomness through an injected rng, so the full game lifecycle is
 * unit-testable without launching anything.
 *
 * A spin is a transaction: validate → generate outcome → calculate balance →
 * persist → commit in-memory state → return. If persistence throws, no state
 * transition happens and the error propagates — a successful spin is both a
 * game-state transition and a persisted event.
 */
export class GameEngine {
  private session: Session | null = null

  constructor(
    private readonly persistence: PersistencePort,
    private readonly rng: () => number = Math.random,
    /** The machine being run. Everything dimensional comes from here. */
    private config: SlotConfiguration = getSlotConfiguration()
  ) {}

  /**
   * Switch machines. Reel count, stake, symbol set and payout table all
   * change together, so this closes the current game and opens a fresh one
   * rather than trying to reinterpret a balance mid-session.
   */
  setConfiguration(id: string): GameState {
    const next = CONFIGURATIONS[id]
    if (!next) throw new Error(`Unknown machine: ${id}`)

    const playerName = this.session?.playerName
    this.endSession()
    this.config = next
    if (!playerName) return this.getState()
    return this.newGame(playerName)
  }

  /** The active machine, so callers never restate its dimensions */
  getConfiguration(): SlotConfiguration {
    return this.config
  }

  newGame(playerName: string): GameState {
    const name = playerName.trim()
    if (!name) throw new Error('Player name must not be empty')

    // Only one session may be open at a time, and that invariant belongs to
    // the domain rather than to whichever caller happens to be driving it.
    this.endSession()

    const { playerId } = this.persistence.getOrCreatePlayer(name)
    const { gameId } = this.persistence.startGame(playerId, this.config.startCoins)
    this.session = {
      playerId,
      playerName: name,
      gameId,
      coins: this.config.startCoins,
      multiplier: 1,
      // A new machine comes up with every line lit, which is what a player
      // expects and what the paytable's odds are quoted against.
      linesPlayed: this.config.paylines.length
    }
    return this.getState()
  }

  /**
   * Choose a stake. Rejected if the player cannot cover it, so a balance can
   * never sit behind an unspinnable bet — the renderer greys out the same
   * options, but the rule lives here, not there.
   */
  setBetMultiplier(multiplier: number): GameState {
    const session = this.requireSession()
    if (!this.config.betMultipliers.includes(multiplier)) {
      throw new Error(`Bet multiplier must be one of ${this.config.betMultipliers.join(', ')}`)
    }
    const bet = this.betFor(multiplier, session.linesPlayed)
    if (bet > session.coins) {
      throw new Error(`Not enough credits for a ${bet} bet`)
    }
    session.multiplier = multiplier
    return this.getState()
  }

  /**
   * Choose how many paylines to play, from one to the machine's total.
   *
   * Lines are bought in order, so playing three stakes and evaluates
   * paylines 1-3 and leaves the rest dark. Each line costs one base stake at
   * the current multiplier, so fewer lines is a cheaper spin with fewer ways
   * to win — not a worse-value one. Per-line RTP does not move, which is
   * exactly why a real machine lets the player make this choice.
   *
   * Rejected if the balance cannot cover the result, on the same principle
   * as the multiplier: a balance can never sit behind an unspinnable bet.
   */
  setLines(linesPlayed: number): GameState {
    const session = this.requireSession()
    const available = this.config.paylines.length
    if (!Number.isInteger(linesPlayed) || linesPlayed < 1 || linesPlayed > available) {
      throw new Error(`Lines played must be a whole number from 1 to ${available}`)
    }
    const bet = this.betFor(session.multiplier, linesPlayed)
    if (bet > session.coins) {
      throw new Error(`Not enough credits for a ${bet} bet`)
    }
    session.linesPlayed = linesPlayed
    return this.getState()
  }

  /** The payout table at the session's current stake */
  getPayoutTable(): PayoutLine[] {
    return getPayoutTable(this.session?.multiplier ?? 1, this.config)
  }

  /** The cheapest spin the machine will take: one line at the lowest stake */
  private minimumBet(): number {
    return this.betFor(1, 1)
  }

  /**
   * What one spin costs: the base stake, once per line played, times the
   * multiplier. A single-line machine therefore costs exactly spinCost, and
   * five lines cost five times as much — which is what keeps RTP comparable
   * however many lines are lit, instead of scaling with them.
   *
   * The smallest bet any machine will take is one line at 1x, i.e. spinCost.
   */
  private betFor(multiplier: number, linesPlayed: number): number {
    return this.config.spinCost * linesPlayed * multiplier
  }

  spin(): SpinResult {
    const session = this.requireSession()
    const multiplier = session.multiplier
    const linesPlayed = session.linesPlayed
    const bet = this.betFor(multiplier, linesPlayed)
    if (session.coins < bet) {
      throw new Error(`Not enough credits: this spin costs ${bet}`)
    }

    // A reel-major grid: reels[reel][row]. A one-row machine is simply the
    // case where every reel has a single visible position.
    const reels: SymbolTier[][] = Array.from({ length: this.config.reelCount }, () =>
      Array.from({ length: this.config.rows }, () => pickTier(this.rng, this.config))
    )
    const { win: baseWin, lines } = evaluateGrid(reels, this.config, linesPlayed)
    // Stake and payout scale together — with the multiplier, and with the
    // line count, since each line is staked and paid on its own — so neither
    // choice can move RTP.
    const win = baseWin * multiplier
    const coins = session.coins - bet + win

    this.persistence.recordSpin({
      gameId: session.gameId,
      playerId: session.playerId,
      reels,
      bet,
      win,
      balance: coins
    })
    session.coins = coins
    // A stake the new balance cannot cover would leave the player unable to
    // spin with credits still on the machine, so it drops to what they can.
    this.affordStake()

    return {
      reels,
      lines: lines.map((line) => ({ ...line, win: line.win * multiplier })),
      // The rule that decided the payout, for the banner and the sound
      ruleId: (lines.find((line) => line.win > 0) ?? lines[0]).ruleId,
      kind: classifyWin(
        baseWin,
        lines.filter((line) => line.win > 0).map((line) => line.ruleId),
        this.config
      ),
      bet,
      win,
      multiplier,
      coins,
      isGameOver: coins < this.minimumBet()
    }
  }

  restart(): GameState {
    const session = this.requireSession()
    // newGame closes the open session itself
    return this.newGame(session.playerName)
  }

  /**
   * Bill acceptor: add START_COINS to the current balance and continue the
   * same game (unlike restart, which closes the game and resets to exactly
   * START_COINS). Clears a game-over state.
   */
  insertCredits(): GameState {
    const session = this.requireSession()
    const coins = session.coins + this.config.startCoins
    // Persist before committing, exactly like a spin: a balance change the
    // database never saw would leave the player's stats lying.
    this.persistence.recordTopUp({
      gameId: session.gameId,
      playerId: session.playerId,
      amount: this.config.startCoins,
      balance: coins
    })
    session.coins = coins
    return this.getState()
  }

  getState(): GameState {
    const session = this.requireSession()
    const bet = this.betFor(session.multiplier, session.linesPlayed)
    return {
      playerName: session.playerName,
      coins: session.coins,
      canSpin: session.coins >= bet,
      // Game over is losing the ability to play at all, not the ability to
      // play at the current stake — that only needs the bet lowering.
      isGameOver: session.coins < this.minimumBet(),
      spinCost: this.config.spinCost,
      startCoins: this.config.startCoins,
      bet,
      multiplier: session.multiplier,
      linesPlayed: session.linesPlayed,
      betMultipliers: this.config.betMultipliers,
      reelCount: this.config.reelCount,
      rows: this.config.rows,
      paylines: this.config.paylines.map(({ id, label, rows }) => ({ id, label, rows })),
      configurationId: this.config.id,
      configurations: Object.values(CONFIGURATIONS).map(({ id, name }) => ({ id, name }))
    }
  }

  /**
   * Drop the stake to the largest the balance can still cover.
   *
   * The multiplier goes first and the line count only if that is not enough:
   * the multiplier is pure scaling, while lines decide how much of the
   * machine is live, and a player who lit five lines would rather play them
   * for less than play fewer of them for more. Below one line at 1x there is
   * nothing left to drop, and that is game over.
   */
  private affordStake(): void {
    const session = this.requireSession()
    if (this.betFor(session.multiplier, session.linesPlayed) <= session.coins) return

    const affordable = this.config.betMultipliers.filter(
      (m) => this.betFor(m, session.linesPlayed) <= session.coins
    )
    if (affordable.length > 0) {
      session.multiplier = affordable[affordable.length - 1]
      return
    }

    session.multiplier = 1
    session.linesPlayed = Math.max(1, Math.floor(session.coins / this.minimumBet()))
  }

  /** Close the open game row (app quit). Safe to call with no active session. */
  endSession(): void {
    if (!this.session) return
    this.persistence.endGame(this.session.gameId, this.session.coins)
    this.session = null
  }

  private requireSession(): Session {
    if (!this.session) throw new Error('No active game — call newGame first')
    return this.session
  }
}
