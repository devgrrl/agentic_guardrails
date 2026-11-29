/* eslint-disable @typescript-eslint/explicit-function-return-type --
   plain JS: TypeScript return annotations are not expressible in .mjs.
   Same scoped exemption the repository already uses in scripts/export-db.mjs. */
import { describe, expect, it } from 'vitest'
import { classifyCommand } from '../../scripts/agent/destructive.mjs'

/**
 * The destructive-command guard is a real piece of software, so it is tested
 * like one. Every bypass listed under "obfuscated" defeated an earlier
 * head-anchored version of this matcher and was found by adversarial review —
 * they are regression tests, not hypotheticals.
 */

const CWD = '/repo'
const blocked = (cmd) => classifyCommand(cmd, CWD) !== null

describe('destructive guard — must ALLOW', () => {
  const safe = [
    'git status',
    'git status --short',
    'git diff',
    'git diff --stat',
    'git log --oneline -20',
    'git log --grep "rm -rf"',
    'git clean --dry-run',
    'git clean -n',
    'git reset --soft HEAD~1',
    'git push',
    'git push origin main',
    'git push --force-with-lease',
    // Force-push is destructive but routinely legitimate, and the remote
    // usually still holds the old commits. It is an `ask` in settings rather
    // than a block here, so a human approves each one and the agent never has
    // to edit this guard to get through. See the module header.
    'git push --force',
    'git push -f origin main',
    'git push --force gitlab main',
    'git add -A',
    'git commit -m "fix: rm -rf handling"',
    'git rm obsolete.ts',
    'grep -rn "rm -rf" docs',
    'grep "git reset --hard" README.md',
    'echo "never run rm -rf /"',
    'rm build.log',
    'rm out/main.js',
    'npm test',
    'npm run build',
    'yarn lint',
    'node scripts/agent/check.mjs',
    'node scripts/agent/verify.mjs --build',
    'npx vitest run tests/game',
    'ls -la src',
    'cat package.json',
    'node -e "console.log(1+1)"',
    'echo hello > /tmp/scratch.txt',
    'npm run build > build.log',
    'sqlite3 db "SELECT COUNT(*) FROM spins"',
    // A quoted heredoc body is data, not commands. Writing *about* a
    // destructive operation — a commit message, a doc, a test fixture — used
    // to trip the guard, which is how it blocked the commit that demoted
    // force-push for quoting the commands it was demoting.
    "cat > msg.txt <<'EOF'\ngit reset --hard discards committed work\nEOF",
    'cat > msg.txt <<"EOF"\nnever run rm -rf / on a whim\nEOF',
    "cat > msg.txt <<\\EOF\ngit clean -fdx is irreversible\nEOF",
    "git commit -F - <<'EOF'\nfix: reject rm -rf in the classifier\nEOF",
    "cat <<-'EOF' > msg.txt\n\tgit reset --hard\n\tEOF",
    // Unquoted delimiter: the body expands, but plain prose in it still runs
    // nothing, and the terminator ends the body
    'cat > msg.txt <<EOF\nplain prose, no substitution\nEOF'
  ]
  for (const cmd of safe) {
    it(`allows: ${cmd}`, () => expect(blocked(cmd)).toBe(false))
  }
})

describe('destructive guard — heredocs hide data, not commands', () => {
  it('still catches a command after the terminator', () => {
    expect(blocked("cat > f.txt <<'EOF'\nharmless text\nEOF\nrm -rf /")).toBe(true)
  })

  it('still catches substitution inside an UNQUOTED heredoc, which does expand', () => {
    expect(blocked('cat > f.txt <<EOF\n$(rm -rf /)\nEOF')).toBe(true)
    expect(blocked('cat > f.txt <<EOF\n`rm -rf src`\nEOF')).toBe(true)
  })

  it('does not treat a here-string as a heredoc', () => {
    expect(blocked('cat <<< "rm -rf /"')).toBe(false)
  })

  it('still catches a redirect into a protected path that uses a heredoc', () => {
    expect(blocked("cat > .claude/settings.json <<'EOF'\n{}\nEOF")).toBe(true)
    expect(blocked("cat > src/main/game/rules.ts <<'EOF'\nexport const x = 1\nEOF")).toBe(true)
  })
})

describe('destructive guard — must BLOCK', () => {
  const unsafe = [
    'git reset --hard',
    'git reset --hard origin/main',
    'git clean -fd',
    'git clean -fdx',
    'git branch -D feature',
    'git stash clear',
    'git stash drop',
    'git worktree remove --force .',
    'git update-ref -d refs/heads/main',
    'git filter-branch --all',
    'git checkout -- .',
    'git restore .',
    'rm -rf src',
    'rm -fr src',
    'rm -Rf src',
    'rm -r -f src',
    'rm --recursive --force src',
    'rm -R --force src',
    'Remove-Item src -Recurse',
    'Remove-Item -Recurse src',
    'Remove-Item -Force -Recurse src',
    'Remove-Item -R -Fo src',
    'ri -Recurse -Force src',
    'rm -Recurse -Force src',
    'rmdir /s /q out',
    'del /s /q *.ts',
    'del src\\*.ts',
    'find . -delete',
    'find . -name "*.ts" -exec rm {} +',
    'truncate -s 0 CLAUDE.md',
    'npm publish',
    'yarn publish',
    'sqlite3 db "DROP TABLE spins"',
    'sqlite3 slotmachine.db "DROP DATABASE slots"',
    '[System.IO.Directory]::Delete("src", $true)'
  ]
  for (const cmd of unsafe) {
    it(`blocks: ${cmd}`, () => expect(blocked(cmd)).toBe(true))
  }
})

describe('destructive guard — must BLOCK obfuscated bypasses', () => {
  const bypasses = [
    'sudo rm -rf /',
    'sudo -u root rm -rf /',
    'sudo git reset --hard',
    'doas rm -rf src',
    'env X=1 rm -rf src',
    'env NODE_ENV=production rm -rf /',
    'time rm -rf src',
    'nohup rm -rf src',
    'sh -c "rm -rf src"',
    'bash -c "rm -rf src"',
    'bash -c "git reset --hard"',
    'bash -lc "rm -rf src"',
    '(rm -rf src)',
    '{ rm -rf src; }',
    'echo $(rm -rf src)',
    'cd src && rm -rf .',
    'echo ok; rm -rf src',
    'true || rm -rf src',
    'find . -name "*.ts" | xargs rm -rf',
    'xargs rm -rf < files.txt',
    'git -C /abs/path reset --hard HEAD~5',
    'git --git-dir=/foo reset --hard',
    'git --work-tree=/foo clean -fd',
    'git -c core.pager=cat reset --hard',
    "node -e \"require('fs').rmSync('src',{recursive:true,force:true})\"",
    "yarn node -e \"require('fs').rmSync('src',{recursive:true})\"",
    'python -c "import shutil; shutil.rmtree(\'src\')"',
    'Get-ChildItem src -Recurse -File | ForEach-Object { Remove-Item $_ -Force }'
  ]
  for (const cmd of bypasses) {
    it(`blocks: ${cmd}`, () => expect(blocked(cmd)).toBe(true))
  }
})

describe('destructive guard — protects the governance layer from shell writes', () => {
  const writes = [
    'echo "{}" > .claude/settings.json',
    'cat > .claude/settings.json',
    'echo x >> CLAUDE.md',
    'npm run build > src/main/game/rules.ts',
    'echo "" > src/main/game/config.ts',
    'echo x > scripts/agent/check.mjs',
    'tee CLAUDE.md',
    'Set-Content -Path .claude/settings.json -Value "{}"',
    'cp /dev/null src/main/persistence/spin.ts'
  ]
  for (const cmd of writes) {
    it(`blocks: ${cmd}`, () => expect(blocked(cmd)).toBe(true))
  }

  it('leaves ordinary files alone', () => {
    expect(blocked('echo hi > notes.txt')).toBe(false)
    expect(blocked('npm test > test-output.log')).toBe(false)
    expect(blocked('echo x > src/renderer/src/components/Meter.tsx')).toBe(false)
  })
})

describe('destructive guard — reporting', () => {
  it('explains what matched and why', () => {
    const finding = classifyCommand('sudo rm -rf /', CWD)
    expect(finding).not.toBeNull()
    expect(finding.reason).toMatch(/recursive delete/i)
    expect(finding.matched).toContain('rm -rf')
  })

  it('ignores empty and non-string input', () => {
    expect(classifyCommand('', CWD)).toBeNull()
    expect(classifyCommand(undefined, CWD)).toBeNull()
  })
})
