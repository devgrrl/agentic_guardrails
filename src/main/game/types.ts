import type { SymbolTier } from '../../shared/types'

/**
 * Persistence port the engine writes through. Implemented by the application
 * layer (src/main/ipc.ts) on top of database.ts; stubbed in tests. Keeps the
 * domain free of Electron and SQLite imports.
 */
export interface PersistencePort {
  getOrCreatePlayer(name: string): { playerId: number }
  startGame(playerId: number, startingBalance: number): { gameId: number }
  recordSpin(spin: {
    gameId: number
    playerId: number
    reels: SymbolTier[][]
    bet: number
    win: number
    /** Balance after the spin, used for the player's highest_balance stat */
    balance: number
  }): void
  /** Bill-acceptor top-up: attributed to the game, keeps player stats truthful */
  recordTopUp(topUp: { gameId: number; playerId: number; amount: number; balance: number }): void
  endGame(gameId: number, endingBalance: number): void
}

export interface Session {
  playerId: number
  playerName: string
  gameId: number
  coins: number
  /** Selected stake multiplier; scales both the bet and every payout */
  multiplier: number
  /** How many paylines are live, bought in order from the first */
  linesPlayed: number
}
