#!/usr/bin/env node
/* eslint-disable @typescript-eslint/explicit-function-return-type --
   plain JS: TypeScript return annotations are not expressible in .mjs.
   Same scoped exemption the repository already uses in scripts/export-db.mjs. */
/**
 * Reports which files the working tree has changed, for the agent's
 * verification workflow.
 *
 * Every diff-based control depends on this. When git is unavailable there is
 * no baseline to diff against, and this reports that plainly rather than
 * returning an empty list — an empty list is indistinguishable from "nothing
 * changed" and would let diff-based checks silently pass.
 *
 *   node scripts/agent/changed-files.mjs         # human-readable
 *   node scripts/agent/changed-files.mjs --json  # { available, files, reason }
 */
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

/** Runs git, returning null rather than throwing when it is not usable */
function git(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return null
  }
}

export function changedFiles() {
  if (git(['rev-parse', '--is-inside-work-tree']) === null) {
    return {
      available: false,
      files: [],
      reason: 'not a git repository — no baseline to diff against'
    }
  }

  // Tracked modifications plus untracked files, which is what "changed
  // relative to the last commit" means for review purposes.
  const status = git(['status', '--porcelain=v1', '--untracked-files=all'])
  if (status === null) {
    return { available: false, files: [], reason: 'git status failed' }
  }

  const files = []
  for (const line of status.split('\n')) {
    if (!line.trim()) continue
    // "XY path" or "XY old -> new" for renames
    const path = line.slice(3).trim()
    const renamed = path.split(' -> ')
    files.push(renamed[renamed.length - 1].replace(/^"|"$/g, ''))
  }
  return { available: true, files: [...new Set(files)].sort(), reason: null }
}

// pathToFileURL, not string surgery: on Windows the hand-built form produced
// file://C:/... against an actual file:///C:/..., so this never fired and the
// CLI printed nothing — the silent no-op this file exists to prevent.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = changedFiles()
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(result, null, 2))
  } else if (!result.available) {
    console.log(`changed files: NOT AVAILABLE (${result.reason})`)
  } else if (result.files.length === 0) {
    console.log('changed files: none')
  } else {
    console.log(`changed files (${result.files.length}):`)
    for (const f of result.files) console.log(`  ${f}`)
  }
}
