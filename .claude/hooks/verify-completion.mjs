#!/usr/bin/env node

/**
 * Stop hook: catches a success claim that the repository does not support.
 *
 * When the closing message asserts that verification passed, this runs the
 * deterministic compliance check and, if it fails, says so. That is the exact
 * gap between "the agent believes it is done" and "the repository agrees".
 *
 * Deliberately advisory. It never returns `decision: "continue"` and never
 * sets `continue: false`, so it cannot create a continuation loop and cannot
 * strand a turn — the two ways a Stop hook usually does more harm than good.
 * Enforcement lives in PreToolUse (which can actually block) and in
 * scripts/agent/verify.mjs (which the verify skill drives explicitly).
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8'))
const message = input?.last_assistant_message
if (typeof message !== 'string' || message.trim() === '') process.exit(0)

/** Phrases that assert verification actually happened */
const CLAIMS = [
  /\b(tests?|typecheck|lint|build|suite)\b[^.\n]{0,40}\b(pass(ed|es)?|green|clean)\b/i,
  /\ball (green|passing)\b/i,
  /\b(everything|all checks?)\b[^.\n]{0,20}\bpass/i,
  /\bverified\b/i
]

if (!CLAIMS.some((re) => re.test(message))) process.exit(0)

const proc = spawnSync('node', ['scripts/agent/check.mjs'], {
  cwd: input.cwd ?? process.cwd(),
  encoding: 'utf8',
  shell: false,
  timeout: 60000
})

// Tooling trouble is not evidence of a bad claim; stay silent.
if (proc.error || proc.status === null) process.exit(0)
if (proc.status === 0) process.exit(0)

const detail = `${proc.stdout ?? ''}`.trim()

process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'Stop',
      additionalContext:
        `UNVERIFIED COMPLETION CLAIM\n\n` +
        `The closing message claims verification passed, but ` +
        `\`node scripts/agent/check.mjs\` exits non-zero:\n\n${detail}\n\n` +
        `Either fix the violations or correct the claim. Do not report success over a failing check.`
    },
    systemMessage: 'Completion claimed, but agent-check is failing'
  })
)

process.exit(0)
