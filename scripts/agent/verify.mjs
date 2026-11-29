#!/usr/bin/env node
/**
 * Repository verification entry point.
 *
 * Discovers which verification commands this repository actually has and runs
 * only those. A step that does not exist reports NOT AVAILABLE; a step that
 * was skipped reports NOT RUN. Neither is ever reported as PASS — the whole
 * point is that the summary cannot overstate what happened.
 *
 *   node scripts/agent/verify.mjs              # everything except build
 *   node scripts/agent/verify.mjs --build      # include the build
 *   node scripts/agent/verify.mjs --quick      # agent-check + typecheck only
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'

const ROOT = resolve(
  dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
  '../..'
)
const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'))
const scripts = pkg.scripts ?? {}

const withBuild = process.argv.includes('--build')
const quick = process.argv.includes('--quick')

/**
 * Node refuses to spawn a .cmd without a shell on Windows, so package scripts
 * run through one there. Direct `node` invocations never need it.
 */
const isWindows = process.platform === 'win32'
const runner = isWindows ? 'npm.cmd' : 'npm'

const steps = [
  { name: 'agent-check', direct: ['node', ['scripts/agent/check.mjs']] },
  { name: 'typecheck', script: 'typecheck' },
  { name: 'tests', script: 'test', skip: quick },
  { name: 'e2e', script: 'test:e2e', skip: quick },
  { name: 'lint', script: 'lint', skip: quick },
  { name: 'build', script: 'build', skip: quick || !withBuild }
]

const results = []

for (const step of steps) {
  if (!step.direct && !scripts[step.script]) {
    results.push([step.name, 'NOT AVAILABLE'])
    continue
  }
  if (step.skip) {
    results.push([step.name, 'NOT RUN'])
    continue
  }

  const [cmd, args] = step.direct ?? [runner, ['run', '--silent', step.script]]
  const proc = spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: 'utf8',
    shell: isWindows && !step.direct
  })

  if (proc.error) {
    // A step that could not launch is a failure to verify, not a skip. It
    // must not exit 0, or this script does the very thing it exists to stop:
    // report success over checks that never ran.
    results.push([step.name, 'NOT RUN', `could not launch: ${proc.error.message}`, true])
    continue
  }
  const output = `${proc.stdout ?? ''}${proc.stderr ?? ''}`
  results.push([
    step.name,
    proc.status === 0 ? 'PASS' : 'FAIL',
    proc.status === 0 ? null : output.trim().split('\n').slice(-25).join('\n')
  ])
}

console.log('AGENT VERIFICATION\n')
const width = Math.max(...results.map(([name]) => name.length))
for (const [name, status, detail] of results) {
  const why = status === 'NOT RUN' && detail ? `  (${detail.split(/\r?\n/)[0]})` : ''
  console.log(`${name.padEnd(width)}: ${status}${why}`)
}

// Both an outright FAIL and a step that never launched count against the run.
const failures = results.filter(([, status]) => status === 'FAIL')
const unrun = results.filter(([, , , launchFailed]) => launchFailed === true)
if (failures.length > 0) {
  console.log('\n--- failure output ---')
  for (const [name, , detail] of failures) {
    console.log(`\n[${name}]\n${detail}`)
  }
}

if (unrun.length > 0) {
  console.log('\n--- could not run ---')
  for (const [name, , detail] of unrun) console.log(`[${name}] ${detail}`)
}

process.exit(failures.length + unrun.length > 0 ? 1 : 0)
