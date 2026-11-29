import type Database from 'better-sqlite3'

/**
 * Schema and migrations.
 *
 * The scaffold's tables are kept as supplied; the additions are a unique index
 * on player name, so identity is a schema invariant rather than a
 * read-then-write race, and a credits_added column for the bill acceptor.
 * CREATE TABLE IF NOT EXISTS will not add a column to an existing table, so
 * that one goes through migrate().
 */

/** Create tables if they don't exist */
export function createTables(db: Database.Database): void {
  // Players table
  db.exec(`
    CREATE TABLE IF NOT EXISTS players (
      player_id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      highest_balance INTEGER DEFAULT 0,
      total_spins INTEGER DEFAULT 0
    )
  `)

  // Games table
  db.exec(`
    CREATE TABLE IF NOT EXISTS games (
      game_id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id INTEGER NOT NULL,
      start_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      end_time TIMESTAMP,
      starting_balance INTEGER NOT NULL,
      ending_balance INTEGER,
      FOREIGN KEY (player_id) REFERENCES players (player_id)
    )
  `)

  // Player names identify a player across sessions, so the invariant belongs
  // in the schema rather than only in getOrCreatePlayer's read-then-write.
  // A unique index works on an existing table, unlike adding a constraint.
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_players_name ON players (name)')

  // Spins table
  db.exec(`
    CREATE TABLE IF NOT EXISTS spins (
      spin_id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id INTEGER NOT NULL,
      timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      symbols TEXT NOT NULL,
      bet_amount INTEGER NOT NULL,
      win_amount INTEGER NOT NULL,
      FOREIGN KEY (game_id) REFERENCES games (game_id)
    )
  `)
}

/**
 * Additive migrations for databases created by earlier versions.
 */
export function migrate(db: Database.Database): void {
  const columns = db.prepare('PRAGMA table_info(games)').all() as Array<{ name: string }>
  if (!columns.some((c) => c.name === 'credits_added')) {
    db.exec('ALTER TABLE games ADD COLUMN credits_added INTEGER NOT NULL DEFAULT 0')
  }
}
