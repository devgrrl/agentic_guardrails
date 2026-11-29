#!/usr/bin/env node
/* eslint-disable @typescript-eslint/explicit-function-return-type --
   plain JS: TypeScript return annotations are not expressible in .mjs.
   Same scoped exemption the repository already uses in scripts/export-db.mjs. */
/**
 * PostToolUse validator for Edit / Write.
 *
 * Runs the architecture boundary check against the single file that was just
 * written, so a layering violation surfaces at the moment it is introduced
 * rather than at the end of a long task. Scoped to one file to stay fast
 * enough for an after-every-edit hook.
 *
 * Advisory by design: PostToolUse runs after the write, so blocking here
 * would leave the file on disk anyway. It reports, and scripts/agent/check.mjs
 * enforces the same rule at verification time.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, relative, resolve } from 'node:path'
import { BOUNDARIES, norm } from '../../scripts/agent/policy.mjs'

const require = createRequire(import.meta.url)

const input = JSON.parse(readFileSync(0, 'utf8'))
const file = input?.tool_input?.file_path
if (typeof file !== 'string' || !/\.(ts|tsx|mts|cts)$/.test(file)) process.exit(0)

const root = input.cwd ?? process.cwd()
const rel = norm(relative(root, file))
if (!BOUNDARIES.some((rule) => rel.startsWith(rule.from))) process.exit(0)

let ts
let text
try {
  ts = require('typescript')
  text = readFileSync(file, 'utf8')
} catch {
  process.exit(0)
}

const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)

const specifiers = []
const visit = (node) => {
  if (
    (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
    node.moduleSpecifier &&
    ts.isStringLiteral(node.moduleSpecifier)
  ) {
    specifiers.push(node.moduleSpecifier.text)
  }
  ts.forEachChild(node, visit)
}
visit(source)

const found = []
for (const rule of BOUNDARIES) {
  if (!rel.startsWith(rule.from)) continue
  for (const spec of specifiers) {
    let bad = rule.forbid?.some((re) => re.test(spec)) ?? false
    if (!bad && rule.forbidRelativeTo && spec.startsWith('.')) {
      const target = norm(relative(root, resolve(dirname(file), spec)))
      bad = rule.forbidRelativeTo.some((prefix) => target.startsWith(prefix))
    }
    if (bad) found.push(`${rel} imports '${spec}' — ${rule.reason}`)
  }
}

if (found.length > 0) {
  const message =
    `ARCHITECTURE BOUNDARY VIOLATION\n\n${found.join('\n')}\n\n` +
    `The file was written, but this breaks a layering invariant and scripts/agent/check.mjs ` +
    `will fail. Fix it now rather than at the end of the task.`
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: message },
      systemMessage: 'Architecture boundary violation introduced'
    })
  )
}

process.exit(0)
