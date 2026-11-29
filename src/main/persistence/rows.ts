/**
 * The shapes SQLite actually returns.
 *
 * A driver hands back untyped runtime values, so every `.get()` and `.all()`
 * needs an assertion somewhere. Naming the row shapes here means each
 * assertion points at a declared interface that sits next to the query it
 * belongs to, rather than an inline object literal buried in a call chain —
 * and it puts the column names in one place, where a schema change has to
 * meet them.
 *
 * These are database rows, not domain types: snake_case, nullable where the
 * column is, and never handed out past the repository that reads them.
 */

export interface PlayerIdRow {
  player_id: number
}

export interface ColumnInfoRow {
  name: string
}

export interface LeaderboardRow {
  name: string
  winnings: number
  total_spins: number
}

export interface SpinHistoryRow {
  player: string
  timestamp: string
  /** JSON: a reel-major grid, or a flat array in rows written before that */
  symbols: string
  bet_amount: number
  win_amount: number
}

export interface CreditsAddedRow {
  credits_added: number
}

export interface HighestBalanceRow {
  highest_balance: number
}
