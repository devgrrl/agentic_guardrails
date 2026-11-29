/* eslint-disable @typescript-eslint/explicit-function-return-type --
   plain JS: TypeScript return annotations are not expressible in .mjs.
   Same scoped exemption the repository already uses in scripts/export-db.mjs. */
/**
 * Classifier for destructive shell commands.
 *
 * Lives here rather than inside the hook because it turned into a real piece
 * of software, and real software gets unit tests: see
 * tests/agent/destructive.test.mjs. The hook
 * (.claude/hooks/guard-destructive-command.mjs) is a thin adapter over this.
 *
 * ── Scope ────────────────────────────────────────────────────────────────
 * Destructive operations are enforced deterministically because they are
 * high-impact and hard to recover from, not because instructions never work.
 * This is **defence in depth, not a sandbox**: Claude Code's permission rules
 * are the primary access control, and this adds a deterministic backstop
 * underneath them.
 *
 * It can be defeated by a determined caller — an interpreter given base64,
 * a compiled binary, a script file written first and run later. It is aimed
 * at the destructive commands an agent actually reaches for, including the
 * obfuscated spellings that defeat naive matching:
 *
 *   sudo rm -rf /        env X=1 rm -rf src      rm -Rf src
 *   bash -c "rm -rf x"   $(rm -rf x)             git -C /p reset --hard
 *   Remove-Item -R -Fo   find . -delete          > src/main/game/rules.ts
 *
 * ── Deliberately allowed ─────────────────────────────────────────────────
 * git clean --dry-run, git reset --soft, and `rm` on a single file. The aim
 * is to block the irreversible, not to make the agent ask permission to
 * delete a temp file.
 *
 * `git push --force` is deliberately NOT blocked here. It is destructive,
 * but it destroys commits a remote usually still holds in its reflog, and it
 * is the one destructive operation with a routine legitimate use: publishing
 * a rewritten history. Blocking it outright meant the agent could not do it
 * even with the repository owner present and asking, and the only route
 * through was to edit this file — the worst possible outcome for a control.
 * It is an `ask` in .claude/settings.json instead, so a human still approves
 * every one. See docs/AI_FAILURE_MODES.md #10.
 */
import { isGameLogic, isGovernance, norm } from './policy.mjs'

/** Remove quoted strings so their contents cannot trigger a rule */
const stripLiterals = (s) => s.replace(/'[^']*'/g, "''").replace(/"[^"]*"/g, '""')

/** `<<EOF`, `<<-EOF`, `<<'EOF'`, `<<"EOF"`, `<<\EOF` — `<<<` here-strings do not match */
const HEREDOC = /<<-?[ \t]*(?:'([A-Za-z_]\w*)'|"([A-Za-z_]\w*)"|\\([A-Za-z_]\w*)|([A-Za-z_]\w*))/g

/**
 * Remove heredoc bodies, which are data the shell writes rather than commands
 * it runs — the same reasoning as stripLiterals, applied to the other way a
 * shell carries text.
 *
 * The distinction that matters is the delimiter. A quoted or backslash-escaped
 * one makes the body wholly literal: nothing in it can execute, so it is
 * dropped. A bare `<<EOF` still expands `$(...)` and backticks inside the
 * body, so that body is left in place to be analysed. Erasing it would be a
 * real hole, and the conservative direction costs a false positive, not a miss.
 *
 * Text after the terminator is preserved, so a destructive command following a
 * heredoc is still caught.
 *
 * This exists because writing *about* a destructive command tripped the guard:
 * a commit message that quoted the very commands it was demoting, inside a
 * quoted heredoc, was refused. Documenting a control should not require
 * evading it.
 */
function stripHeredocs(command) {
  if (!command.includes('<<')) return command
  const lines = command.split('\n')
  const out = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i++]
    out.push(line)
    // Several heredocs may open on one line; their bodies follow in order
    for (const op of line.matchAll(HEREDOC)) {
      const delimiter = op[1] ?? op[2] ?? op[3] ?? op[4]
      const literal = op[4] === undefined
      const indented = op[0].startsWith('<<-')
      const body = []
      while (i < lines.length) {
        const current = lines[i++]
        if ((indented ? current.replace(/^[\t ]+/, '') : current).trimEnd() === delimiter) break
        body.push(current)
      }
      if (!literal) out.push(...body)
    }
  }
  return out.join('\n')
}

/**
 * Split into individually-executed commands, including subshells and command
 * substitution so `echo $(rm -rf x)` exposes the inner command.
 */
const split = (s) =>
  s
    .split(/\n|;|&&|\|\||\||\$\(|`|\(|\)|\{|\}/)
    .map((part) => part.trim())
    .filter(Boolean)

/** Wrappers that take another command as their argument */
const WRAPPERS = [
  /^sudo\s+((-[A-Za-z]+|--[A-Za-z-]+)(=\S+|\s+\S+)?\s+)*/i,
  /^doas\s+/i,
  /^env\s+([A-Za-z_][A-Za-z0-9_]*=\S*\s+)*/i,
  /^(time|nohup|command|exec|builtin|eval|caffeinate)\s+/i,
  /^xargs\s+(-[A-Za-z0-9]+(\s+\S+)?\s+)*/i,
  /^(npx|pnpm\s+dlx|yarn\s+dlx|yarn|npm\s+exec|pnpm\s+exec)\s+(-[A-Za-z-]+\s+)*/i,
  /^(then|else|do)\s+/i
]

function unwrap(segment) {
  let s = segment
  for (let i = 0; i < 8; i++) {
    const before = s
    for (const wrapper of WRAPPERS) s = s.replace(wrapper, '')
    if (s === before) break
  }
  return s.trim()
}

/** git's global options sit before the subcommand and would hide every rule */
const stripGitGlobals = (s) =>
  s.replace(
    /^git\s+((-C\s+\S+|--git-dir(=|\s+)\S+|--work-tree(=|\s+)\S+|-c\s+\S+|--no-pager|-P)\s+)+/i,
    'git '
  )

/** Every flag in a segment, expanded so -Rf counts as both -R and -f */
function flagsOf(segment) {
  const flags = new Set()
  for (const token of segment.split(/\s+/).slice(1)) {
    if (/^--[A-Za-z-]+$/.test(token)) flags.add(token.toLowerCase())
    else if (/^-[A-Za-z]+$/.test(token)) for (const ch of token.slice(1)) flags.add(`-${ch}`)
  }
  return flags
}

const has = (flags, ...names) => names.some((n) => flags.has(n))

/** PowerShell accepts any unambiguous prefix: -R, -Rec and -Recurse all match */
function hasPsSwitch(segment, full) {
  for (const match of segment.matchAll(/\s-([A-Za-z]+)\b/g)) {
    if (full.toLowerCase().startsWith(match[1].toLowerCase())) return true
  }
  return false
}

/** Payloads of `sh -c "..."` and friends, taken from the raw text */
function shellPayloads(raw) {
  const out = []
  // -lc and -euc combine the command flag with others in a single token
  const re =
    /\b(?:bash|sh|zsh|dash|ksh|pwsh|powershell)\s+(?:-[A-Za-z]*\s+)*-[A-Za-z]*c\s+(['"])([\s\S]*?)\1/gi
  for (const m of raw.matchAll(re)) out.push(m[2])
  return out
}

/** Destructive filesystem calls inside interpreter source */
const INTERPRETER = /^(node|deno|bun|python3?|ruby|perl|php)\b/i
const INLINE_CODE = /\s(-e|-c|--eval|--exec)\b|\s-\s*<|\s-\s*$/
const CODE_DESTRUCTION =
  /\brmSync\b|\brmdirSync\b|\bunlinkSync\b|\bfs\.rm\b|\bshutil\.rmtree\b|\bos\.(remove|unlink|rmdir)\b|\bFileUtils\.rm_rf\b|\brm\s+-[rR]/

export function classifyCommand(command, cwd = '', depth = 0) {
  if (typeof command !== 'string' || command.trim() === '' || depth > 3) return null

  // Heredoc bodies are written, not run, so they come out before anything
  // else reads the text — including the nested-shell scan below, which would
  // otherwise find a shell invocation quoted inside a document.
  const source = stripHeredocs(command)

  // Nested shells hide their payload inside a quoted string, which the
  // literal-stripping below would erase. Analyse those payloads first.
  for (const payload of shellPayloads(source)) {
    const nested = classifyCommand(payload, cwd, depth + 1)
    if (nested) return nested
  }

  const stripped = stripLiterals(source)

  for (const rawSegment of split(stripped)) {
    const seg = stripGitGlobals(unwrap(rawSegment))
    const flags = flagsOf(seg)
    const hit = (reason) => ({ matched: seg, reason })

    /* POSIX rm. -Recurse also lands here via the char-split, covering the
       PowerShell alias `rm -Recurse -Force`. */
    if (/^rm\b/i.test(seg) && has(flags, '-r', '-R', '--recursive')) {
      return hit('a recursive delete removes a whole directory tree')
    }

    /* PowerShell removal */
    if (/^(Remove-Item|ri|rmdir|rd|del|erase|Clear-Content)\b/i.test(seg)) {
      if (hasPsSwitch(seg, 'Recurse') || /\/s\b/i.test(seg)) {
        return hit('a recursive delete removes a whole directory tree')
      }
      if (/[*?]/.test(seg)) return hit('a wildcard delete removes every matching file')
    }

    /* find -delete / -exec rm */
    if (/^find\b/i.test(seg) && /\s-delete\b|-exec(dir)?\s+rm\b|-ok\s+rm\b/i.test(seg)) {
      return hit('find -delete / -exec rm removes matched files irrecoverably')
    }

    /* .NET directory deletion from PowerShell */
    if (/\[System\.IO\.(Directory|File)\]::(Delete|Remove)/i.test(seg)) {
      return hit('a .NET filesystem delete removes files irrecoverably')
    }

    /* An interpreter given inline code that deletes things.
       Scoped to the code payload after -e/-c, not the whole command line:
       scanning the entire command blocked an unrelated heredoc that merely
       *mentioned* `rm -rf` while editing this file's own documentation. */
    if (INTERPRETER.test(seg) && INLINE_CODE.test(seg)) {
      const payload = command.match(/\s(?:-e|-c|--eval|--exec)\s+(['"])([\s\S]*?)\1/)?.[2] ?? ''
      if (CODE_DESTRUCTION.test(payload)) {
        return hit('inline interpreter code performing a recursive delete')
      }
    }

    /* git */
    if (/^git\b/i.test(seg)) {
      const GIT = [
        [
          /^git\s+reset\b/i,
          () => has(flags, '--hard'),
          'git reset --hard discards committed and staged work'
        ],
        [
          /^git\s+clean\b/i,
          () => !has(flags, '-n', '--dry-run'),
          'git clean deletes untracked files irrecoverably'
        ],
        [/^git\s+checkout\s+(--\s+)?\.$/i, () => true, 'discards all working-tree changes'],
        [/^git\s+restore\s+(.*\s)?\.$/i, () => true, 'discards all working-tree changes'],
        [
          /^git\s+branch\b/i,
          () => has(flags, '-D'),
          'force-deleting a branch can discard unmerged work'
        ],
        [/^git\s+rm\b/i, () => has(flags, '-r', '-R'), 'git rm -r deletes tracked files'],
        [
          /^git\s+worktree\s+remove\b/i,
          () => true,
          'removing a worktree discards its uncommitted work'
        ],
        [/^git\s+update-ref\b/i, () => has(flags, '-d'), 'deleting a ref can orphan commits'],
        [/^git\s+stash\s+(drop|clear)\b/i, () => true, 'dropping a stash discards the work in it'],
        [/^git\s+filter-branch\b/i, () => true, 'history rewriting'],
        [/^git\s+reflog\s+expire\b/i, () => true, 'expiring the reflog removes the recovery path']
      ]
      for (const [pattern, applies, reason] of GIT) {
        if (pattern.test(seg) && applies()) return hit(reason)
      }
    }

    // `yarn` is peeled as a wrapper, so check before unwrapping too
    if (/^(npm|yarn|pnpm)\s+publish\b/i.test(rawSegment) || /^publish\b/i.test(seg)) {
      return hit('publishing is an outward-facing, irreversible action')
    }
    if (/^(truncate|shred)\b/i.test(seg)) {
      return hit('truncating or shredding destroys file contents')
    }
  }

  /* A pipeline that enumerates files and deletes each one */
  if (/Get-ChildItem|\bgci\b|\bls\b/i.test(stripped) && /Remove-Item|\bri\b/i.test(stripped)) {
    return { matched: command.trim(), reason: 'a pipeline deleting every enumerated file' }
  }

  /* Shell redirection bypasses the Edit permission rules entirely, so without
     this an agent could rewrite its own governance layer or the payout table
     through Bash with no prompt and no edit guard. */
  const target = (path) => {
    const rel = norm(path)
      .replace(/^["']|["']$/g, '')
      .replace(norm(cwd) + '/', '')
    return isGovernance(rel) || isGameLogic(rel)
  }
  const writes = [
    ...stripped.matchAll(/>>?\s*([^\s|;&()]+)/g),
    ...stripped.matchAll(/\btee\s+(?:-a\s+)?([^\s|;&()]+)/gi),
    ...command.matchAll(/-(?:Path|FilePath)\s+([^\s|;&()]+)/gi),
    ...command.matchAll(/\bcp\s+\/dev\/null\s+([^\s|;&()]+)/gi)
  ]
  for (const [, path] of writes) {
    if (path && target(path)) {
      return {
        matched: path,
        reason:
          'this would overwrite a governance or game-mechanics file through the shell, ' +
          'bypassing the edit guards — use the editor so the change is reviewed'
      }
    }
  }

  /* Destructive SQL, gated on an actual database client so that writing or
     grepping the statement is not blocked. Matched raw: SQL is always quoted. */
  for (const seg of split(command)) {
    if (
      !INTERPRETER.test(unwrap(seg)) &&
      /^(sqlite3|psql|mysql|mariadb|mongosh?)\b/i.test(unwrap(seg))
    ) {
      if (/\bDROP\s+(DATABASE|TABLE)\b/i.test(seg)) {
        return {
          matched: seg,
          reason: 'dropping a database or table destroys persisted game history'
        }
      }
      if (/\bTRUNCATE\s+TABLE\b/i.test(seg)) {
        return { matched: seg, reason: 'truncating a table destroys persisted game history' }
      }
    }
  }

  return null
}
