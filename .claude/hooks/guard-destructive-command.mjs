#!/usr/bin/env node
/**
 * PreToolUse guard for Bash / PowerShell.
 *
 * A thin adapter: all the judgement lives in scripts/agent/destructive.mjs so
 * it can be unit-tested (tests/agent/destructive.test.mjs). Claude Code's
 * permission rules remain the primary access control; this is the
 * deterministic backstop underneath them, and it is not a sandbox.
 *
 * It asks rather than denies. The classifier is a heuristic over shell text
 * and will sometimes be wrong: it has misfired on a document written through
 * a heredoc, and on a commit message describing the very commands it names. A
 * hard block on a heuristic leaves a false positive no way out except editing
 * this guard, which is the one behaviour a guard must never encourage. Asking
 * puts a human on every true positive and costs a keystroke on every false
 * one.
 *
 * The literal command patterns in .claude/settings.json stay `deny`. They
 * match the command being run rather than text appearing anywhere inside it,
 * so they cannot misfire this way.
 */
import { readFileSync } from 'node:fs'
import { classifyCommand } from '../../scripts/agent/destructive.mjs'

const input = JSON.parse(readFileSync(0, 'utf8'))
const finding = classifyCommand(input?.tool_input?.command, input?.cwd ?? '')

if (finding) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'ask',
        permissionDecisionReason:
          `DESTRUCTIVE OPERATION — approval required.\n\n` +
          `Matched: ${finding.matched}\nReason:  ${finding.reason}\n\n` +
          `Approve only if this is what you meant. The classifier reads shell text, ` +
          `so it can be wrong — a command quoted inside a document reads much like a ` +
          `command about to run.`
      }
    })
  )
}

process.exit(0)
