import { getDatabase } from './database'

/** Game sessions: opening one, closing it, and crediting the bill acceptor. */

export function startGame(playerId: number, startingBalance: number): { gameId: number } {
  const result = getDatabase()
    .prepare('INSERT INTO games (player_id, starting_balance) VALUES (?, ?)')
    .run(playerId, startingBalance)

  return { gameId: Number(result.lastInsertRowid) }
}

/** Close a game row with its ending balance */
export function endGame(gameId: number, endingBalance: number): void {
  getDatabase()
    .prepare(
      `UPDATE games
       SET end_time = CURRENT_TIMESTAMP, ending_balance = ?
       WHERE game_id = ?`
    )
    .run(endingBalance, gameId)
}

/**
 * Record a bill-acceptor top-up: the credits are attributed to the game, and
 * the player's highest_balance stat is kept truthful. Without this a top-up
 * would raise the balance while the persisted stats never saw it.
 */
export function recordTopUp(topUp: {
  gameId: number
  playerId: number
  amount: number
  balance: number
}): void {
  const database = getDatabase()
  const bumpGame = database.prepare(
    'UPDATE games SET credits_added = credits_added + ? WHERE game_id = ?'
  )
  const bumpPlayer = database.prepare(
    'UPDATE players SET highest_balance = MAX(highest_balance, ?) WHERE player_id = ?'
  )

  database.transaction(() => {
    bumpGame.run(topUp.amount, topUp.gameId)
    bumpPlayer.run(topUp.balance, topUp.playerId)
  })()
}
