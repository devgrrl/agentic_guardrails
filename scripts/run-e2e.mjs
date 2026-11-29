/**
 * Runs the integration suite under Electron's Node runtime.
 *
 * better-sqlite3 is compiled against Electron's ABI (see the postinstall
 * `electron-builder install-app-deps`), so a plain `node`/vitest process
 * cannot load the driver — it fails with NODE_MODULE_VERSION mismatch.
 * ELECTRON_RUN_AS_NODE gives us Electron's Node without booting a window.
 */
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const require = createRequire(import.meta.url)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// `require('electron')` resolves to the path of the binary
const electron = require('electron')
const vitest = require.resolve('vitest/vitest.mjs')

// Options are passed on the CLI rather than in a config file: Electron's
// Node 20 cannot require() an ES module, which is how vitest loads configs.
const child = spawn(
  electron,
  [vitest, 'run', 'tests/integration', '--environment', 'node', ...process.argv.slice(2)],
  {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
  }
)

child.on('exit', (code) => process.exit(code ?? 1))
