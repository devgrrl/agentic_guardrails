#!/usr/bin/env node
/* eslint-disable @typescript-eslint/explicit-function-return-type --
   plain JS: TypeScript return annotations are not expressible in .mjs.
   Same scoped exemption the repository already uses in scripts/export-db.mjs. */
/**
 * Deterministic compliance checker for this repository.
 *
 * Checks only invariants that are real here and mechanically decidable:
 *
 *   1. no `any` in a type position          (TypeScript AST, not regex)
 *   2. no @ts-ignore / @ts-nocheck          (comment ranges, not regex)
 *   3. architecture import boundaries       (TypeScript AST)
 *   4. game-mechanics files changed         (advisory, needs git)
 *   5. governance files changed             (advisory, needs git)
 *   6. dependency changes                   (advisory, needs git)
 *
 * Parsing with the TypeScript compiler rather than matching text is what
 * keeps 1-3 honest: the word "any" in a comment, a string, or an identifier
 * like `company` is not a type annotation, and a regex cannot tell.
 *
 * Exits non-zero when a hard invariant is violated. Advisories never fail the
 * run on their own — they exist to force a statement, not to block work.
 *
 *   node scripts/agent/check.mjs
 *   node scripts/agent/check.mjs --json
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve, dirname } from 'node:path'
import ts from 'typescript'
import { changedFiles } from './changed-files.mjs'
import { BOUNDARIES, isGameLogic, isGovernance, norm } from './policy.mjs'

const ROOT = resolve(
  dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
  '../..'
)
const SRC_DIRS = ['src', 'tests']
const SKIP_DIRS = new Set(['node_modules', 'out', 'dist', '.git', 'screenshot-harness'])

const violations = []
const advisories = []

/* ------------------------------------------------------------------ files */

function collect(dir, acc = []) {
  let entries
  try {
    entries = readdirSync(dir)
  } catch {
    return acc
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry)) continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) collect(full, acc)
    else if (/\.(ts|tsx|mts|cts)$/.test(entry)) acc.push(full)
  }
  return acc
}

const files = SRC_DIRS.flatMap((d) => collect(join(ROOT, d)))

/* ------------------------------------------- 1 + 2: type-system integrity */

/**
 * `any` is only a problem in a type position. This walks the AST and reports
 * AnyKeyword nodes, which by construction excludes comments, string literals
 * and identifiers that merely contain the letters.
 */
function checkTypeSafety(file, source, text) {
  const rel = norm(relative(ROOT, file))

  const visit = (node) => {
    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
      violations.push({
        rule: 'no-any',
        file: rel,
        line: line + 1,
        detail: '`any` in a type position — describe the type or use `unknown` at a real boundary'
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  // Suppression comments, found by scanning comment ranges rather than lines,
  // so a matching string literal is not mistaken for a directive.
  const seen = new Set()
  const scanComments = (pos) => {
    for (const range of ts.getLeadingCommentRanges(text, pos) ?? []) {
      if (seen.has(range.pos)) continue
      seen.add(range.pos)
      const comment = text.slice(range.pos, range.end)
      const match = comment.match(/@ts-(ignore|nocheck)\b/)
      if (match) {
        const { line } = source.getLineAndCharacterOfPosition(range.pos)
        violations.push({
          rule: 'no-ts-suppression',
          file: rel,
          line: line + 1,
          detail: `@ts-${match[1]} disables the type checker instead of fixing the type`
        })
      }
    }
  }
  scanComments(0)
  source.statements.forEach((s) => scanComments(s.pos))
}

/* --------------------------------------------- 3: architecture boundaries */

function importsOf(source) {
  const specifiers = []
  const visit = (node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.push({ text: node.moduleSpecifier.text, node: node.moduleSpecifier })
    }
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require')) &&
      node.arguments.length > 0 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specifiers.push({ text: node.arguments[0].text, node: node.arguments[0] })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return specifiers
}

function checkBoundaries(file, source) {
  const rel = norm(relative(ROOT, file))
  for (const rule of BOUNDARIES) {
    if (!rel.startsWith(rule.from)) continue

    for (const { text, node } of importsOf(source)) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
      let bad = false

      if (rule.forbid?.some((re) => re.test(text))) bad = true

      if (!bad && rule.forbidRelativeTo && text.startsWith('.')) {
        // Resolve the relative import to a repo path before judging it
        const target = norm(relative(ROOT, resolve(dirname(file), text)))
        if (rule.forbidRelativeTo.some((prefix) => target.startsWith(prefix))) bad = true
      }

      if (bad) {
        violations.push({
          rule: 'architecture',
          file: rel,
          line: line + 1,
          detail: `imports '${text}' — ${rule.reason}`
        })
      }
    }
  }
}

for (const file of files) {
  const text = readFileSync(file, 'utf8')
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  checkTypeSafety(file, source, text)
  checkBoundaries(file, source)
}

/* --------------------------------------------------- 4-6: change advisories */

const changed = changedFiles()

if (!changed.available) {
  advisories.push({
    rule: 'diff-unavailable',
    detail: `change-based checks NOT AVAILABLE: ${changed.reason}`
  })
} else {
  const game = changed.files.filter(isGameLogic)
  if (game.length > 0) {
    advisories.push({
      rule: 'game-logic-changed',
      detail:
        'authoritative game mechanics changed — required: relevant tests, typecheck, an ' +
        'explicit behavioural summary, and payout/probability verification',
      files: game
    })
  }

  const gov = changed.files.filter(isGovernance)
  if (gov.length > 0) {
    advisories.push({
      rule: 'governance-changed',
      detail:
        'the governance layer changed — this is a high-impact change category and must be ' +
        'called out explicitly in the final report with justification',
      files: gov
    })
  }

  if (changed.files.some((f) => norm(f) === 'package.json')) {
    advisories.push({
      rule: 'dependencies-changed',
      detail: 'package.json changed — confirm no dependency was added without justification'
    })
  }
}

/* ------------------------------------------------------------------ report */

const failed = violations.length > 0

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ ok: !failed, violations, advisories }, null, 2))
} else {
  console.log(`AGENT COMPLIANCE CHECK  (${files.length} TypeScript files)\n`)
  const byRule = (r) => violations.filter((v) => v.rule === r).length
  const line = (label, n) => console.log(`${label}: ${n === 0 ? 'PASS' : `FAIL (${n})`}`)
  line('no-any            ', byRule('no-any'))
  line('no-ts-suppression ', byRule('no-ts-suppression'))
  line('architecture      ', byRule('architecture'))

  if (failed) {
    console.log('\nViolations:')
    for (const v of violations) console.log(`  ${v.file}:${v.line}  [${v.rule}] ${v.detail}`)
  }
  if (advisories.length > 0) {
    console.log('\nAdvisories (not failures — they require a statement, not a fix):')
    for (const a of advisories) {
      console.log(`  [${a.rule}] ${a.detail}`)
      for (const f of a.files ?? []) console.log(`      ${f}`)
    }
  }
}

process.exit(failed ? 1 : 0)
