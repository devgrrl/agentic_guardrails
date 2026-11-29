import { getDatabase } from './database'
import type { LeaderboardRow } from './rows'
import type { LeaderboardEntry } from '../../shared/types'

/** A player needs this many spins before they can be ranked */
export const MIN_RANKED_SPINS = 10

/**
 * Top players by winnings *per spin* — total paid out, divided by spins
 * played. Bets are not subtracted: this is what the machine paid you, not
 * what you walked away with.
 *
 * That keeps the board readable. Net of bets, the house edge means almost
 * every row is negative almost all the time, and a leaderboard of losses
 * ranked by who lost least is not a leaderboard.
 *
 * Ranking by a rate rather than a total means a long grind does not
 * automatically outrank a sharp short session, and the bill acceptor cannot
 * buy a position: more credits buy more spins, and spins are the denominator.
 * A minimum spin count keeps one lucky jackpot from owning first place.
 *
 * Derived from the spins table rather than a stored counter, so it cannot
 * drift from the history behind it.
 */
export function getLeaderboard(): LeaderboardEntry[] {
  return getDatabase()
    .prepare(
      `SELECT p.name AS name,
              SUM(s.win_amount) AS winnings,
              COUNT(s.spin_id) AS total_spins
       FROM players p
       JOIN games g ON g.player_id = p.player_id
       JOIN spins s ON s.game_id = g.game_id
       GROUP BY p.player_id, p.name
       HAVING COUNT(s.spin_id) >= ?
       ORDER BY CAST(SUM(s.win_amount) AS REAL) / COUNT(s.spin_id) DESC,
                COUNT(s.spin_id) DESC
       LIMIT 10`
    )
    .all(MIN_RANKED_SPINS) as LeaderboardRow[]
}
