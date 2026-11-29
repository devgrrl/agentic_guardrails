/**
 * Copies the game's SQLite database (and its WAL/SHM sidecars, if present)
 * from Electron's userData directory into the project root, so it can be
 * included in the submission ZIP per the challenge guidelines.
 *
 * Usage: yarn db:export
 */
import { copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import os from 'node:os'

const APP_NAME = 'webai-challenge'

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- plain JS script
function userDataDir() {
  switch (process.platform) {
    case 'win32':
      return join(process.env.APPDATA ?? join(os.homedir(), 'AppData', 'Roaming'), APP_NAME)
    case 'darwin':
      return join(os.homedir(), 'Library', 'Application Support', APP_NAME)
    default:
      return join(process.env.XDG_CONFIG_HOME ?? join(os.homedir(), '.config'), APP_NAME)
  }
}

const dir = userDataDir()
const base = join(dir, 'slotmachine.db')

if (!existsSync(base)) {
  console.error(`No database found at ${base} — run the game at least once first.`)
  process.exit(1)
}

for (const suffix of ['', '-wal', '-shm']) {
  const src = base + suffix
  if (existsSync(src)) {
    const dest = `slotmachine.db${suffix}`
    copyFileSync(src, dest)
    console.log(`Copied ${src} -> ./${dest}`)
  }
}
