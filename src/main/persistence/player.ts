import { getDatabase } from './database'
import type { PlayerIdRow } from './rows'

/**
 * Players. A name is the lookup key, but never the identifier that leaves
 * this layer — rows use an integer surrogate key and the renderer only ever
 * sees the name.
 */

/**
 * Insert-then-select inside one transaction. This relies on the unique index
 * on players.name so the read cannot observe a state the write did not
 * create; without it two sessions starting with the same name race.
 */
export function getOrCreatePlayer(name: string): { playerId: number } {
  const database = getDatabase()
  const insert = database.prepare(
    'INSERT INTO players (name) VALUES (?) ON CONFLICT (name) DO NOTHING'
  )
  const select = database.prepare('SELECT player_id FROM players WHERE name = ?')

  const playerId = database.transaction((playerName: string) => {
    insert.run(playerName)
    return (select.get(playerName) as PlayerIdRow).player_id
  })(name)

  return { playerId }
}
