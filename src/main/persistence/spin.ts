import { getDatabase } from './database'
import type { SpinHistoryRow } from './rows'
import { reportToUser } from '../alerts'
import { SYMBOL_TIERS } from '../../shared/types'
import type { SpinHistoryEntry, SymbolTier } from '../../shared/types'

/**
 * Spins. The table is append-only: history and the leaderboard are derived
 * from it rather than from stored counters, so neither can drift from what
 * actually happened.
 */

/**
 * Record a spin and update the player's stats in one transaction. The engine
 * supplies the authoritative post-spin balance, so highest_balance is a
 * simple MAX rather than a recomputation over the spins table.
 */
export function recordSpin(spin: {
  gameId: number
  playerId: number
  /** Reel-major grid of what landed: reels[reel][row] */
  reels: SymbolTier[][]
  bet: number
  win: number
  balance: number
}): void {
  const database = getDatabase()
  const insertSpin = database.prepare(
    'INSERT INTO spins (game_id, symbols, bet_amount, win_amount) VALUES (?, ?, ?, ?)'
  )
  const updateStats = database.prepare(
    `UPDATE players SET
       total_spins = total_spins + 1,
       highest_balance = MAX(highest_balance, ?)
     WHERE player_id = ?`
  )

  database.transaction(() => {
    insertSpin.run(spin.gameId, JSON.stringify(spin.reels), spin.bet, spin.win)
    updateStats.run(spin.balance, spin.playerId)
  })()
}

/** Reported once per session: history is refetched after every spin. */
let reportedUnreadableRows = false

/**
 * The first visible row of a stored spin — the payline on a one-row machine,
 * the top line on a taller one. Enough to show in the log.
 *
 * Accepts both shapes the column has held: the reel-major grid written now,
 * and the flat one-symbol-per-reel array written before the engine became
 * configuration-driven. The two are disjoint (a string is never an Array), so
 * older rows stay readable rather than being discarded.
 */
function firstRowOf(parsed: unknown): SymbolTier[] | null {
  if (!Array.isArray(parsed) || parsed.length === 0) return null

  const isTier = (value: unknown): value is SymbolTier =>
    typeof value === 'string' && SYMBOL_TIERS.includes(value as SymbolTier)

  if (parsed.every(isTier)) return parsed
  if (parsed.every((reel) => Array.isArray(reel) && reel.length > 0 && isTier(reel[0]))) {
    return parsed.map((reel) => reel[0] as SymbolTier)
  }
  return null
}

/**
 * Recent spins across every player, newest first — the machine's house log.
 *
 * A row whose symbols column doesn't parse to valid tiers is skipped rather
 * than thrown on, so one bad row can't take out the whole log — but it is
 * reported, because a silently shorter history looks identical to a correct
 * one.
 */
export function getSpinHistory(limit: number): SpinHistoryEntry[] {
  const rows = getDatabase()
    .prepare(
      `SELECT p.name AS player, s.timestamp, s.symbols, s.bet_amount, s.win_amount
       FROM spins s
       JOIN games g ON g.game_id = s.game_id
       JOIN players p ON p.player_id = g.player_id
       ORDER BY s.spin_id DESC
       LIMIT ?`
    )
    .all(limit) as SpinHistoryRow[]

  const entries: SpinHistoryEntry[] = []
  let skipped = 0

  for (const row of rows) {
    let parsed: unknown
    try {
      parsed = JSON.parse(row.symbols)
    } catch (err) {
      skipped++
      console.warn(`Spin history: unparseable symbols ${JSON.stringify(row.symbols)}`, err)
      continue
    }

    const line = firstRowOf(parsed)
    if (line === null) {
      skipped++
      console.warn(`Spin history: symbols are not valid tiers: ${row.symbols}`)
      continue
    }

    entries.push({
      player: row.player,
      timestamp: row.timestamp,
      symbols: line,
      bet: row.bet_amount,
      win: row.win_amount
    })
  }

  if (skipped > 0 && !reportedUnreadableRows) {
    // History is refetched after every spin, so reporting each time would put
    // one bad legacy row on the error bar for the life of the database.
    reportedUnreadableRows = true
    reportToUser(`Spin history is incomplete: ${skipped} of ${rows.length} rows could not be read`)
  }

  return entries
}
