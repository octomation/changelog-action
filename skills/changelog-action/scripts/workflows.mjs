// The workflows of the hub layout for the changelog channel: the job hub and
// the job changelog in the release workflow, and the job hub-check with the
// region check:changelog in CI. The region link:changelog of
// .github/workflows/cd.hub.yml is written by changelog-action connect, the
// action's own command, which connect.mjs runs. The rules are those of the
// hub skills, so any order of them gives the same bytes:
//
// - a region is the lines `# hub:<kind>:<channel> vN` … `# /hub:<kind>:<channel>`
//   between `# hub:<pair> begin` and `# hub:<pair> end`; regions stand in the
//   alphabetical order of their channel, a new one after the previous one,
//   else right after `begin`;
// - a region of the same version and text stays; an edited or older one is
//   replaced whole and its diff shown; a newer one stays and is named;
// - an unclosed pair of markers or a region met twice refuses, and nothing
//   of that file is written;
// - a job missing from `jobs:` goes to its end, after exactly one empty
//   line; the file ends with one newline;
// - text outside the markers is never changed.
//
// The job changelog announces the release after it is published, as the
// action asks: a job of the release workflow between the markers
// `# hub:announce:changelog v1` and `# /hub:announce:changelog`, one job of
// a matrix per changelog, its row. A region whose job has no matrix, a pair
// of steps per changelog as v0.3 wrote it, is read and replaced by the
// matrix with the same changelogs: the form tells them apart, not the number.
//
// The plan writes what could compete only on proof that nothing competes,
// and the proof never rests on recognising a release command:
//
// - the minimal cd.yml is written only when every workflow is read for
//   certain and none can run on a push of a tag: none has `create`,
//   `workflow_run`, or a `push` that is not limited to branches alone (a
//   push with no filter, with `tags` or `tags-ignore`, or with paths only
//   runs on tags);
// - the job changelog is added only when no workflow names the action
//   outside a step read for certain as one that announces nothing (command
//   check, or link in cd.hub.yml); a step read for certain as publish in the
//   release workflow is the project's own announcement, named and left.
//
// cd.hub.yml counts in the first rule; the second needs every workflow
// read whole, and compares the action's name case aside. Whatever else
// names the action, or cannot be read, goes to a person with its file and
// line. The workflows are read whole by yaml.mjs, a small subset of YAML
// read for certain (certain). Before anything is written, every planned
// file passes a post-condition (wellFormed, and the two rules again on the
// planned files), or is left as it is and named.
//
// No dependencies.

import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { fresh } from './lint.mjs'
import { content, items, jobsLayout, readDocument, readOn, shift, Unsure, where } from './yaml.mjs'

export const CHANNEL = 'changelog'
export const ACTION = 'octomation/changelog-action'
export const HUB = '.github/workflows/cd.hub.yml'
const CALL = `./${HUB}`
export const DEFAULT_NOTE = 'docs/content/changelog/{tag}.md'

// origin reads the GitHub repository of the remote origin from the git
// configuration of root, a worktree too: owner/name in lower case, or null.
// git itself reads the value (quotes, escapes, includes); the URL must name
// the host github.com exactly, in the https, ssh or scp form.
export function origin(root) {
  try {
    let git = join(root, '.git')
    if (statSync(git).isFile()) {
      const m = /^gitdir: (.+)$/m.exec(readFileSync(git, 'utf8'))
      if (!m) return null
      git = resolve(root, m[1].trim())
      const common = join(git, 'commondir')
      if (existsSync(common)) git = resolve(git, readFileSync(common, 'utf8').trim())
    }
    const url = execFileSync('git', ['config', '--file', join(git, 'config'), '--includes', '--get', 'remote.origin.url'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' },
    }).trim()
    return githubRepository(url)
  } catch {
    return null
  }
}

// githubRepository: owner/name of a GitHub URL, or null.
export function githubRepository(url) {
  const m = /^(?:(?:https?|ssh|git):\/\/(?:[^@/\s]+@)?github\.com(?::[0-9]+)?\/|[^@/:\s]+@github\.com:)([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i.exec(url)
  return m ? m[1].toLowerCase() : null
}

// own tells the action's own repository: action.yml at its root and origin
// octomation/changelog-action. There the steps call the action by path,
// uses: ./, the code of the release commit; a commit cannot pin its own SHA.
export const own = (root) => existsSync(join(root, 'action.yml')) && origin(root) === ACTION

// diff prints the lines of a and b that differ, as - and +.
export function diff(a, b) {
  const out = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] === b[i]) continue
    if (a[i] !== undefined) out.push(`- ${a[i]}`)
    if (b[i] !== undefined) out.push(`+ ${b[i]}`)
  }
  return out.join('\n')
}

const split = (text) => {
  const trailing = text.endsWith('\n')
  return { lines: (trailing ? text.slice(0, -1) : text).split('\n'), trailing }
}
const join_ = ({ lines, trailing }) => lines.join('\n') + (trailing ? '\n' : '')
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')


const indentOf = (line) => /^ */.exec(line)[0].length

// inSteps proves that a pair of markers at lines b and e stands between the
// items of a list of steps, at their indentation: the content before b is
// the key steps: or a part of that list, the content after e is an item of
// it or comes after the list, and the markers stand at the column of its
// dashes (past the key when it has none yet). Else Unsure.
function inSteps(lines, b, e, file) {
  const m = indentOf(lines[b])
  if (indentOf(lines[e]) !== m) throw new Unsure(e, `${file}:${e + 1}: the end marker is not indented as its begin`)
  const layout = jobsLayout(lines)
  const job = layout.jobs.find((j) => j.start < b && e <= j.end)
  const key = job && where.get(job.value).keys.get('steps')
  if (key === undefined) throw new Unsure(b, `${file}:${b + 1}: the markers stand in no list of steps`)
  const steps = job.value.steps
  const list = steps === null ? null : where.get(steps)
  if (steps !== null && !list) throw new Unsure(key, `${file}:${key + 1}: steps: is not a block list`)
  const end = list ? list.end : key
  const before = layout.items.filter((it) => it.n < b).at(-1)
  const after = layout.items.find((it) => it.n > e)
  const fits = list ? m === list.indent : m >= indentOf(lines[key])
  if (!fits || before.last >= b || before.n < key || before.n > end || (after && after.n <= end && !list.items.includes(after.n))) {
    throw new Unsure(b, `${file}:${b + 1}: the markers do not stand between the steps of the job ${job.name} at their indentation`)
  }
}

// shiftAt is shift, its Unsure at the line of the markers.
function shiftAt(text, d, line, file) {
  try {
    return shift(text, d)
  } catch (err) {
    if (err instanceof Unsure) throw new Unsure(line, `${file}:${line + 1}: ${err.message}`)
    throw err
  }
}

// region puts the region text (its lines, markers included) between the
// pair markers of the file, at the indentation of the markers; returns the
// new lines. file: the name for the messages.
export function region(lines, { file, pair, kind, channel, text }, report) {
  const begins = lines.flatMap((l, i) => (l.trim() === `# hub:${pair} begin` ? [i] : []))
  const ends = lines.flatMap((l, i) => (l.trim() === `# hub:${pair} end` ? [i] : []))
  if (!begins.length && !ends.length) throw new Error(`${file}: no # hub:${pair} begin … # hub:${pair} end`)
  if (begins.length !== 1 || ends.length !== 1 || ends[0] < begins[0]) throw new Error(`${file}:${[...begins, ...ends].sort((a, b) => a - b)[0] + 1}: the markers # hub:${pair} begin and end are not one pair`)
  const [b, e] = [begins[0], ends[0]]
  inSteps(lines, b, e, file)
  const m = indentOf(lines[b])
  const raw = text.replace(/\n$/, '').split('\n')
  const ours = shiftAt(raw.join('\n'), m - indentOf(raw[0]), b, file).split('\n')
  const version = Number(/ v([0-9]+)$/.exec(ours[0])[1])
  const START = new RegExp(`^\\s*# hub:${esc(kind)}:([a-z0-9-]+) v([0-9]+)$`)
  const END = new RegExp(`^\\s*# /hub:${esc(kind)}:([a-z0-9-]+)$`)
  const found = []
  let open = null
  for (let i = b + 1; i < e; i++) {
    let r
    if ((r = START.exec(lines[i]))) {
      if (open) throw new Error(`${file}:${i + 1}: # hub:${kind}:${r[1]} opens inside # hub:${kind}:${open.channel}`)
      open = { channel: r[1], version: Number(r[2]), start: i }
    } else if ((r = END.exec(lines[i]))) {
      if (!open || open.channel !== r[1]) throw new Error(`${file}:${i + 1}: # /hub:${kind}:${r[1]} closes no region`)
      found.push({ ...open, end: i })
      open = null
    }
  }
  if (open) throw new Error(`${file}:${open.start + 1}: # hub:${kind}:${open.channel} is not closed`)
  const seen = new Set()
  for (const r of found) {
    if (seen.has(r.channel)) throw new Error(`${file}:${r.start + 1}: # hub:${kind}:${r.channel} is met twice; keep one`)
    seen.add(r.channel)
  }
  const held = found.find((r) => r.channel === channel)
  if (held) {
    const now = lines.slice(held.start, held.end + 1)
    if (held.version > version) {
      report.push(`${file}: hub:${kind}:${channel} v${held.version} is newer than this skill's v${version}: left as it is`)
      return lines
    }
    if (held.version === version && now.join('\n') === ours.join('\n')) return lines
    report.push(`${file}: hub:${kind}:${channel} v${held.version} ${held.version === version ? 'differs from this skill\'s text (edited by hand, or another pin of the action)' : `is older than v${version}`}; it is replaced:\n${diff(now, ours)}`)
    return [...lines.slice(0, held.start), ...ours, ...lines.slice(held.end + 1)]
  }
  const before = found.filter((r) => r.channel < channel).at(-1)
  const at = before ? before.end + 1 : b + 1
  report.push(`${file}: hub:${kind}:${channel} v${version} inserted`)
  return [...lines.slice(0, at), ...ours, ...lines.slice(at)]
}

// jobsOf lists the jobs of a workflow read for certain (yaml.mjs): name,
// first and last line, body, value; it throws Unsure otherwise.
export const jobsOf = (lines) => jobsLayout(lines).jobs

// jobNamed finds a job by its id, case aside, as GitHub reads ids.
const jobNamed = (jobs, name) => jobs.find((j) => j.name.toLowerCase() === name)

// addJob puts a job's text, written with jobs at two spaces, at the end of
// jobs:, at the indentation of the file's own jobs, after exactly one empty
// line. When jobs: ends the file, the empty lines after it go: the file
// ends with the job and one newline (the caller keeps trailing = true).
export function addJob(lines, text) {
  const layout = jobsLayout(lines)
  const job = shift(text.replace(/\n$/, ''), layout.indent - 2).split('\n')
  const rest = lines.slice(layout.end)
  if (rest.every((l) => l.trim() === '')) return [...lines.slice(0, layout.end), '', ...job]
  // another top-level key follows: one empty line between the job and it
  let k = 0
  while (rest[k].trim() === '') k++
  return [...lines.slice(0, layout.end), '', ...job, '', ...rest.slice(k)]
}

// A sample of a stable release tag: a filter of tags that takes it names
// the release tags. It only ever proves that a workflow is the release
// workflow, never that one is not.
const SAMPLE = 'v1.2.3'

// glob is a filter pattern of GitHub as a RegExp: * any but /, ** any, ?
// and + after a character, [...] a class.
function glob(p) {
  let re = ''
  for (let i = 0; i < p.length; i++) {
    const c = p[i]
    if (c === '*') {
      if (p[i + 1] === '*') {
        re += '.*'
        i++
      } else re += '[^/]*'
    } else if (c === '?' || c === '+') re += c
    else if (c === '[') {
      const j = p.indexOf(']', i)
      if (j < 0) return null
      re += p.slice(i, j + 1)
      i = j
    } else re += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  try {
    return new RegExp(`^${re}$`)
  } catch {
    return null
  }
}

// takes tells whether a list of patterns certainly takes the ref, !
// patterns excluding in order.
function takes(list, ref) {
  const patterns = typeof list === 'string' ? [list] : list
  if (!Array.isArray(patterns) || !patterns.every((p) => typeof p === 'string')) return false
  let taken = false
  for (const p of patterns) {
    const neg = p.startsWith('!')
    const re = glob(neg ? p.slice(1) : p)
    if (!re) return false
    if (re.test(ref)) taken = !neg
  }
  return taken
}

// events reads on: as an object of event to its value, or throws Unsure.
function events(lines) {
  const on = readOn(lines)
  if (on === undefined || on === null) throw new Unsure(0, 'no on:')
  if (typeof on === 'string') return { [on]: null }
  if (Array.isArray(on)) {
    if (!on.every((e) => typeof e === 'string')) throw new Unsure(0, 'on: lists something other than events')
    return Object.fromEntries(on.map((e) => [e, null]))
  }
  if (typeof on !== 'object') throw new Unsure(0, 'on: is not an event, a list or a mapping')
  return on
}

const lineOfOn = (lines) => Math.max(0, lines.findIndex((l) => /^(?:on|'on'|"on")\s*:/.test(l)))

const FILTERS = ['tags', 'tags-ignore', 'branches', 'branches-ignore', 'paths', 'paths-ignore']

// tagPush tells why a workflow can run on a push of a tag, or null when it
// certainly cannot: only a push limited by branches certainly does not.
// Throws Unsure on a push it cannot read.
function tagPush(ev, n) {
  for (const e of ['create', 'workflow_run']) if (Object.hasOwn(ev, e)) return `on: ${e}`
  if (!Object.hasOwn(ev, 'push')) return null
  const push = ev.push ?? {}
  if (typeof push !== 'object' || Array.isArray(push)) throw new Unsure(n, 'push: is not a mapping')
  const odd = Object.keys(push).find((k) => !FILTERS.includes(k))
  if (odd) throw new Unsure(n, `push: has ${odd}`)
  if (Object.hasOwn(push, 'tags') || Object.hasOwn(push, 'tags-ignore')) return 'a push of the tags it names'
  if (Object.hasOwn(push, 'branches') || Object.hasOwn(push, 'branches-ignore')) return null
  return 'a push not limited to branches'
}

// triggers reads the trigger of a workflow: { w, lines, n (the line of on:),
// push (why it can run on a push of a tag, or null), tagged (its tags take
// vX.Y.Z) }, or { w, lines, n, unsure }.
function triggers(w) {
  const lines = split(w.text).lines
  const n = lineOfOn(lines)
  try {
    certain(w)
    const ev = events(lines)
    const tagged = Boolean(ev.push) && !Object.hasOwn(ev.push, 'tags-ignore') && Object.hasOwn(ev.push, 'tags') && takes(ev.push.tags, SAMPLE)
    return { w, lines, n, push: tagPush(ev, n), tagged }
  } catch (err) {
    if (!(err instanceof Unsure)) throw err
    return { w, lines, n: err.line || n, unsure: err.message }
  }
}

// pullTrigger: 'yes' the workflow runs on pull_request, 'no', or 'unsure'.
export function pullTrigger(lines) {
  try {
    return Object.hasOwn(events(lines), 'pull_request') ? 'yes' : 'no'
  } catch (err) {
    if (err instanceof Unsure) return 'unsure'
    throw err
  }
}

// pathFilter names the paths filter of the triggers of a workflow, or ''.
export function pathFilter(lines) {
  let ev
  try {
    ev = events(lines)
  } catch {
    return ''
  }
  const out = []
  for (const [name, v] of Object.entries(ev)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) continue
    for (const k of ['paths', 'paths-ignore']) if (Object.hasOwn(v, k)) out.push(`${name} ${k}: ${[v[k]].flat().join(', ')}`)
  }
  return out.join('; ')
}

// dispatchInputs reads the inputs of workflow_dispatch, ids case aside: tag
// whether there is an input tag, dryRun the name of a boolean input dry-run
// (or dry_run), odd { name, line } of such an input of another type.
export function dispatchInputs(lines) {
  const none = { tag: false, dryRun: null, odd: null }
  let ev
  try {
    ev = events(lines)
  } catch {
    return none
  }
  const inputs = ev.workflow_dispatch?.inputs
  if (!inputs || typeof inputs !== 'object' || Array.isArray(inputs)) return none
  const names = Object.keys(inputs)
  const dry = names.filter((k) => ['dry-run', 'dry_run'].includes(k.toLowerCase()))
  const tag = names.some((k) => k.toLowerCase() === 'tag')
  if (dry.length > 1 || (dry.length && inputs[dry[0]]?.type !== 'boolean')) return { tag, dryRun: null, odd: { name: dry[0], line: where.get(inputs)?.keys.get(dry[0]) ?? lineOfOn(lines) } }
  return { tag, dryRun: dry[0] ?? null, odd: null }
}

// dispatchTag tells whether the workflow takes a tag by hand: an input tag of
// workflow_dispatch. Then the job changelog announces that tag on a dispatch
// from main too.
export const dispatchTag = (lines) => dispatchInputs(lines).tag

// workflows reads the workflows of root: { file, text, raw, crlf, mixed }:
// text has LF line ends; crlf tells a file whose every line ends with CRLF,
// mixed one with both, which the skill does not write.
export function workflows(root) {
  const dir = join(root, '.github/workflows')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .sort()
    .map((f) => {
      const raw = readFileSync(join(dir, f), 'utf8')
      const lf = (raw.match(/\n/g) || []).length
      const cr = (raw.match(/\r\n/g) || []).length
      return { file: `.github/workflows/${f}`, text: raw.replace(/\r\n/g, '\n'), raw, crlf: cr > 0 && cr === lf, mixed: cr > 0 && cr !== lf }
    })
}

// certain reads a whole workflow for certain, the conditions of the file
// first: one kind of line ends, no carriage return without a line feed, no
// control character or byte order mark; then every top-level key
// (readDocument). Returns { lines, on, layout }, or throws Unsure.
const known = new WeakMap()
export function certain(w) {
  if (!known.has(w)) {
    try {
      const at = (i) => w.raw.slice(0, i).split('\n').length - 1
      let m
      if (w.mixed) throw new Unsure(0, 'CRLF and LF line ends mixed')
      if ((m = /\r(?!\n)/.exec(w.raw))) throw new Unsure(at(m.index), 'a carriage return without a line feed')
      if ((m = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u0085\u2028\u2029\uFEFF]/.exec(w.raw))) throw new Unsure(at(m.index), 'a control character, a Unicode line separator or a byte order mark')
      const lines = split(w.text).lines
      known.set(w, { lines, ...readDocument(lines) })
    } catch (err) {
      if (!(err instanceof Unsure)) throw err
      known.set(w, err)
    }
  }
  const r = known.get(w)
  if (r instanceof Error) throw r
  return r
}

// A step that makes the release: GoReleaser or a GitHub release.
const RELEASE_USES = /^(?:goreleaser\/goreleaser-action|softprops\/action-gh-release|ncipollo\/release-action|actions\/create-release)@/
const RELEASE_RUN = /\bgh\s+release\s+create\b/
// executable is the text of a run: continued lines joined, comment lines
// of the shell dropped.
const executable = (run) => run.replace(/\\\n/g, ' ').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n')

// releases tells how a job, read whole, makes the release: 'steps' by a step
// of its own, 'call' maybe in a workflow it calls (a local one is read,
// another or one that cannot be read may), or null.
function releases(job, byFile, seen = new Set()) {
  if (typeof job.uses === 'string') {
    const local = /^\.\/(\.github\/workflows\/[^@\s]+\.ya?ml)$/.exec(job.uses.trim())
    const w = local && byFile.get(local[1])
    if (!w) return 'call'
    if (seen.has(w.file)) return null
    seen.add(w.file)
    try {
      return certain(w).layout.jobs.some((j) => releases(j.value, byFile, seen)) ? 'call' : null
    } catch (err) {
      if (err instanceof Unsure) return 'call'
      throw err
    }
  }
  const steps = Array.isArray(job.steps) ? job.steps : []
  const makes = (s) => s && typeof s === 'object' && ((typeof s.uses === 'string' && RELEASE_USES.test(s.uses.trim())) || (typeof s.run === 'string' && RELEASE_RUN.test(executable(s.run))))
  return steps.some(makes) ? 'steps' : null
}

// releaseJob finds the one job of a workflow that makes the release by a
// step of its own: { job, jobs }, or { why, jobs } when there is none, more
// than one job may, or the release is in a workflow it calls.
function releaseJob(lines, file, byFile) {
  const jobs = jobsOf(lines)
  const found = jobs.map((j) => ({ j, how: releases(j.value, byFile) })).filter((x) => x.how)
  const top = readDocument(lines).value
  if (found.length === 1 && found[0].how === 'steps') {
    const other = jobs.find((j) => j !== found[0].j && mayPublish(j.value, top.permissions))
    if (!other) return { job: found[0].j, jobs }
    return { why: `${file}:${other.start + 1}: the job ${other.name} may write the release instead of ${found[0].j.name}: it can write contents and runs a script or an action the skill does not know`, jobs }
  }
  const first = found[0]?.j ?? jobs[0]
  const why = !found.length
    ? 'no job makes the release (GoReleaser or a GitHub release)'
    : found.length > 1
      ? `the jobs ${found.map((x) => `${x.j.name} (line ${x.j.start + 1})`).join(', ')} may make the release`
      : `the job ${first.name} makes the release in a workflow it calls`
  return { why: `${file}:${(first?.start ?? 0) + 1}: ${why}`, jobs }
}

// Actions that write no release, and the shell texts that run a script,
// a program of the project, or the API.
const QUIET_USES = /^(?:actions\/(?:checkout|setup-[a-z]+|cache|upload-artifact|download-artifact|create-github-app-token)|octomation\/changelog-action)@/i
const SCRIPT = /(?:^|[\s;&|(])(?:\.{0,2}\/\S|\S+\.(?:sh|bash|mjs|cjs|js|ts|py|rb|pl)\b)|\b(?:make|npm|npx|yarn|pnpm|node|python3?|bash|sh|go|gh|curl|git)\b/

// mayPublish tells a job that could make the release by means the skill
// cannot see: it can write contents (its permissions, else those of the
// workflow) and runs a script or an action it does not know.
function mayPublish(job, permissions) {
  const p = job.permissions ?? permissions
  if (!(p === 'write-all' || (p && typeof p === 'object' && p.contents === 'write'))) return false
  return (Array.isArray(job.steps) ? job.steps : []).some((s) => s && typeof s === 'object' && ((typeof s.uses === 'string' && !QUIET_USES.test(s.uses.trim())) || (typeof s.run === 'string' && SCRIPT.test(executable(s.run)))))
}

// The lines that name the action: its name, or in its own repository a
// uses: of ./.
// In its own repository the name stands in many texts, so there it counts
// as a uses: of either form.
const SELF_USE = /(?:^|[\s:{,'"-])\.\/(?=['"]?\s*(?:$|[,}#]))|\buses\s*:\s*['"]?octomation\/changelog-action@/i
const naming = (line, self) => (self ? SELF_USE.test(line) : line.toLowerCase().includes('changelog-action'))

// MATRIX is the changelog of a step read from the row of its job's matrix,
// as the job changelog of this skill writes it.
export const MATRIX = '${{ matrix.owner }}/${{ matrix.repo }}'
const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/
// a plain scalar YAML may read as no string: a number, a boolean or null
const TYPED = /^(?:[-+]?(?:[0-9][0-9_]*(?:\.[0-9_]*)?|\.[0-9_]+)(?:[eE][-+]?[0-9]+)?|0x[0-9a-f_]+|0o[0-7_]+|0b[01_]+|[-+]?\.(?:inf|nan)|y|n|yes|no|true|false|on|off|null)$/i
// MATRIX_MAX is the most jobs a matrix makes, GitHub's limit
export const MATRIX_MAX = 256

// matrixRows reads the changelogs of a job from its matrix: { catalogs },
// one per row of a literal strategy.matrix.include, in order, each row a
// mapping of exactly owner and repo, with no other key of the matrix; or
// { why }, what it cannot read. A value YAML may read as no string counts
// only when quoted.
export function matrixRows(job, lines) {
  const why = (w) => ({ why: w })
  const strategy = job.strategy
  if (!strategy || typeof strategy !== 'object' || Array.isArray(strategy)) return why('the job has no strategy: mapping')
  const matrix = strategy.matrix
  if (!matrix || typeof matrix !== 'object' || Array.isArray(matrix)) return why('strategy.matrix is not a mapping')
  const keys = Object.keys(matrix)
  if (keys.length !== 1 || keys[0] !== 'include') return why(`the matrix has ${keys.filter((k) => k !== 'include').join(', ') || 'no include'}, and only include is read`)
  const rows = matrix.include
  // include: with nothing under it, or [ ]
  if (rows === null || (Array.isArray(rows) && !rows.length)) return why('include has no rows, and a matrix needs one: put back the row of the changelog the other hubs link to')
  const list = Array.isArray(rows) ? where.get(rows) : null
  if (!list) return why('include is not a block list of rows')
  const catalogs = []
  for (const [i, row] of rows.entries()) {
    const n = list.items[i]
    const text = lines.slice(n, (list.items[i + 1] ?? list.end + 1)).map(content).join('\n')
    const at = `the row of line ${n + 1}`
    if (!row || typeof row !== 'object' || Array.isArray(row)) return why(`${at} is not a mapping`)
    if (Object.keys(row).sort().join(',') !== 'owner,repo') return why(`${at} is not { owner, repo }`)
    for (const k of ['owner', 'repo']) {
      const v = row[k]
      if (typeof v !== 'string') return why(`${at}: ${k} is not a string`)
      if (TYPED.test(v) && !new RegExp(`(?:^|[\\s{,-])(?:${k}|'${k}'|"${k}")\\s*:\\s*(?:'${esc(v)}'|"${esc(v)}")`, 'm').test(text)) return why(`${at}: ${k} ${v} is no string unless quoted`)
    }
    const catalog = `${row.owner}/${row.repo}`
    if (!REPO.test(catalog)) return why(`${at}: ${catalog} is not owner/name`)
    catalogs.push(catalog)
  }
  // span: the lines of the rows, the first to the last
  return { catalogs, span: [list.items[0], list.end] }
}

// stepOf reads a step that names the action as the action does: { command,
// catalogs }, the command trimmed, empty or none being publish; or { why }.
// catalogs: the changelog of catalog-repository, none when it is missing or
// not owner/name, or every row of the job's matrix for MATRIX.
function stepOf(s, self, job, lines) {
  if (typeof s.uses !== 'string') return { why: 'a step that names the action and uses none' }
  const uses = s.uses.trim()
  if (!uses.toLowerCase().startsWith(`${ACTION}@`) && !(self && uses === './')) return { why: `a step of ${uses} that names the action` }
  const w = s.with ?? {}
  if (typeof w !== 'object' || Array.isArray(w)) return { why: 'a step of the action whose with: is not a mapping' }
  for (const name of ['command', 'catalog-repository']) {
    if (Object.keys(w).some((k) => k.toLowerCase() === name && k !== name)) return { why: `a step of the action that spells ${name} otherwise` }
  }
  const command = typeof w.command === 'string' ? w.command.trim() || 'publish' : (w.command ?? 'publish')
  if (!['publish', 'check', 'link'].includes(command)) return { why: 'a step of the action whose command is not publish, check or link' }
  if (command !== 'publish') return { command }
  const c = typeof w['catalog-repository'] === 'string' ? w['catalog-repository'].trim() : w['catalog-repository']
  if (c === MATRIX) {
    const m = matrixRows(job, lines)
    return m.why ? { why: `a step of the action whose catalog-repository is the row of a matrix the skill cannot read: ${m.why}` } : { command, catalogs: m.catalogs, matrix: true }
  }
  if (c != null && (typeof c !== 'string' || c.includes('${{'))) return { why: 'a step of the action whose catalog-repository is not a plain value' }
  return { command, catalogs: REPO.test(c ?? '') ? [c] : [] }
}

// actionSteps reads every line of a workflow that names the action: the
// steps read for certain, { line, start, end, job, command, catalogs,
// matrix (catalogs are the rows of its job's matrix) }, and
// the rest, { line, why }: a line outside a step, a step it cannot read, a
// workflow it cannot read.
export function actionSteps(lines, { self = false } = {}) {
  const marks = lines.flatMap((l, i) => (naming(l, self) ? [i] : []))
  if (!marks.length) return { steps: [], other: [] }
  let jobs
  try {
    jobs = jobsOf(lines)
  } catch (err) {
    if (!(err instanceof Unsure)) throw err
    return { steps: [], other: [{ line: marks[0], why: `it names the action and cannot be read for certain (${err.message})` }] }
  }
  const all = jobs.flatMap((j) =>
    (Array.isArray(j.value.steps) ? j.value.steps : []).flatMap((s) => {
      const p = s && typeof s === 'object' && !Array.isArray(s) ? where.get(s) : null
      return p ? [{ s, job: j.name, value: j.value, start: p.n, end: p.end }] : []
    }),
  )
  // the rows of a matrix read for certain hold owner/name values only, which
  // may spell the action's name as data; a comment there still counts
  const data = new Set(jobs.flatMap((j) => {
    const list = matrixRows(j.value, lines).why ? null : where.get(j.value.strategy.matrix.include)
    return list ? Array.from({ length: list.end - list.n + 1 }, (_, k) => list.n + k).filter((n) => !naming(lines[n].slice(content(lines[n]).length), self)) : []
  }))
  const steps = []
  const other = []
  const seen = new Set()
  for (const i of marks) {
    if (data.has(i)) continue
    const f = all.find((x) => x.start <= i && i <= x.end)
    if (!f) {
      other.push({ line: i, why: 'it names the action outside a step read for certain' })
      continue
    }
    if (seen.has(f)) continue
    seen.add(f)
    const r = stepOf(f.s, self, f.value, lines)
    if (r.why) other.push({ line: i, why: r.why })
    else steps.push({ line: i, start: f.start, end: f.end, job: f.job, command: r.command, catalogs: r.catalogs ?? [], matrix: Boolean(r.matrix) })
  }
  return { steps, other }
}

// uniqueRepositories keeps the first spelling of each repository, case
// aside, as GitHub reads owner/name.
export const uniqueRepositories = (list) => list.filter((c, i) => list.findIndex((d) => d.toLowerCase() === c.toLowerCase()) === i)

const OPEN_JOB = new RegExp(`^( *)# hub:announce:${CHANNEL} v([0-9]+)$`)
const CLOSE_JOB = new RegExp(`^( *)# /hub:announce:${CHANNEL}$`)
const OPEN_PUBLISH = new RegExp(`^( *)# hub:publish:${CHANNEL} v([0-9]+)$`)
const CLOSE_PUBLISH = new RegExp(`^( *)# /hub:publish:${CHANNEL}$`)

function jobRegion(lines, file, kind, openRe, closeRe) {
  const text = scalarLines(lines)
  const opens = lines.flatMap((l, i) => (!text.has(i) && openRe.test(l) ? [i] : []))
  const closes = lines.flatMap((l, i) => (!text.has(i) && closeRe.test(l) ? [i] : []))
  if (!opens.length && !closes.length) return null
  if (opens.length !== 1 || closes.length !== 1 || closes[0] < opens[0]) return new Error(`${file}:${[...opens, ...closes].sort((a, b) => a - b)[0] + 1}: the markers # hub:${kind}:${CHANNEL} vN and # /hub:${kind}:${CHANNEL} are not one pair`)
  return { kind, start: opens[0], end: closes[0], version: Number(openRe.exec(lines[opens[0]])[2]) }
}

// announceRegion finds the region of the job changelog in a release workflow:
// { kind, start, end, version } (line indexes, end inclusive), null, or an
// Error. A marker in the body of a block scalar, a run script, is text of the
// script.
export const announceRegion = (lines, file) => jobRegion(lines, file, 'announce', OPEN_JOB, CLOSE_JOB)

// publishRegion finds the region of the job changelog in cd.hub.yml:
// { kind, start, end, version } (line indexes, end inclusive), null, or an
// Error.
export const publishRegion = (lines, file) => jobRegion(lines, file, 'publish', OPEN_PUBLISH, CLOSE_PUBLISH)

// announceState tells, by the second rule, how the release of file is
// announced: { kind: 'region' | 'own' | null, location: 'hub' | 'release' |
// null, file, job, catalogs, line } when it is certain (null: nothing
// announces, the job may be added), or { manual }. Recognizes one managed v1
// publisher in either cd.hub.yml (# hub:publish:changelog v1) or the release
// workflow (# hub:announce:changelog v1), and rejects duplicates or unmanaged
// foreign publishers. It throws the Error of a region whose markers are not
// one pair.
function announceState(all, file, self) {
  const manual = []
  const publish = []
  const rows = []
  let hubHeld = null
  let cdHeld = null
  for (const w of all) {
    try {
      certain(w)
    } catch (err) {
      if (!(err instanceof Unsure)) throw err
      manual.push(`${w.file}:${err.line + 1}: the workflow cannot be read for certain (${err.message}), so it may announce`)
      continue
    }
    const lines = split(w.text).lines
    const ann = announceRegion(lines, w.file)
    if (ann instanceof Error) throw ann
    const pub = publishRegion(lines, w.file)
    if (pub instanceof Error) throw pub
    if (w.file === HUB && ann) manual.push(`${HUB}:${ann.start + 1}: # hub:announce:${CHANNEL} belongs in the release workflow, not ${HUB}; use # hub:publish:${CHANNEL} v1 in ${HUB}`)
    if (w.file !== HUB && pub) manual.push(`${w.file}:${pub.start + 1}: # hub:publish:${CHANNEL} belongs in ${HUB}, not ${w.file}; use # hub:announce:${CHANNEL} v1 in the release workflow`)
    if (w.file !== HUB && w.file !== file && ann) manual.push(`${w.file}:${ann.start + 1}: # hub:announce:${CHANNEL} is in a workflow other than ${file ?? 'the release workflow'}`)
    let r = null
    if (w.file === HUB && pub) {
      hubHeld = { ...pub, file: HUB }
      r = hubHeld
    } else if (w.file === file && ann) {
      cdHeld = { ...ann, file }
      r = cdHeld
    }
    if (r) {
      // a job of the region with a matrix holds its changelogs in the rows,
      // whatever its steps say: read for certain, or left to a person
      const j = certain(w).layout.jobs.find((j) => r.start < j.start && j.start < r.end && j.name.toLowerCase() === CHANNEL)
      r.job = j ?? null
      r.matrix = Boolean(j && Object.hasOwn(j.value, 'strategy'))
      if (r.kind === 'publish' && !j) {
        manual.push(`${w.file}:${r.start + 1}: the region hub:publish:${CHANNEL} has no job ${CHANNEL}`)
      } else if (r.kind === 'publish' && !r.matrix) {
        manual.push(`${w.file}:${j.start + 1}: the job ${j.name} of the region hub:publish:${CHANNEL} has no matrix`)
      } else if (r.matrix) {
        const m = matrixRows(j.value, lines)
        if (m.why) manual.push(`${w.file}:${j.start + 1}: the job ${j.name} of the region hub:${r.kind}:${CHANNEL} has a matrix the skill cannot read: ${m.why}`)
        else {
          r.rows = m.catalogs
          rows.push(...m.catalogs)
        }
      }
    }
    const { steps, other } = actionSteps(lines, { self })
    for (const o of other) {
      if (r && r.start <= o.line && o.line <= r.end && content(lines[o.line]).trim() === '') continue
      manual.push(`${w.file}:${o.line + 1}: ${o.why}`)
    }
    for (const s of steps) {
      if (s.command === 'check' || (s.command === 'link' && w.file === HUB)) continue
      if (s.command === 'link') manual.push(`${w.file}:${s.line + 1}: a step of the action links outside ${HUB}`)
      else {
        const mine = Boolean(r) && r.start <= s.start && s.end <= r.end
        // the rows of a job with a matrix are its changelogs: a step there
        // that names another is not guessed at
        if (mine && s.job.toLowerCase() !== CHANNEL) manual.push(`${w.file}:${s.line + 1}: the job ${s.job} of the region hub:${r.kind}:${CHANNEL} announces with the action, and only the job ${CHANNEL} does there`)
        else if (mine && r.matrix && !s.matrix) manual.push(`${w.file}:${s.line + 1}: a step of the region hub:${r.kind}:${CHANNEL} v${r.version} announces in ${s.catalogs.join(', ') || 'a changelog it does not name'} instead of the row of its matrix`)
        publish.push({ ...s, file: w.file, mine })
      }
    }
  }
  if (hubHeld && cdHeld) {
    manual.push(`${HUB}:${hubHeld.start + 1}: both ${HUB} (hub:publish:${CHANNEL}) and ${file} (hub:announce:${CHANNEL}) hold a ${CHANNEL} publisher; keep one`)
  }
  const held = hubHeld && !cdHeld ? hubHeld : cdHeld && !hubHeld ? cdHeld : null
  const regionSteps = publish.filter((s) => s.mine)
  if (hubHeld && !cdHeld) {
    if (regionSteps.length === 0 && !manual.length) manual.push(`${HUB}:${hubHeld.start + 1}: the region hub:publish:${CHANNEL} has no publish step of ${ACTION}`)
    else if (regionSteps.length > 1) manual.push(`${HUB}:${regionSteps[1].line + 1}: the region hub:publish:${CHANNEL} has ${regionSteps.length} publish steps of ${ACTION}; keep one`)
  }
  const own = publish.filter((s) => !s.mine)
  const foreignHub = own.find((s) => s.file === HUB)
  if (foreignHub) manual.push(`${HUB}:${foreignHub.line + 1}: a step of the action publishes in ${HUB} outside # hub:publish:${CHANNEL} v1`)
  const away = own.find((s) => s.file !== file && s.file !== HUB)
  if (away) manual.push(`${away.file}:${away.line + 1}: a step of the action publishes in a workflow other than ${file ?? HUB}`)
  const inRelease = own.filter((s) => s.file === file)
  if (inRelease.length && (hubHeld || cdHeld)) {
    const whereHeld = hubHeld ? `${HUB} (hub:publish:${CHANNEL})` : 'the region'
    manual.push(`${file}:${inRelease[0].line + 1}: the job ${inRelease[0].job} announces with the action, and so does the job ${CHANNEL} of ${whereHeld}`)
  }
  const ownJobs = [...new Set(inRelease.map((s) => s.job.toLowerCase()))]
  if (!hubHeld && !cdHeld && ownJobs.length > 1) {
    const second = inRelease.find((s) => s.job.toLowerCase() === ownJobs[1])
    manual.push(`${file}:${second.line + 1}: multiple jobs (${ownJobs.join(', ')}) announce with the action; keep one`)
  }
  if (manual.length) return { manual }
  if (own.length) {
    const job = own[0].job
    return { kind: 'own', location: 'release', file, job, line: own[0].line, catalogs: uniqueRepositories(own.filter((s) => s.job === job).flatMap((s) => s.catalogs)) }
  }
  const location = hubHeld ? 'hub' : cdHeld ? 'release' : null
  return { kind: held ? 'region' : null, location, file: held?.file ?? file, version: held?.version, job: CHANNEL, catalogs: uniqueRepositories([...rows, ...publish.flatMap((s) => s.catalogs)]), steps: publish.length, bound: publish.every((s) => s.matrix && s.job.toLowerCase() === CHANNEL), pairs: Boolean(cdHeld) && !cdHeld.matrix, rows }
}

const formatScalar = (v) =>
  v.includes('/') && /^[A-Za-z0-9._/][A-Za-z0-9._/{}:?=&%+,;~@!$()*#-]*$/.test(v) && !/: |:$| #/.test(v) ? v : `'${v.replaceAll("'", "''")}'`

// SHA_PIN matches any immutable 40-char commit SHA reference of the action,
// bare or with any trailing comment (e.g. `# vX.Y.Z` or `# pinned`).
const SHA_PIN = /^octomation\/changelog-action@[0-9a-f]{40}(?:\s+#.*)?$/i

// publishJob preserves user/repo configuration inside a recognized
// `# hub:publish:changelog v1` region of cd.hub.yml (needs, if, tag/source-tag,
// links, local ./ self-use, custom inputs such as kind/thumb/dry-run, step ids,
// comments, and existing matrix rows), updating only what needs syncing: the
// pinned action ref (never downgrading a 40-char SHA to an offline tag mark),
// explicitly changed shared inputs (project, notes-url, note), and any missing
// destination row in strategy.matrix.include.
export function publishJob(lines, { file, catalogs, uses, inputValues = {}, self }, report) {
  const layout = jobsLayout(lines)
  const held = publishRegion(lines, file)
  if (held instanceof Error) throw held
  if (!held) return lines
  if (indentOf(lines[held.start]) !== layout.indent) throw new Unsure(held.start, `${file}:${held.start + 1}: # hub:publish:${CHANNEL} is not at the indentation of the jobs`)
  if (held.version > 1) {
    report.push(`${file}: hub:publish:${CHANNEL} v${held.version} is newer than this skill's v1: left as it is`)
    return lines
  }
  const beforeSlice = lines.slice(held.start, held.end + 1)
  const next = [...lines]

  // 1. Update action uses: pin when appropriate (preserve ./ self-use and never
  // downgrade an existing 40-char SHA pin to an offline placeholder).
  if (uses) {
    const rNow = publishRegion(next, file)
    const { steps } = actionSteps(next, { self })
    const pubStep = steps.find((s) => s.command === 'publish' && rNow.start <= s.start && s.end <= rNow.end)
    if (pubStep) {
      const uIdx = next.findIndex((l, i) => i >= pubStep.start && i <= pubStep.end && /^\s*(?:-\s+)?uses:\s*/.test(l))
      if (uIdx >= 0) {
        const rawUses = /^\s*(?:-\s+)?uses:\s*(.+?)\s*$/.exec(next[uIdx])[1]
        const curUses = rawUses.replace(/^(['"])([^'"]+)\1(\s+#.*)?$/, '$2$3')
        if (!self && curUses !== uses && (SHA_PIN.test(uses) || !SHA_PIN.test(curUses))) {
          next[uIdx] = next[uIdx].replace(/^(\s*(?:-\s+)?uses:\s*).+$/, `$1${uses}`)
        }
      }
    }
  }

  // 2. Update shared inputs (project, notes-url, note) when explicitly set or
  // changed; when --note is explicitly reset to DEFAULT_NOTE, remove any stale
  // `note:` override so link, check, and publish all agree on the default.
  const resetNote = Boolean(inputValues.resetNote || inputValues.note === DEFAULT_NOTE)
  const syncInputs = [
    ['project', inputValues.project || '', false],
    ['notes-url', inputValues.notesUrl || '', false],
    ['note', inputValues.note && inputValues.note !== DEFAULT_NOTE ? inputValues.note : '', resetNote],
  ].filter(([, v, remove]) => Boolean(v) || remove)
  if (syncInputs.length) {
    for (const [key, wantVal, remove] of syncInputs) {
      const rNow = publishRegion(next, file)
      const j = jobsLayout(next).jobs.find((x) => rNow.start < x.start && x.start < rNow.end && x.name.toLowerCase() === CHANNEL)
      const { steps } = actionSteps(next, { self })
      const pubStep = steps.find((s) => s.command === 'publish' && rNow.start <= s.start && s.end <= rNow.end)
      if (!j || !pubStep) break
      const stepObj = (Array.isArray(j.value.steps) ? j.value.steps : []).find((s) => s && typeof s === 'object' && where.get(s)?.n === pubStep.start)
      const w = stepObj?.with
      if (!w || typeof w !== 'object' || Array.isArray(w)) continue
      const curVal = typeof w[key] === 'string' ? w[key] : ''
      if (remove) {
        if (!Object.hasOwn(w, key)) continue
        const wPos = where.get(w)
        if (!wPos) throw new Unsure(pubStep.start, `${file}:${pubStep.start + 1}: with: of the publish step is not a block mapping`)
        const kLine = wPos.keys.get(key)
        const afterKeys = [...wPos.keys.values()].filter((ln) => ln > kLine)
        let kEnd = afterKeys.length ? Math.min(...afterKeys) - 1 : wPos.end
        while (kEnd > kLine && content(next[kEnd]).trim() === '') kEnd--
        next.splice(kLine, kEnd - kLine + 1)
        continue
      }
      if (curVal === wantVal) continue
      const wPos = where.get(w)
      if (!wPos) throw new Unsure(pubStep.start, `${file}:${pubStep.start + 1}: with: of the publish step is not a block mapping`)
      if (wPos.keys.has(key)) {
        const kLine = wPos.keys.get(key)
        next[kLine] = `${' '.repeat(indentOf(next[kLine]))}${key}: ${formatScalar(wantVal)}`
      } else {
        const keyIndent = ' '.repeat(indentOf(next[wPos.n]))
        next.splice(wPos.end + 1, 0, `${keyIndent}${key}: ${formatScalar(wantVal)}`)
      }
    }
  }

  // 3. Append any missing destination rows to strategy.matrix.include at the
  // existing row indentation, preserving all existing rows and their order.
  {
    const rNow = publishRegion(next, file)
    const j = jobsLayout(next).jobs.find((x) => rNow.start < x.start && x.start < rNow.end && x.name.toLowerCase() === CHANNEL)
    const m = j ? matrixRows(j.value, next) : { why: 'no job' }
    if (!m.why) {
      const missing = catalogs.filter((c) => !m.catalogs.some((e) => e.toLowerCase() === c.toLowerCase()))
      if (missing.length) {
        const rowIndent = ' '.repeat(indentOf(next[m.span[0]]))
        const toAdd = missing.map((c) => `${rowIndent}${row(c).trimStart()}`)
        next.splice(m.span[1] + 1, 0, ...toAdd)
      }
    }
  }

  const rAfter = publishRegion(next, file)
  const afterSlice = next.slice(rAfter.start, rAfter.end + 1)
  if (beforeSlice.join('\n') === afterSlice.join('\n')) return lines
  report.push(`${file}: hub:publish:${CHANNEL} v${held.version} updated:\n${diff(beforeSlice, afterSlice)}`)
  return next
}

// announceJob puts the region of the job changelog into the release
// workflow, or brings the region there to the text; returns the new lines.
// text: the region, its markers included, with jobs at two spaces; it goes
// in at the indentation of the file's jobs.
export function announceJob(lines, { file, text }, report) {
  const layout = jobsLayout(lines)
  const ours = shift(text.replace(/\n$/, ''), layout.indent - 2).split('\n')
  const version = Number(OPEN_JOB.exec(ours[0])[2])
  const held = announceRegion(lines, file)
  if (held instanceof Error) throw held
  if (!held) {
    report.push(`${file}: job ${CHANNEL} added (hub:announce:${CHANNEL} v${version})`)
    return addJob(lines, text)
  }
  if (indentOf(lines[held.start]) !== layout.indent) throw new Unsure(held.start, `${file}:${held.start + 1}: # hub:announce:${CHANNEL} is not at the indentation of the jobs`)
  const now = lines.slice(held.start, held.end + 1)
  if (held.version > version) {
    report.push(`${file}: hub:announce:${CHANNEL} v${held.version} is newer than this skill's v${version}: left as it is`)
    return lines
  }
  if (held.version === version && now.join('\n') === ours.join('\n')) return lines
  report.push(`${file}: hub:announce:${CHANNEL} v${held.version} ${held.version === version ? "differs from this skill's text (edited by hand, another pin of the action or other inputs)" : `is older than v${version}`}; it is replaced:\n${diff(now, ours)}`)
  return [...lines.slice(0, held.start), ...ours, ...lines.slice(held.end + 1)]
}

// announceText makes the region of the job changelog from the templates:
// one row of the matrix per changelog repository, and one token and one
// announcement that read the row; job is the job that releases. dispatch:
// the workflow takes a tag by hand; dryRun: the name of its boolean input
// of a dry run, passed on to the announcement.
export function announceText(templates, { job, catalogs, inputs, dispatch, dryRun = null, self }) {
  const ifs = dispatch
    ? `\${{ !cancelled() && needs.${job}.result == 'success' && (startsWith(github.ref, 'refs/tags/v') || (github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main')) }}`
    : `\${{ !cancelled() && needs.${job}.result == 'success' && startsWith(github.ref, 'refs/tags/v') }}`
  const tag = dispatch ? '${{ inputs.tag || github.ref_name }}' : '${{ github.ref_name }}'
  const checkout = self
    ? ['      # the code that runs: the tag on a tag push, main on a dispatch', '      - name: Checkout the action', "        if: steps.secrets.outputs.ready == 'true'", '        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1', "        with: { ref: '${{ github.sha }}', persist-credentials: false }"]
    : []
  const extra = dryRun ? [...inputs, `          dry-run: \${{ inputs.${dryRun} || false }}`] : inputs
  // the inputs go in last, so that no placeholder is read in their text
  const text = templates['announce.changelog.yml']
    .replaceAll('<job>', () => job)
    .replace('<if>', () => ifs)
    .replace('<rows>\n', () => catalogs.map((c) => `${row(c)}\n`).join(''))
    .replace('<checkout>\n', () => checkout.map((l) => `${l}\n`).join(''))
    .replace('<source-tag>', () => tag)
  return withInputs(text, extra)
}

// row is the line of a changelog in the matrix of the job changelog; a value
// YAML would read as no string, or one that starts with a dash, is quoted.
const row = (catalog) => {
  const [owner, repo] = catalog.split('/').map((v) => (TYPED.test(v) || v.startsWith('-') ? `'${v}'` : v))
  return `          - { owner: ${owner}, repo: ${repo} }`
}

// fill puts a changelog repository into a text: <catalog-repository>,
// <catalog-owner> and <catalog-name>.
export function fill(text, catalog) {
  const [owner, name] = catalog.split('/')
  return text.replaceAll('<catalog-repository>', () => catalog).replaceAll('<catalog-owner>', () => owner).replaceAll('<catalog-name>', () => name)
}

// withInputs puts the lines of the inputs (project, notes-url, note) in
// place of the line <inputs>, or drops it when there are none.
// Input text goes in by a callback, so that $& or $1 in it stays as it is.
export const withInputs = (text, inputs) => text.replace('<inputs>\n', () => inputs.map((l) => `${l}\n`).join(''))

// findRelease reads the triggers of every workflow but cd.hub.yml: tagged,
// those whose tags take vX.Y.Z (of several, the ones with a job that makes
// the release, when that leaves one), and blockers, those that can run on a
// push of a tag or cannot be read.
function findRelease(all) {
  const byFile = new Map(all.map((w) => [w.file, w]))
  // cd.hub.yml takes part in the proof, never in the choice
  const read = all.map(triggers)
  let tagged = read.filter((r) => r.tagged && r.w.file !== HUB)
  if (tagged.length > 1) {
    const making = tagged.filter((r) => {
      try {
        return certain(r.w).layout.jobs.some((j) => releases(j.value, byFile) === 'steps')
      } catch (err) {
        if (err instanceof Unsure) return false
        throw err
      }
    })
    if (making.length === 1) tagged = making
  }
  return { tagged, blockers: read.filter((r) => r.unsure || r.push), byFile }
}

// announcement is how the release is announced now: { kind, file, job,
// catalogs }, kind region (the job of this skill, its catalogs in order) or
// own (a job of the project that announces with the action outside the
// region); { manual } when a workflow cannot be read for certain, or how
// the release workflow, else the one workflow that holds the region,
// announces cannot be told; null when nothing announces or no workflow
// releases nor holds the region (plan names it).
export function announcement(root, { self = own(root) } = {}) {
  const all = workflows(root)
  const { tagged, blockers } = findRelease(all)
  const unsure = blockers.filter((b) => b.unsure)
  if (unsure.length) return { manual: unsure.map((b) => `${b.w.file}:${b.n + 1}: it cannot be read for certain (${b.unsure}), so how the release is announced cannot be told`) }
  const hubW = all.find((w) => w.file === HUB)
  const hubPub = hubW ? publishRegion(split(hubW.text).lines, HUB) : null
  // with no one release workflow, the workflow that holds the region, when
  // one does
  const holders = all.filter((w) => announceRegion(split(w.text).lines, w.file) !== null)
  const file = tagged.length === 1 ? tagged[0].w.file : tagged.length === 0 && holders.length === 1 ? holders[0].file : null
  if (!file && holders.length) return { manual: [`${holders.map((w) => w.file).join(', ')}: the region hub:announce:${CHANNEL} is held, and the workflow that releases cannot be told (${tagged.length} push tags), so how the release is announced cannot be told`] }
  if (!file && !hubPub) return null
  try {
    const s = announceState(all, file, self)
    if (s.manual) return { manual: s.manual, file: s.file ?? file ?? HUB }
    return s.kind ? { ...s, file: s.file ?? file } : null
  } catch {
    return null
  }
}

const CI_HUB = '.github/workflows/ci.hub.yml'

const RELEASE_OPEN = new RegExp(`^( *)# hub:release:${CHANNEL} v([0-9]+)$`)
const RELEASE_CLOSE = new RegExp(`^( *)# /hub:release:${CHANNEL}$`)

// releaseCheck brings the region hub:release:changelog of a release
// workflow, the check of the note written with the minimal cd.yml, to the
// text of the template: the pin and the inputs of this connection, at the
// indentation of its markers. A workflow without the region is left as it
// is.
export function releaseCheck(lines, { file, cd }, report) {
  const opens = lines.flatMap((l, i) => (RELEASE_OPEN.test(l) ? [i] : []))
  const closes = lines.flatMap((l, i) => (RELEASE_CLOSE.test(l) ? [i] : []))
  if (!opens.length && !closes.length) return lines
  if (opens.length !== 1 || closes.length !== 1 || closes[0] < opens[0]) throw new Error(`${file}:${[...opens, ...closes].sort((a, b) => a - b)[0] + 1}: the markers # hub:release:${CHANNEL} v1 and # /hub:release:${CHANNEL} are not one pair`)
  const [start, end] = [opens[0], closes[0]]
  inSteps(lines, start, end, file)
  const m = indentOf(lines[start])
  const c = split(cd).lines
  const raw = c.slice(c.findIndex((l) => RELEASE_OPEN.test(l)), c.findIndex((l) => RELEASE_CLOSE.test(l)) + 1)
  const ours = shiftAt(raw.join('\n'), m - indentOf(raw[0]), start, file).split('\n')
  const version = Number(RELEASE_OPEN.exec(ours[0])[2])
  const held = Number(RELEASE_OPEN.exec(lines[start])[2])
  const now = lines.slice(start, end + 1)
  if (held > version) {
    report.push(`${file}: hub:release:${CHANNEL} v${held} is newer than this skill's v${version}: left as it is`)
    return lines
  }
  if (held === version && now.join('\n') === ours.join('\n')) return lines
  report.push(`${file}: hub:release:${CHANNEL} v${held} ${held === version ? "differs from this skill's text (edited by hand, another pin of the action or other inputs)" : `is older than v${version}`}; it is replaced:\n${diff(now, ours)}`)
  return [...lines.slice(0, start), ...ours, ...lines.slice(end + 1)]
}

const BY_HAND = 'see templates/hub.job.yml and templates/announce.changelog.yml'
const CD = '.github/workflows/cd.yml'

// plan computes the changes of the release workflow and CI at root:
// { writes: Map(path → text), report, refusals, manual, announce }.
// templates: the texts of templates/, the pin and the inputs applied;
// catalogs: the changelog repositories the job announces in. It fails
// closed by the two rules above: what it cannot settle for certain it
// leaves as it is and names in manual, each with its file and line. Parts
// that do not depend on it are still planned: the job hub after a release
// job found for certain, the check of CI. hub: the text of cd.hub.yml the
// action's connect gives, written with the rest. Every file to write passes
// the post-condition (wellFormed, then the two rules again on what would be
// there), or is left as it is and named. announce is { kind (own or
// region), job, catalogs } of the job that announces after the plan, or
// null when that is left to a person. catalog: the changelog the other hubs link to, which the check of
// CI names, the first of catalogs unless given.
export function plan(root, { templates, catalogs, catalog = catalogs[0], inputs, inputValues = {}, uses = null, hub = null, self = own(root), lint = null, seam = {} }) {
  const writes = new Map()
  const report = []
  const refusals = []
  const manual = []
  let announce = null
  let mineFile = null
  const all = workflows(root)
  const byFile = new Map(all.map((w) => [w.file, w]))
  const unsure = (file, err) => manual.push(`${err.message.startsWith(file) ? '' : `${file}:${(err.line ?? 0) + 1}: `}${err.message}: not read for certain, so not changed; wire it by hand`)
  const write = (file, text) => {
    const w = byFile.get(file)
    if (w?.mixed) {
      manual.push(`${file}:1: CRLF and LF line ends mixed: not written; make them one kind and run the skill again`)
      return
    }
    const out = w?.crlf ? text.replace(/\n/g, '\r\n') : text
    if (out !== w?.raw) writes.set(file, out)
  }
  const planned = (file) => {
    const out = writes.get(file)
    return out === undefined ? byFile.get(file)?.text : out.replace(/\r\n/g, '\n')
  }
  const at = (r) => `${r.w.file}:${r.n + 1}`
  if (hub !== null && hub !== byFile.get(HUB)?.raw) writes.set(HUB, hub)

  // Check malformed hub:publish:changelog / hub:announce:changelog marker pairs
  // and cross-file duplicate managed regions upfront so broken or duplicate
  // regions always refuse regardless of triggers and write nothing.
  const hubTextNow = planned(HUB)
  const hubPub = hubTextNow !== undefined ? publishRegion(split(hubTextNow).lines, HUB) : null
  if (hubPub instanceof Error) refusals.push(hubPub.message)
  for (const w of all) {
    const ar = announceRegion(split(w.text).lines, w.file)
    if (ar instanceof Error) refusals.push(ar.message)
    else if (ar && hubPub && !(hubPub instanceof Error)) {
      refusals.push(`${HUB}:${hubPub.start + 1}: both ${HUB} (hub:publish:${CHANNEL}) and ${w.file} (hub:announce:${CHANNEL}) hold a ${CHANNEL} publisher; keep one`)
    }
    if (w.file !== HUB) {
      const pr = publishRegion(split(w.text).lines, w.file)
      if (pr instanceof Error) refusals.push(pr.message)
    }
  }

  const updateHubPublish = (s) => {
    const currentHub = planned(HUB)
    if (currentHub === undefined) return
    const hf = split(currentHub)
    if (catalogs.length > MATRIX_MAX) {
      const r = publishRegion(hf.lines, HUB)
      manual.push(`${HUB}:${(r?.start ?? 0) + 1}: the job ${CHANNEL} would list ${catalogs.length} changelogs, and a matrix makes at most ${MATRIX_MAX} jobs: delete rows and run the skill again`)
      return
    }
    try {
      hf.lines = publishJob(hf.lines, { file: HUB, catalogs, uses, inputValues, self }, report)
      write(HUB, join_(hf))
      announce = { kind: 'region', location: 'hub', file: HUB, job: CHANNEL, catalogs }
      mineFile = HUB
    } catch (err) {
      if (err instanceof Unsure) unsure(HUB, err)
      else refusals.push(err.message)
    }
  }

  // 1. the release workflow: the one whose tags take vX.Y.Z, or cd.yml when
  // none can run on a push of a tag; the job hub, then the job changelog,
  // after the job that makes the release (unless cd.hub.yml already holds a
  // managed # hub:publish:changelog v1 region)
  const { tagged, blockers } = findRelease(all)
  let release = null
  let dispatchHubCaller = false
  if (tagged.length > 1) {
    manual.push(`${at(tagged[0])}: more than one workflow names the release tags (${tagged.map(at).join(', ')}): no job hub or ${CHANNEL} added; add them by hand to the one that releases (${BY_HAND})`)
  } else if (tagged.length === 1) release = tagged[0].w
  else if (blockers.length) {
    for (const r of blockers) manual.push(`${at(r)}: ${r.unsure ? `it cannot be read for certain (${r.unsure})` : `it can run on ${r.push}${r.tagged ? '' : ' and names no tags that take vX.Y.Z'}`}: it may make the release, so no ${CD} is written and no job hub or ${CHANNEL} added; name the release tags (push: { tags: [ 'v*' ] }) and run the skill again, or wire the release by hand (${BY_HAND})`)
  } else if (byFile.has(CD)) {
    const cdLines = split(byFile.get(CD).text).lines
    let callsHub = false
    try {
      callsHub = Boolean(hubPub && !(hubPub instanceof Error)) && jobsOf(cdLines).some((j) => typeof j.value.uses === 'string' && j.value.uses.trim() === CALL)
    } catch (err) {
      if (!(err instanceof Unsure)) throw err
    }
    if (callsHub) dispatchHubCaller = true
    else manual.push(`${CD}:${lineOfOn(cdLines) + 1}: it exists and runs on no tag: no job hub or ${CHANNEL} added; add them by hand (${BY_HAND})`)
  } else {
    release = { file: CD, text: withInputs(templates['cd.yml'], inputs) }
  }
  if (dispatchHubCaller && !refusals.length) {
    try {
      const s = announceState(all, CD, self)
      if (s.manual) manual.push(...s.manual.map((m) => `${m}: settle it and run the skill again`))
      else if (s.kind === 'region' && s.location === 'hub') updateHubPublish(s)
    } catch (err) {
      if (err instanceof Unsure) unsure(HUB, err)
      else refusals.push(err.message)
    }
  }
  if (release) {
    const { file } = release
    const f = split(release.text)
    try {
      const found = releaseJob(f.lines, file, byFile)
      const d = dispatchInputs(f.lines)
      f.lines = releaseCheck(f.lines, { file, cd: withInputs(templates['cd.yml'], inputs) }, report)
      if (found.why) manual.push(`${found.why}: no job added; add the job hub of templates/hub.job.yml and the job ${CHANNEL} of templates/announce.changelog.yml after the job that releases`)
      else {
        const job = found.job.name
        // the job hub is found by what it does, the call of cd.hub.yml
        const callers = found.jobs.filter((j) => typeof j.value.uses === 'string' && j.value.uses.trim() === CALL)
        const named = jobNamed(found.jobs, 'hub')
        // the call relies on the interface of cd.hub.yml as the plan leaves it
        const want = readDocument(split(`jobs:\n${templates['hub.job.yml'].replaceAll('<job>', () => job)}`).lines).layout.jobs[0].value
        const target = planned(HUB)
        const fit = target === undefined ? { line: 0, why: 'it does not exist' } : callable(target, Object.keys(want.with ?? {}))
        const misfit = fit && `${HUB}:${fit.line + 1}: ${fit.why}`
        // any other mention of cd.hub.yml, comments aside, may run the hub
        // already, by a workflow that calls it in turn. A changelog
        // repository may bear the name: the rows of the matrix of a job
        // changelog, read for certain as { owner, repo }, name repositories
        // and run nothing, so their lines are no mention
        const rowLines = (w) => {
          const at = new Set()
          let doc
          try {
            doc = certain(w)
          } catch (err) {
            if (!(err instanceof Unsure)) throw err
            return at
          }
          const ls = split(w.text).lines
          for (const j of doc.layout.jobs) {
            if (j.name.toLowerCase() !== CHANNEL || !j.value || typeof j.value !== 'object' || !Object.hasOwn(j.value, 'strategy')) continue
            const m = matrixRows(j.value, ls)
            if (m.span) for (let i = m.span[0]; i <= m.span[1]; i++) at.add(i)
          }
          return at
        }
        const direct = (w, i) => w.file === file && callers.length === 1 && i >= callers[0].start && i <= callers[0].end
        const elsewhere = all.filter((w) => w.file !== HUB).flatMap((w) => {
          const rows = rowLines(w)
          return split(w.text).lines.flatMap((l, i) => (/cd\.hub\.yml/i.test(content(l)) && !rows.has(i) && !direct(w, i) ? [`${w.file}:${i + 1}`] : []))
        })
        const s = d.odd ? { manual: [`${file}:${d.odd.line + 1}: workflow_dispatch has an input ${d.odd.name} that is not a boolean: whether a dispatch is a dry run cannot be told`] } : announceState(all, file, self)
        const hubConflict = Boolean(s.manual?.some((m) => m.includes(HUB)))
        if (elsewhere.length) manual.push(`${elsewhere[0]}: it names cd.hub.yml outside the call of the release workflow (${elsewhere.join(', ')}): the hub may run from there already, so no job hub is added; check it, or add the job of templates/hub.job.yml by hand`)
        else if (callers.length > 1) manual.push(`${file}:${callers[1].start + 1}: the jobs ${callers.map((j) => j.name).join(' and ')} call ${CALL}: keep one`)
        else if (callers.length === 1) {
          const c = callers[0].value
          const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
          const needs = [c.needs ?? []].flat().map((n) => String(n).toLowerCase())
          const withOk = same(c.with, want.with) || (d.tag && same(c.with, { tag: '${{ inputs.tag || github.ref_name }}' }))
          if (!withOk || !same(c.secrets, want.secrets) || !needs.includes(job.toLowerCase())) manual.push(`${file}:${callers[0].start + 1}: the job ${callers[0].name} calls ${CALL} otherwise than templates/hub.job.yml (needs ${job}, with, secrets): left as it is, check it`)
          else if (misfit) manual.push(`${misfit}: the job ${callers[0].name} of ${file}:${callers[0].start + 1} calls it so: left as it is, check both`)
        } else if (named) manual.push(`${file}:${named.start + 1}: the job ${named.name} does not call ${CALL}; left as it is, check it`)
        else if (misfit) manual.push(`${misfit}: no job hub is added to ${file}; make ${HUB} take the call of templates/hub.job.yml, or call it by hand`)
        else if (!hubConflict) {
          f.lines = addJob(f.lines, templates['hub.job.yml'].replaceAll('<job>', () => job))
          f.trailing = true
          report.push(`${file}: job hub added after ${job}`)
        }
        const clash = jobNamed(found.jobs, CHANNEL)
        const BY_HAND_JOB = `no job ${CHANNEL} is added; settle it and run the skill again, or add the job of templates/announce.changelog.yml by hand`
        if (s.manual) manual.push(...s.manual.map((m) => `${m}: ${BY_HAND_JOB}`))
        else if (s.kind === 'region' && s.location === 'hub') {
          updateHubPublish(s)
        } else if (s.kind === 'own') {
          report.push(`${file}:${s.line + 1}: the job ${s.job} announces the release with ${ACTION} already: it is the project's own and left as it is, and the job ${CHANNEL} is not added. To let this skill keep the announcement, remove that job and run the skill again`)
          announce = { kind: 'own', location: 'release', file, job: s.job, catalogs: s.catalogs }
        } else if (!s.kind && clash) manual.push(`${file}:${clash.start + 1}: a job ${clash.name} is there already and does not announce with ${ACTION}: ${BY_HAND_JOB.replace('settle it', 'rename that job')}`)
        else if (catalogs.length > MATRIX_MAX) {
          const at = announceRegion(f.lines, file)?.start ?? found.job.start
          manual.push(`${file}:${at + 1}: the job ${CHANNEL} would list ${catalogs.length} changelogs, and a matrix makes at most ${MATRIX_MAX} jobs: ${BY_HAND_JOB.replace('settle it', 'delete rows')}`)
        } else {
          const text = announceText(templates, { job, catalogs, inputs, dispatch: d.tag, dryRun: d.dryRun, self })
          // a workflow that declares the secrets of its callers reads no other
          const call = declared(f.lines)
          const missing = call ? [...secretsOf(text)].filter((n) => !call.names?.has(n)) : []
          if (missing.length && !call.names) manual.push(`${file}:${call.line + 1}: the secrets of workflow_call cannot be read for certain, and the job ${CHANNEL} reads ${missing.join(' and ')}: ${BY_HAND_JOB}`)
          else if (missing.length) manual.push(`${file}:${call.line + 1}: workflow_call declares its secrets, and not ${missing.join(' and ')}, which the job ${CHANNEL} reads: ${BY_HAND_JOB.replace('settle it', 'declare them')}`)
          else {
            f.lines = announceJob(f.lines, { file, text }, report)
            f.trailing = true
            announce = { kind: 'region', location: 'release', file, job: CHANNEL, catalogs }
            mineFile = file
          }
        }
      }
      write(file, join_(f))
    } catch (err) {
      if (err instanceof Unsure) unsure(file, err)
      else refusals.push(err.message)
    }
  }

  // 2. CI: the job hub-check and the region check:changelog
  const marker = (w) => split(w.text).lines.findIndex((l) => l.trim() === '# hub:check begin')
  const read = all.filter((w) => w.file !== HUB).map((w) => ({ w, n: lineOfOn(split(w.text).lines), pull: w.mixed ? 'unsure' : pullTrigger(split(w.text).lines) }))
  const pulls = read.filter((r) => r.pull === 'yes')
  const hidden = read.filter((r) => r.pull === 'unsure' && marker(r.w) >= 0)
  for (const r of hidden) manual.push(`${r.w.file}:${marker(r.w) + 1}: on: cannot be read for certain, and it holds # hub:check begin: CI is not changed; wire the check of templates/check.changelog.yml there by hand`)
  const marked = pulls.filter((r) => marker(r.w) >= 0)
  const named = pulls.filter((r) => /\/ci\.ya?ml$/.test(r.w.file))
  const ci = marked.length === 1 ? marked[0] : marked.length ? null : named.length === 1 ? named[0] : pulls.length === 1 ? pulls[0] : null
  let target = null
  if (hidden.length) {
    // named above
  } else if (marked.length > 1) manual.push(`${marked[0].w.file}:${marker(marked[0].w) + 1}: # hub:check begin is in ${marked.map((r) => `${r.w.file}:${marker(r.w) + 1}`).join(', ')}: keep one; CI is not changed`)
  else if (!pulls.length && byFile.has(CI_HUB)) manual.push(`${CI_HUB}:${lineOfOn(split(byFile.get(CI_HUB).text).lines) + 1}: it runs on no pull request: it is left as it is and CI is not changed; add the job hub-check of templates/hub-check.job.yml to a workflow on pull requests by hand, or let ${CI_HUB} run on them and run the skill again`)
  else if (!pulls.length) {
    target = { file: CI_HUB, text: templates['ci.hub.yml'] }
    report.push(`${target.file}: written; it runs the hub checks on pull requests and pushes to main`)
  } else if (!ci) manual.push(`${at(pulls[0])}: more than one workflow runs on pull requests (${pulls.map(at).join(', ')}): CI is not changed; add the job hub-check by hand (see templates/hub-check.job.yml)`)
  else {
    // the release workflow may be CI too: go on from what step 1 planned
    target = { file: ci.w.file, text: planned(ci.w.file) }
  }
  if (target) {
    try {
      const f = split(target.text)
      const held = jobNamed(jobsOf(f.lines), 'hub-check')
      const begin = f.lines.findIndex((l) => l.trim() === '# hub:check begin')
      if (held && begin < 0) {
        manual.push(`${target.file}:${held.start + 1}: a job ${held.name} is there without # hub:check begin … end: CI is not changed; add the markers to its steps, or rename the job, and run the skill again`)
      } else {
        // markers in a job of another id (renamed by the project) are the
        // place of the check all the same
        if (!held && begin < 0) {
          f.lines = addJob(f.lines, templates['hub-check.job.yml'])
          f.trailing = true
          report.push(`${target.file}: job hub-check added`)
        }
        const filter = pathFilter(f.lines)
        if (filter) report.push(`${target.file} runs only when its paths filter matches (${filter}): the check of the note runs only then, not on every pull request`)
        f.lines = region(f.lines, { file: target.file, pair: 'check', kind: 'check', channel: CHANNEL, text: withInputs(fill(templates['check.changelog.yml'], catalog), inputs) }, report)
        write(target.file, join_(f))
      }
    } catch (err) {
      if (err instanceof Unsure) unsure(target.file, err)
      else refusals.push(err.message)
    }
  }

  // 3. named, never edited: the gate reaching a step
  for (const w of all) {
    split(planned(w.file)).lines.forEach((l, i) => {
      if (/\bvars\.PUB_CHANGELOG\b/.test(content(l))) manual.push(`${w.file}:${i + 1}: vars.PUB_CHANGELOG reaches a step: remove it; publish reads the variable with the token of the changelog repository`)
    })
  }
  // 4. the post-condition: what would be written is read again. Connect
  // guarantees each statement below for every workflow it writes, with
  // exit 0, or with exit 3 for the parts it could settle; a file that would
  // break one is not written and is named under Needs a person with its
  // line, and connect exits 3. tests/skill.test.mjs breaks each one alone
  // ("the post-condition, statement N").
  //  1. It is read whole for certain: no key twice, job ids unique case
  //     aside, nothing the reader does not take (wellFormed, by certain).
  //  2. Every job has exactly one of steps and uses, and steps is a list
  //     (wellFormed).
  //  3. Every step is a mapping with exactly one of run and uses
  //     (wellFormed).
  //  4. The step ids of a job are unique, case aside (wellFormed).
  //  5. A secret it names that it did not name before is declared, when
  //     workflow_call declares its secrets (wellFormed, by declared).
  //  6. Every reference in the text the plan writes (its regions, the
  //     jobs it adds, a whole new file) resolves, with no exemption; one
  //     outside it is unresolved at most as often as it was outside the
  //     regions before. References are read from expressions only, ${{ }}
  //     and a bare if:, never from a script, a name or a comment: a needs:
  //     entry, needs.<job>, needs.<job>.outputs.<name> (of a job with steps,
  //     or in on.workflow_call.outputs of the local workflow a job calls, as
  //     planned), steps.<id>, inputs.<name>, and secrets.<NAME> when
  //     workflow_call declares its secrets, which takes in statement 5
  //     (wellFormed, by references, unresolved and outputsOf). What cannot
  //     be told does not resolve.
  //  7. An id or an output that a region of this channel held and the plan
  //     takes away is named nowhere outside the regions (wellFormed).
  //  8. Every job and step outside the regions keeps its keys (wellFormed,
  //     by shape).
  //  9. A call of cd.hub.yml the plan adds is one that the planned
  //     cd.hub.yml takes: its inputs and secrets (check, by callable).
  // 10. A cd.yml it writes is the one workflow, as planned, that can run on
  //     a push of a tag (findRelease).
  // 11. The job changelog it writes is the one announcement, as planned:
  //     one step of the action that reads the row of the matrix, whose rows
  //     are the changelogs planned, each once, in their order
  //     (announceState).
  // 12. A new file does not go over one whose name differs only in case.
  // 13. Line ends stay as they are: a CRLF file stays CRLF, and a file with
  //     both is not written (write, before this step).
  // 14. The jobs of a workflow need one another in no cycle (wellFormed, by
  //     cycleOf).
  // 15. Where actionlint is there (lint.mjs: CHANGELOG_ACTIONLINT, else
  //     PATH; empty turns it off), it finds nothing in the files as planned
  //     that it does not find in them as they are, by file, kind and
  //     message (plan, by fresh); without it, the report says the files
  //     were not linted.
  // A file dropped changes what the others read, so the checks run again
  // until none is dropped.
  const dropped = new Set()
  const drop = (file, bad) => {
    writes.delete(file)
    dropped.add(file)
    for (let i = report.length - 1; i >= 0; i--) if (report[i].startsWith(file)) report.splice(i, 1)
    manual.push(bad.message ?? `${file}:${bad.line + 1}: ${bad.why}, in the text the skill would write: the file is left as it is; wire it by hand`)
    if (file === release?.file || file === mineFile) announce = null
  }
  // a new file never goes over another under another spelling: a file
  // system that ignores case would take it for the same
  for (const file of [...writes.keys()]) {
    if (byFile.has(file)) continue
    const alias = [...byFile.keys()].find((f) => f.toLowerCase() === file.toLowerCase())
    if (alias || existsSync(join(root, file))) drop(file, { message: `${alias ?? file}:1: it is there already, and ${file} is the same file where case is ignored: ${file} is not written over it; wire it by hand` })
  }
  // a file reads what other planned files declare (the outputs of a called
  // workflow, the inputs of cd.hub.yml): a file dropped changes what the
  // others read, so the checks run again until none drops
  const calls = (text, file) => {
    try {
      return certain({ file, raw: text, text, mixed: false }).layout.jobs.filter((j) => typeof j.value.uses === 'string' && j.value.uses.trim() === CALL)
    } catch (err) {
      if (err instanceof Unsure) return []
      throw err
    }
  }
  const check = (file, out) => {
    const text = out.replace(/\r\n/g, '\n')
    const bad = wellFormed(byFile.get(file)?.text ?? null, text, file, { now: planned, then: (f) => byFile.get(f)?.text, cycles: seam.cycles !== false })
    if (bad || file === HUB) return bad
    // a call of cd.hub.yml the plan adds meets the interface of cd.hub.yml
    // as the plan leaves it
    const was = new Set(calls(byFile.get(file)?.text ?? '', file).map((j) => j.name.toLowerCase()))
    for (const j of calls(text, file).filter((c) => !was.has(c.name.toLowerCase()))) {
      const target = planned(HUB)
      const fit = target === undefined ? { line: 0, why: 'it does not exist' } : callable(target, Object.keys(j.value.with && typeof j.value.with === 'object' ? j.value.with : {}))
      if (fit) return { line: j.start, why: `the job ${j.name} would call ${CALL}, and ${HUB}:${fit.line + 1}: ${fit.why}` }
    }
    return null
  }
  const after = () => {
    const files = new Set([...byFile.keys(), ...writes.keys()])
    return [...files].sort().map((file) => {
      const raw = writes.get(file)
      return raw === undefined ? byFile.get(file) : { file, raw, text: raw.replace(/\r\n/g, '\n'), mixed: false }
    })
  }
  const settle = () => {
  for (let again = true; again; ) {
    const count = writes.size
    for (const [file, out] of [...writes]) {
      if (!writes.has(file)) continue
      const bad = check(file, out)
      if (bad) drop(file, bad)
    }
    // a cd.yml the skill writes is the one workflow that may release on a tag
    if (writes.has(CD) && !byFile.has(CD)) {
      const others = after().filter((w) => w.file !== CD)
      const { blockers } = findRelease(others)
      if (blockers.length) drop(CD, { line: 0, why: `${blockers[0].w.file} can run on a push of a tag too (${blockers[0].unsure ?? blockers[0].push})` })
    }
    // the job changelog the skill writes is the one announcement
    if (mineFile && writes.has(mineFile)) {
      const s = announceState(after(), release?.file ?? null, self)
      const want = catalogs.map((c) => c.toLowerCase()).join(', ')
      const got = uniqueRepositories(s.rows ?? []).map((c) => c.toLowerCase()).join(', ')
      if (s.kind !== 'region') drop(mineFile, { line: 0, why: `the job ${CHANNEL} would not be the one announcement (${s.manual?.[0] ?? 'none read'})` })
      else if (s.steps !== 1 || !s.bound || (mineFile === HUB ? got !== want : s.rows.map((c) => c.toLowerCase()).join(', ') !== want)) drop(mineFile, { line: 0, why: `the job ${CHANNEL} would not announce in ${want} by one step that reads the row of its matrix, as planned (${s.steps} steps, rows ${s.rows.join(', ') || 'none'})` })
    }
    again = writes.size < count
  }
  }
  settle()
  // the last check, where actionlint is there: what it finds in the
  // planned files and not in them as they are sends them to a person
  if (lint?.bin) {
    const now = Object.fromEntries([...byFile].map(([f, w]) => [f, w.raw]))
    for (;;) {
      if (!writes.size) break
      let found
      try {
        found = fresh(lint, root, now, Object.fromEntries(writes))
      } catch (err) {
        report.push(`workflows: not linted, ${err.message}; lint them before the commit`)
        break
      }
      if (!found.length) {
        report.push(`workflows: linted with actionlint, nothing new`)
        break
      }
      const count = writes.size
      for (const file of new Set(found.map((d) => d.file))) {
        const d = found.find((x) => x.file === file)
        if (writes.has(file)) drop(file, { message: `${file}:${d.line}: actionlint finds what it did not before (${d.message} [${d.kind}]), in the text the skill would write: the file is left as it is; wire it by hand` })
      }
      if (writes.size === count) {
        report.push(`workflows: not linted, actionlint names files the plan does not write (${found.map((d) => d.file).join(', ')}); lint them before the commit`)
        break
      }
      settle()
    }
  } else if (lint?.skip && writes.size) report.push(`workflows: not linted (${lint.skip}): lint them before the commit`)
  if (writes.has(CD) && !byFile.has(CD)) report.unshift(`${CD}: written; a stable tag vX.Y.Z checks its note, makes the GitHub release from it, then runs .github/workflows/cd.hub.yml${announce?.location === 'release' ? ' and announces the release' : ''}`)
  return { writes, report, refusals, manual, announce, dropped }
}

// scalarLines are the lines of the bodies of block scalars, a run script
// among them: a marker there is text of the script, not a marker.
function scalarLines(lines) {
  const out = new Set()
  try {
    for (const it of items(lines, 0, lines.length, true)) for (let k = it.n + 1; k <= it.last; k++) out.add(k)
  } catch (err) {
    if (!(err instanceof Unsure)) throw err
  }
  return out
}

// regionsOf lists the regions of this channel: { kind, start, end }.
function regionsOf(lines) {
  const out = []
  const text = scalarLines(lines)
  let open = null
  lines.forEach((l, i) => {
    if (text.has(i)) return
    const m = new RegExp(`^\\s*# hub:([a-z]+):${CHANNEL} v[0-9]+$`).exec(l)
    if (m) open = { kind: m[1], start: i }
    else if (open && new RegExp(`^\\s*# /hub:${open.kind}:${CHANNEL}$`).test(l)) {
      out.push({ ...open, end: i })
      open = null
    }
  })
  return out
}

// ownLines are the lines of the regions of this channel, markers included.
function ownLines(lines) {
  const out = new Set()
  for (const r of regionsOf(lines)) for (let k = r.start; k <= r.end; k++) out.add(k)
  return out
}

// shape is what a workflow holds outside the regions of this channel: job id
// → { line, keys, steps (the keys of each step) }. In cd.hub.yml the step
// Merge the links is the action's to bring to the skeleton.
function shape({ lines, layout }, file) {
  const own = ownLines(lines)
  const keys = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().join(',') : JSON.stringify(v))
  const out = new Map()
  for (const j of layout.jobs) {
    if (own.has(j.start)) continue
    const steps = (Array.isArray(j.value.steps) ? j.value.steps : []).filter((s) => {
      const p = s && typeof s === 'object' ? where.get(s) : null
      return !(p && own.has(p.n)) && !(file === HUB && (s?.name === 'Merge the links' || s?.id === 'merge'))
    })
    out.set(j.name, { line: j.start, keys: keys(j.value), steps: steps.map(keys).join(';') })
  }
  return out
}

// references lists the references of a workflow read whole, read from
// expressions only: the text of each ${{ … }} of a value, and an if: value
// whole when it has none; plain text of a value, a run script or a name
// outside ${{ }}, is not read, nor are comments. Each is { job (lower case),
// ref, kind, name, output, line, mine }: kind is needs-entry, needs, steps,
// inputs or secrets; mine tells text the plan writes, by mine(line).
function references({ lines, layout }, mine) {
  const out = []
  const exprs = (v, bare) => {
    if (typeof v === 'string') return bare && !v.includes('${{') ? [v] : [...v.matchAll(/\$\{\{([\s\S]*?)\}\}/g)].map((m) => m[1])
    return v && typeof v === 'object' ? Object.values(v).flatMap((x) => exprs(x, false)) : []
  }
  for (const j of layout.jobs) {
    const job = j.name.toLowerCase()
    const jobMine = mine(j.start)
    // the line of a reference: the first from the line of its key, within
    // the job, that holds it
    const at = (ref, from) => {
      for (let i = from; i <= j.end; i++) if (lines[i].includes(ref)) return i
      return from
    }
    const scan = (v, bare, line, own) => {
      for (const e of exprs(v, bare)) {
        for (const m of e.matchAll(/(?<![\w.-])needs\.([A-Za-z_][A-Za-z0-9_-]*)(?:\.outputs\.([A-Za-z_][A-Za-z0-9_-]*))?/g)) out.push({ job, ref: m[0], kind: 'needs', name: m[1], output: m[2], line: at(m[0], line), mine: own })
        for (const m of e.matchAll(/(?<![\w.-])steps\.([A-Za-z_][A-Za-z0-9_-]*)/g)) out.push({ job, ref: m[0], kind: 'steps', name: m[1], line: at(m[0], line), mine: own })
        for (const m of e.matchAll(/(?<![\w.-])inputs\.([A-Za-z_][A-Za-z0-9_-]*)/g)) out.push({ job, ref: m[0], kind: 'inputs', name: m[1], line: at(m[0], line), mine: own })
        for (const m of e.matchAll(/(?<![\w.-])secrets\.([A-Za-z_][A-Za-z0-9_]*)/g)) out.push({ job, ref: m[0], kind: 'secrets', name: m[1], line: at(m[0], line), mine: own })
      }
    }
    const keys = where.get(j.value)?.keys ?? new Map()
    for (const [key, v] of Object.entries(j.value)) {
      const line = keys.get(key) ?? j.start
      const own = jobMine || mine(line)
      if (key === 'needs') {
        for (const n of [v ?? []].flat()) out.push({ job, ref: `needs: ${n}`, kind: 'needs-entry', name: String(n), line, mine: own })
      } else if (key === 'steps' && Array.isArray(v)) {
        for (const st of v) {
          if (!st || typeof st !== 'object' || Array.isArray(st)) continue
          const p = where.get(st)
          const sOwn = jobMine || mine(p?.n ?? line)
          for (const [k, x] of Object.entries(st)) scan(x, k === 'if', p?.keys.get(k) ?? p?.n ?? line, sOwn)
        }
      } else scan(v, key === 'if', line, own)
    }
  }
  return out
}

// unresolved lists the references (references) of a workflow read whole
// that do not resolve. A needs: entry names a job; needs.<job> is one the
// job needs, and needs.<job>.outputs.<name> one it declares: in outputs of
// a job with steps, or in on.workflow_call.outputs of the local workflow a
// job calls, as callee(file) gives its text; steps.<id> is a step of the
// same job; inputs.<name> an input of workflow_dispatch or workflow_call;
// secrets.<NAME> one that workflow_call declares, when it declares its
// secrets; ids case aside. What cannot be told does not resolve: an output
// of a remote or unread workflow, an input of a workflow whose on: is not
// read, a secret of secrets that are not read.
function unresolved(read, mine, callee = () => undefined) {
  const { lines, layout } = read
  const ids = new Map(layout.jobs.map((j) => [j.name.toLowerCase(), j]))
  let inputs = null
  try {
    const ev = events(lines)
    inputs = new Set(['workflow_dispatch', 'workflow_call'].flatMap((e) => {
      const v = ev[e]?.inputs
      return v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).map((k) => k.toLowerCase()) : []
    }))
  } catch (err) {
    if (!(err instanceof Unsure)) throw err
  }
  const call = declared(lines)
  const stepIds = (j) => new Set((Array.isArray(j.value.steps) ? j.value.steps : []).flatMap((s) => (s && typeof s === 'object' && s.id != null ? [String(s.id).toLowerCase()] : [])))
  const resolves = (o) => {
    const j = ids.get(o.job)
    const name = o.name.toLowerCase()
    if (o.kind === 'needs-entry') return ids.has(name)
    if (o.kind === 'needs') {
      const needs = [j.value.needs ?? []].flat().map((n) => String(n).toLowerCase())
      const dep = ids.get(name)
      return needs.includes(name) && !!dep && (!o.output || outputsOf(dep.value, callee).has(o.output.toLowerCase()))
    }
    if (o.kind === 'steps') return stepIds(j).has(name)
    if (o.kind === 'inputs') return !!inputs?.has(name)
    return !call || name === 'github_token' || !!call.names?.has(o.name.toUpperCase())
  }
  return references(read, mine).filter((o) => !resolves(o))
}

// outputsOf lists the outputs a job declares, lower case: its own, or for a
// job that calls a local workflow, on.workflow_call.outputs of that
// workflow; none when they cannot be read.
function outputsOf(job, callee) {
  const keys = (v) => new Set(v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).map((k) => k.toLowerCase()) : [])
  if (!Object.hasOwn(job, 'uses')) return keys(job.outputs)
  const m = typeof job.uses === 'string' ? /^\.\/(\.github\/workflows\/[^@\s]+\.ya?ml)$/.exec(job.uses.trim()) : null
  const text = m ? callee(m[1]) : undefined
  if (text === undefined) return new Set()
  try {
    return keys(events(certain({ file: m[1], raw: text, text, mixed: false }).lines).workflow_call?.outputs)
  } catch (err) {
    if (err instanceof Unsure) return new Set()
    throw err
  }
}

// secretsOf lists the secrets a text the skill writes names (the context,
// not a step secrets), GITHUB_TOKEN aside, upper case; the rows of its
// matrix are owner/name data, whatever they spell.
const secretsOf = (text) => new Set([...text.replace(/^ *- \{ owner: [^\n]*\}$/gm, '').matchAll(/(?<![\w.-])secrets\.([A-Za-z_][A-Za-z0-9_]*)/gi)].map((m) => m[1].toUpperCase()).filter((n) => n !== 'GITHUB_TOKEN'))

// callable tells whether a job that calls the workflow text with the inputs
// given (names) and secrets: inherit meets the interface the text declares:
// null when it does, else { line, why } of the text. The text runs on
// workflow_call; every input given is declared, and tag (when given) is a
// string; no input left out is required (a default of a required input is
// not used); secrets are undeclared or a mapping, which inherit passes
// whole, whatever it declares.
function callable(text, given) {
  const lines = split(text).lines
  let ev
  try {
    ev = events(lines)
  } catch (err) {
    if (err instanceof Unsure) return { line: err.line ?? lineOfOn(lines), why: `on: cannot be read for certain (${err.message})` }
    throw err
  }
  if (!Object.hasOwn(ev, 'workflow_call')) return { line: lineOfOn(lines), why: 'it does not run on workflow_call' }
  const at = where.get(ev)?.keys.get('workflow_call') ?? lineOfOn(lines)
  const call = ev.workflow_call ?? {}
  if (typeof call !== 'object' || Array.isArray(call)) return { line: at, why: 'workflow_call is not a mapping' }
  const inputs = call.inputs ?? {}
  if (typeof inputs !== 'object' || Array.isArray(inputs)) return { line: at, why: 'the inputs of workflow_call are not a mapping' }
  const lineOf = (name) => where.get(inputs)?.keys.get(name) ?? at
  const names = Object.keys(inputs)
  const find = (name) => names.find((k) => k.toLowerCase() === name.toLowerCase())
  for (const name of given) {
    const k = find(name)
    if (k === undefined) return { line: at, why: `workflow_call declares no input ${name}, which the job hub passes` }
    const v = inputs[k]
    if (name === 'tag' && (!v || typeof v !== 'object' || v.type !== 'string')) return { line: lineOf(k), why: `the input ${k} of workflow_call is not of type string, and the job hub passes it the tag` }
  }
  for (const k of names) {
    const v = inputs[k]
    if (!v || typeof v !== 'object' || Array.isArray(v)) return { line: lineOf(k), why: `the input ${k} of workflow_call is not a mapping` }
    if (v.required !== undefined && v.required !== null && !/^(?:true|false)$/i.test(String(v.required))) return { line: lineOf(k), why: `whether the input ${k} of workflow_call is required cannot be read` }
    if (given.some((n) => n.toLowerCase() === k.toLowerCase())) continue
    // a default does not stand in for a required input of workflow_call
    if (/^true$/i.test(String(v.required ?? ''))) return { line: lineOf(k), why: `the input ${k} of workflow_call is required, and the job hub does not pass it` }
  }
  const secrets = call.secrets
  if (secrets !== undefined && secrets !== null && (typeof secrets !== 'object' || Array.isArray(secrets))) return { line: where.get(call)?.keys.get('secrets') ?? at, why: 'the secrets of workflow_call are not a mapping' }
  return null
}

// declared reads the secrets an explicit workflow_call.secrets declares:
// { names (upper case), line }, or null when there is no such mapping;
// names is null when on: or the secrets cannot be read, and then no secret
// counts as declared.
function declared(lines) {
  let ev
  try {
    ev = events(lines)
  } catch (err) {
    if (!(err instanceof Unsure)) throw err
    return { names: null, line: err.line ?? lineOfOn(lines) }
  }
  const call = ev.workflow_call
  if (!call || typeof call !== 'object' || !Object.hasOwn(call, 'secrets')) return null
  const line = where.get(ev)?.keys.get('workflow_call') ?? lineOfOn(lines)
  const secrets = call.secrets ?? {}
  if (typeof secrets !== 'object' || Array.isArray(secrets)) return { names: null, line }
  return { names: new Set(Object.keys(secrets).map((n) => n.toUpperCase())), line }
}

// cycleOf finds a cycle of needs among jobs, ids case aside, a needs of
// one job or of a list: { path (ids, the first again at the end), line },
// or null.
function cycleOf(jobs) {
  const ids = new Map(jobs.map((j) => [j.name.toLowerCase(), j]))
  const state = new Map()
  const stack = []
  const visit = (id) => {
    state.set(id, 1)
    stack.push(id)
    for (const n of [ids.get(id).value.needs ?? []].flat().map((x) => String(x).toLowerCase())) {
      if (!ids.has(n)) continue
      if (state.get(n) === 1) return [...stack.slice(stack.indexOf(n)), n]
      if (!state.has(n)) {
        const c = visit(n)
        if (c) return c
      }
    }
    stack.pop()
    state.set(id, 2)
    return null
  }
  for (const id of ids.keys()) {
    if (state.has(id)) continue
    const c = visit(id)
    if (c) return { path: c.map((x) => ids.get(x).name), line: ids.get(c[0]).start }
  }
  return null
}

// wellFormed is the post-condition of a workflow the skill is about to
// write, before is its text now (null: a new file), after the planned one,
// both with LF: null when it holds, else { line, why } of the planned text.
// The planned text is read for certain; no key is met twice in a mapping;
// job ids are unique case aside, and so are step ids within a job; a job has
// exactly one of steps and uses, a step exactly one of run and uses; every
// job and step outside the regions of this channel is still there with the
// same keys; no reference (unresolved) is left without its target that had
// one before or that the skill writes.
export function wellFormed(before, after, file, { now = () => undefined, then = () => undefined, cycles = true } = {}) {
  const read = (text) => certain({ file, raw: text, text, mixed: false })
  let a
  try {
    a = read(after)
  } catch (err) {
    if (err instanceof Unsure) return { line: err.line ?? 0, why: `it would not be read for certain (${err.message})` }
    throw err
  }
  for (const j of a.layout.jobs) {
    const v = j.value
    if (Object.hasOwn(v, 'steps') === Object.hasOwn(v, 'uses')) return { line: j.start, why: `the job ${j.name} would not have exactly one of steps and uses` }
    if (Object.hasOwn(v, 'steps') && !Array.isArray(v.steps)) return { line: j.start, why: `the steps of the job ${j.name} would not be a list` }
    const ids = new Set()
    for (const s of v.steps ?? []) {
      const n = (s && typeof s === 'object' ? where.get(s)?.n : undefined) ?? j.start
      if (!s || typeof s !== 'object' || Array.isArray(s)) return { line: n, why: `a step of the job ${j.name} would not be a mapping` }
      if (Object.hasOwn(s, 'run') === Object.hasOwn(s, 'uses')) return { line: n, why: `a step of the job ${j.name} would not have exactly one of run and uses` }
      if (s.id == null) continue
      const id = String(s.id).toLowerCase()
      if (ids.has(id)) return { line: n, why: `the step id ${s.id} would be met twice in the job ${j.name}` }
      ids.add(id)
    }
  }
  const cycle = cycles ? cycleOf(a.layout.jobs) : null
  if (cycle) return { line: cycle.line, why: `the needs of the jobs would make a cycle, ${cycle.path.join(' -> ')}` }
  // a reference in the text the plan writes (its regions, the jobs it
  // adds, a whole new file) resolves, with no exemption; one outside it
  // may be unresolved only as often as it was outside the regions of the
  // file as it is, occurrence by occurrence
  let prior = null
  if (before !== null) {
    try {
      prior = read(before)
    } catch (err) {
      if (!(err instanceof Unsure)) throw err
    }
  }
  const own = ownLines(a.lines)
  const had = new Set(prior ? prior.layout.jobs.map((j) => j.name.toLowerCase()) : [])
  const added = new Set(a.layout.jobs.filter((j) => before === null || !had.has(j.name.toLowerCase())).flatMap((j) => Array.from({ length: j.end - j.start + 1 }, (_, k) => j.start + k)))
  const allowed = new Map()
  if (prior) {
    const was = ownLines(prior.lines)
    for (const o of unresolved(prior, (n) => was.has(n), then)) {
      if (o.mine) continue
      const key = `${o.job} ${o.ref.toLowerCase()}`
      allowed.set(key, (allowed.get(key) ?? 0) + 1)
    }
  }
  for (const o of unresolved(a, (n) => before === null || own.has(n) || added.has(n), now)) {
    const key = `${o.job} ${o.ref.toLowerCase()}`
    if (!o.mine && allowed.get(key) > 0) {
      allowed.set(key, allowed.get(key) - 1)
      continue
    }
    if (o.kind === 'secrets') {
      const call = declared(a.lines)
      return { line: o.line, why: `secrets.${o.name} is not declared by workflow_call${call?.names ? '' : ', whose secrets are not read for certain'}` }
    }
    return { line: o.line, why: `${o.ref} would not resolve` }
  }
  if (before === null) return null
  let b
  try {
    b = read(before)
  } catch (err) {
    if (err instanceof Unsure) return { line: 0, why: `the file as it is cannot be read for certain (${err.message}), so what it keeps cannot be told` }
    throw err
  }
  // an id a region held that the plan takes away (a region edited by hand)
  // is looked for as a word in the raw text outside the regions, which the
  // skill writes: any line that names it may read it, so the file goes to a
  // person. Each region on its own, job ids and step ids apart
  const held = (r) => {
    const out = new Map()
    for (const g of regionsOf(r.lines)) {
      const inside = (n) => n !== undefined && n >= g.start && n <= g.end
      const jobs = r.layout.jobs.filter((j) => inside(j.start)).map((j) => j.name.toLowerCase())
      // steps.<id> reads a step of its own job: the ids of a job the region
      // holds whole are read nowhere outside it
      const whole = (j, k) => {
        let last = (r.layout.jobs[k + 1]?.start ?? r.layout.end) - 1
        while (last > j.start && content(r.lines[last]).trim() === '') last--
        return inside(j.start) && inside(last)
      }
      const steps = r.layout.jobs.filter((j, k) => !whole(j, k)).flatMap((j) => (Array.isArray(j.value.steps) ? j.value.steps : []).flatMap((s) => (s && typeof s === 'object' && s.id != null && inside(where.get(s)?.n) ? [String(s.id).toLowerCase()] : [])))
      // the outputs of a job of the region, by job: job/output
      const outputs = r.layout.jobs.filter((j) => inside(j.start)).flatMap((j) => Object.keys(j.value.outputs && typeof j.value.outputs === 'object' ? j.value.outputs : {}).map((o) => `${j.name}/${o}`.toLowerCase()))
      out.set(g.kind, { jobs: new Set(jobs), steps: new Set(steps), outputs: new Set(outputs) })
    }
    return out
  }
  const outside = ownLines(a.lines)
  const later = held(a)
  for (const [kind, was] of held(b)) {
    const kept = later.get(kind) ?? { jobs: new Set(), steps: new Set(), outputs: new Set() }
    for (const k of ['jobs', 'steps', 'outputs']) {
      for (const key of was[k]) {
        if (kept[k].has(key)) continue
        const id = key.split('/').at(-1)
        const word = new RegExp(`(?<![A-Za-z0-9_-])${esc(id)}(?![A-Za-z0-9_-])`, 'i')
        const at = a.lines.findIndex((l, i) => !outside.has(i) && word.test(l))
        if (at >= 0) return { line: at, why: `the region hub:${kind}:${CHANNEL} held the ${k === 'outputs' ? 'output' : 'id'} ${id}, the plan takes it away, and this line names it` }
      }
    }
  }
  const kept = shape(a, file)
  for (const [name, j] of shape(b, file)) {
    const k = kept.get(name)
    if (!k) return { line: 0, why: `the job ${name} would be lost` }
    if (k.keys !== j.keys) return { line: k.line, why: `the keys of the job ${name} would change` }
    if (k.steps !== j.steps) return { line: k.line, why: `the steps of the job ${name} would change` }
  }
  return null
}

export function readTemplates(dir) {
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.yml')).map((f) => [f, readFileSync(join(dir, f), 'utf8')]))
}
