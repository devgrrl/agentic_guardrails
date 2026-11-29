import { app } from 'electron'
import Database from 'better-sqlite3'
import { join } from 'path'
import { createTables, migrate } from './migrations'

/**
 * The SQLite connection, and nothing else.
 *
 * Schema lives in ./migrations; every query lives in a repository beside this
 * file. Splitting them keeps each module answerable for one thing — the
 * previous single database.ts owned the connection, the schema, four
 * repositories, the leaderboard query and the history row mapper at once.
 */

let db: Database.Database | null = null

/**
 * Open the database. The path is injectable so the persistence layer can be
 * exercised outside Electron; the integration suite points it at a temp file.
 */
export function initDatabase(explicitPath?: string): Database.Database {
  const dbPath = explicitPath ?? join(app.getPath('userData'), 'slotmachine.db')

  console.log(`Database path: ${dbPath}`)

  db = new Database(dbPath)

  // Foreign keys off by default in SQLite; WAL for concurrent reads
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  createTables(db)
  migrate(db)

  return db
}

export function getDatabase(): Database.Database {
  if (!db) initDatabase()
  return db as Database.Database
}

/** Close the connection (app quit) */
export function closeDatabase(): void {
  if (db) {
    db.close()
    db = null
  }
}
