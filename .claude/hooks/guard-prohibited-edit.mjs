#!/usr/bin/env node
/* eslint-disable @typescript-eslint/explicit-function-return-type --
   plain JS: TypeScript return annotations are not expressible in .mjs.
   Same scoped exemption the repository already uses in scripts/export-db.mjs. */
/**
 * PreToolUse guard for Edit / Write.
 *
 * Inspects the content the agent is about to write, before it lands. Three
 * jobs:
 *
 *   1. BLOCK new type-system degradation (`any` in a type position,
 *      @ts-ignore / @ts-nocheck) in TypeScript sources.
 *   2. WARN when authoritative game mechanics are being edited.
 *   3. WARN when the governance layer is being edited.
 *
 * Only 1 blocks. 2 and 3 are legitimate operations that must simply never
 * happen silently, so they attach context rather than refusing.
 *
 * The proposed content is parsed with the TypeScript compiler rather than
 * matched with a regex, so `any` inside a comment, a string literal, or an
 * identifier such as `company` is not mistaken for a type annotation. Only
 * the edited text is examined, so pre-existing violations elsewhere in the
 * repository are never the agent's problem.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isGameLogic, isGovernance, norm } from '../../scripts/agent/policy.mjs'

const require = createRequire(import.meta.url)

const input = JSON.parse(readFileSync(0, 'utf8'))
const toolInput = input?.tool_input ?? {}
const file = toolInput.file_path
if (typeof file !== 'string') process.exit(0)

const rel = norm(file).replace(norm(input.cwd ?? '') + '/', '')

/** The text this call would introduce (Edit: the replacement; Write: the file) */
const incoming = [toolInput.new_string, toolInput.content]
  .filter((v) => typeof v === 'string')
  .join('\n')

const deny = (reason) => {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason
      }
    })
  )
  process.exit(0)
}

/* ------------------------------------------- 1. type-system degradation */

if (incoming && /\.(ts|tsx|mts|cts)$/.test(rel)) {
  let ts
  try {
    ts = require('typescript')
  } catch {
    ts = null // typecheck still catches this later; never block on tooling absence
  }

  if (ts) {
    // Parse as a fragment; unbalanced snippets still yield usable nodes.
    const source = ts.createSourceFile(
      'fragment.tsx',
      incoming,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX
    )

    let anyLine = null
    const visit = (node) => {
      if (anyLine === null && node.kind === ts.SyntaxKind.AnyKeyword) {
        anyLine = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1
      }
      ts.forEachChild(node, visit)
    }
    visit(source)

    if (anyLine !== null) {
      deny(
        `BLOCKED: type-system degradation.\n\n` +
          `This edit introduces \`any\` in a type position in ${rel} (line ${anyLine} of the new text).\n\n` +
          `\`any\` switches type checking off rather than describing anything. Describe the real ` +
          `type, or use \`unknown\` if this is a genuine untyped boundary (a thrown value, an IPC ` +
          `payload, JSON.parse output) and narrow it immediately.`
      )
    }

    // Suppression directives, matched inside comment ranges only
    const directive = /(^|\s)\/\/\s*@ts-(ignore|nocheck)\b|\/\*\s*@ts-(ignore|nocheck)\b/.exec(
      incoming
    )
    if (directive) {
      deny(
        `BLOCKED: type-system degradation.\n\n` +
          `This edit introduces @ts-${directive[2] ?? directive[3]} in ${rel}.\n\n` +
          `Suppressing the checker hides the defect instead of fixing it. Fix the type. If the ` +
          `error is genuinely a compiler limitation, use @ts-expect-error with a comment saying why, ` +
          `so it fails loudly when it stops being needed.`
      )
    }
  }
}

/* --------------------------------------- 2 + 3. high-impact change notices */

const notes = []

if (isGameLogic(rel)) {
  notes.push(
    `GAME LOGIC CHANGED: ${rel}\n` +
      `This file is authoritative for what the machine pays, how often, or what is persisted.\n` +
      `Required before claiming completion:\n` +
      `  - relevant tests in tests/game/ (and tests/integration/ for persistence)\n` +
      `  - typecheck\n` +
      `  - an explicit behavioural summary of what changed\n` +
      `  - payout/probability verification (RTP and hit frequency are asserted in rules.test.ts)\n` +
      `If this change is not intended to alter game behaviour, say so and prove it with the tests.`
  )
}

if (isGovernance(rel)) {
  notes.push(
    `GOVERNANCE LAYER CHANGED: ${rel}\n` +
      `You are editing the controls that constrain you. This is legitimate maintenance, but it is ` +
      `a high-impact change category: state the justification explicitly in the final report, and ` +
      `never weaken a control to make an unrelated task pass.`
  )
}

if (notes.length > 0) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        additionalContext: notes.join('\n\n')
      },
      systemMessage: notes.map((n) => n.split('\n')[0]).join(' | ')
    })
  )
}

process.exit(0)
