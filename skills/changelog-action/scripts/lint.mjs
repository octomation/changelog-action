// lint runs actionlint, where it is there, as the last post-condition of
// the plan: the workflows the plan writes are linted as planned and as
// they are, each set in a directory of its own that is the root of a git
// repository with the rest of the project linked in, and a diagnostic the planned set has and the set as it is
// has not is the plan's.
//
// The binary: CHANGELOG_ACTIONLINT when it is set (empty turns the step
// off), else actionlint on PATH. shellcheck and pyflakes are passed when
// they are on PATH, else turned off; nothing is downloaded.

import { execFileSync } from 'node:child_process'
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, posix } from 'node:path'

const executable = (file) => {
  try {
    accessSync(file, constants.X_OK)
    return statSync(file).isFile()
  } catch {
    return false
  }
}

// onPath finds an executable by its name on PATH, or null.
const onPath = (name, env) => (env.PATH ?? '').split(delimiter).filter(Boolean).map((d) => join(d, name)).find(executable) ?? null

// linter tells how the workflows are linted: { bin, shellcheck, pyflakes },
// or { skip: why } when they are not.
export function linter(env = process.env) {
  const given = env.CHANGELOG_ACTIONLINT
  if (given === '') return { skip: 'CHANGELOG_ACTIONLINT is empty' }
  const bin = given ?? onPath('actionlint', env)
  if (!bin) return { skip: 'no actionlint on PATH' }
  if (!executable(bin)) return { skip: `${bin} is not an executable file` }
  return { bin, shellcheck: onPath('shellcheck', env) ?? '', pyflakes: onPath('pyflakes', env) ?? '' }
}

// run lints files (paths under .github/workflows) of a set of workflows,
// { path: text }, and gives the diagnostics: [{ file, line, kind, message }].
// The set goes into .github/workflows of a new git repository; everything
// else of root, local actions and the configuration of actionlint among
// it, is linked there as it is, .git aside.
function run(tool, root, set, files) {
  const dir = mkdtempSync(join(tmpdir(), 'changelog-skill-lint-'))
  try {
    execFileSync('git', ['init', '-q', dir], { stdio: 'ignore' })
    for (const e of readdirSync(root)) if (e !== '.git' && e !== '.github') symlinkSync(join(root, e), join(dir, e))
    mkdirSync(join(dir, '.github/workflows'), { recursive: true })
    if (existsSync(join(root, '.github'))) for (const e of readdirSync(join(root, '.github'))) if (e !== 'workflows') symlinkSync(join(root, '.github', e), join(dir, '.github', e))
    for (const [file, text] of Object.entries(set)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true })
      writeFileSync(join(dir, file), text)
    }
    let out
    try {
      out = execFileSync(tool.bin, ['-format', '{{json .}}', `-shellcheck=${tool.shellcheck}`, `-pyflakes=${tool.pyflakes}`, ...files], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 })
    } catch (err) {
      // exit 1: diagnostics on stdout; anything else, the linter failed
      if (err.status !== 1 || !err.stdout) throw new Error(`actionlint failed: ${(err.stderr || err.message).trim().split('\n')[0]}`)
      out = err.stdout
    }
    const list = JSON.parse(out.trim() || '[]')
    if (!Array.isArray(list)) throw new Error('actionlint gave no list of diagnostics')
    // a message that names the directory names the root of the set
    const here = (m) => [realpathSync(dir), dir].reduce((t, d) => t.split(d).join('.'), m)
    return list.map((d) => ({ file: posix.normalize(String(d.filepath)), line: Number(d.line) || 1, kind: String(d.kind), message: here(String(d.message)) }))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// fresh lints the files the plan writes, writes { path: text }, against
// the workflows as they are, now { path: text }, under root: the
// diagnostics of the planned files that the files as they are have not,
// by file, kind and message, lines aside, as often as they are new. A
// message that points at another place, line:N,col:M (a duplicate step id,
// key or matrix value), keeps its column and loses its line, which moves
// when the plan writes lines above it. It throws when actionlint cannot be
// run.
export function fresh(tool, root, now, writes) {
  const files = Object.keys(writes)
  if (!files.length) return []
  const planned = run(tool, root, { ...now, ...writes }, files)
  const there = files.filter((f) => Object.hasOwn(now, f))
  const was = there.length ? run(tool, root, now, there) : []
  const key = (d) => `${d.file}\0${d.kind}\0${d.message.replace(/\bline:\d+,col:/g, 'line:,col:')}`
  const count = new Map()
  for (const d of was) count.set(key(d), (count.get(key(d)) ?? 0) + 1)
  return planned.filter((d) => {
    const n = count.get(key(d)) ?? 0
    if (n > 0) count.set(key(d), n - 1)
    return n === 0
  })
}
