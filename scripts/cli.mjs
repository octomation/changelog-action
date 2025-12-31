// The command line of the package. For a changelog repository:
//
//   changelog-action check [--root DIR]
//
// checks the announcements under DIR/history/ (DIR is the current directory
// by default) as scripts/check.mjs says, with the cue of the pinned version:
// the one on PATH, or one downloaded and checked by its sha256. It reads no
// organization variable: the gate PUB_CHANGELOG is read by publish alone.
//
// For a project that publishes into the showcases of Hugs:
//
//   changelog-action connect --catalog-repository OWNER/REPO [--root DIR] [--channel NAME]
//                            [--project NAME] [--notes-url URL] [--note PATH] [--pin SHA]
//
// writes the region of the changelog, the step that gives the other channels
// the link of the release, into DIR/.github/workflows/cd.hub.yml, from the
// shared skeleton when there is none (scripts/connect.mjs). The step pins the
// commit of this version's tag, read with git ls-remote; --pin SHA names the
// commit instead. Without the network it takes the tag and says so. --channel
// names the channel, changelog by default: the region hub:link:<channel> and
// the file .hub-links/<channel>.json, so that one project links two
// changelog repositories. It also brings the step of the job links that
// collects the links to the one of the skeleton.
//
// Before a release, in the project's working copy:
//
//   changelog-action preview (--event-file FILE|- | --repository-file FILE|-)
//                            [--root DIR] [--tag vX.Y.Z] [--repository OWNER/NAME]
//                            [--project NAME] [--note PATH] [--thumb PATH]
//                            [--kind KIND] [--notes-url URL]
//
// runs command: check of the action on the working copy at DIR with zero
// network calls: repository metadata from an explicit local JSON input
// (--event-file for a GitHub Actions event payload with .repository, or
// --repository-file for a bare GitHub repository object; pass - for stdin),
// the note and the picture of the workspace, and the announcement they make,
// checked against #ChangelogVersion in pure JS. --tag is the tag of the
// release, the newest stable note by default; --repository (or
// GITHUB_REPOSITORY) and GITHUB_REPOSITORY_ID are optional identity
// cross-checks against the JSON input; --thumb '' checks no picture.
//
// Exit codes: 0 the records pass, the region is in place or the release
// would be announced, 1 a problem was found or cue is not available, 2 usage
// or a file connect will not change.

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { ensureCue } from '@octolab/hugs/cue'
import { check } from './check.mjs'
import { connect, DEFAULT_NOTE } from './connect.mjs'
import { RefusedError, UsageError } from './errors.mjs'
import { EventInputError } from './event.mjs'
import { prepare } from './prepare.mjs'
import { STABLE } from './record.mjs'

const USAGE = `usage: changelog-action check [--root DIR]
       changelog-action connect --catalog-repository OWNER/REPO [--root DIR] [--channel NAME] [--project NAME] [--notes-url URL] [--note PATH] [--pin SHA]
       changelog-action preview (--event-file FILE|- | --repository-file FILE|-) [--root DIR] [--tag vX.Y.Z] [--repository OWNER/NAME] [--project NAME] [--note PATH] [--thumb PATH] [--kind KIND] [--notes-url URL]`

const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version

const FLAGS = {
  check: ['--root'],
  connect: ['--root', '--channel', '--catalog-repository', '--project', '--notes-url', '--note', '--pin'],
  preview: ['--root', '--event-file', '--repository-file', '--tag', '--repository', '--project', '--note', '--thumb', '--kind', '--notes-url'],
}

const FORBIDDEN_FLAGS = {
  check: {
    '--catalog': '--catalog: not with check; use --root DIR to check a changelog checkout',
    '--catalog-repository': '--catalog-repository: not with check; use --root DIR to check a changelog checkout',
    '--hub': '--hub: not with check; use --root DIR to check a changelog checkout',
  },
  preview: {
    '--catalog': '--catalog: not with preview; preview makes no network calls and reads no changelog repository',
    '--catalog-repository': '--catalog-repository: not with preview; preview makes no network calls and reads no changelog repository',
    '--hub': '--hub: not with preview; preview makes no network calls and reads no changelog repository',
  },
}

export function parse(args) {
  const [command, ...rest] = args
  if (!FLAGS[command]) return { error: command ? `unknown command ${command}` : 'no command' }
  const opts = { command, root: '.' }
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    const eq = arg.indexOf('=')
    const flag = eq < 0 ? arg : arg.slice(0, eq)
    const value = eq < 0 ? rest[++i] : arg.slice(eq + 1)
    if (FORBIDDEN_FLAGS[command]?.[flag]) return { error: FORBIDDEN_FLAGS[command][flag] }
    // --thumb '' is no picture, as the input thumb of the action
    if (!FLAGS[command].includes(flag) || value === undefined || (value === '' && flag !== '--thumb')) return { error: `unexpected ${arg}${eq < 0 && value !== undefined ? ` ${value}` : ''}` }
    if (flag === '--root') opts.root = value
    else if (flag === '--channel') opts.channel = value
    else if (flag === '--catalog-repository') opts.catalog = value
    else if (flag === '--event-file') opts.eventFile = value
    else if (flag === '--repository-file') opts.repositoryFile = value
    else if (flag === '--project') opts.project = value
    else if (flag === '--notes-url') opts.notesUrl = value
    else if (flag === '--note') opts.note = value
    else if (flag === '--pin') opts.pin = value
    else if (flag === '--tag') opts.tag = value
    else if (flag === '--repository') opts.repository = value
    else if (flag === '--thumb') opts.thumb = value
    else if (flag === '--kind') opts.kind = value
    else return { error: `unexpected ${arg}${eq < 0 && value !== undefined ? ` ${value}` : ''}` }
  }
  return { opts }
}

// newestTag is the tag of the newest stable release note that the note
// pattern finds under root, or null. {tag} stands in one segment of the path.
export function newestTag(root, note = DEFAULT_NOTE) {
  const parts = note.split('/')
  const at = parts.findIndex((p) => p.includes('{tag}'))
  if (at < 0) return null
  const [head, ...rest] = parts[at].split('{tag}')
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const name = new RegExp(`^${esc(head)}(v\\d+\\.\\d+\\.\\d+)${rest.map(esc).join('\\1')}$`)
  let names
  try {
    names = readdirSync(join(root, ...parts.slice(0, at)))
  } catch {
    return null
  }
  const tags = names
    .map((n) => name.exec(n)?.[1])
    .filter((t) => t && STABLE.test(t))
    .filter((t) => {
      try {
        return statSync(join(root, note.replaceAll('{tag}', t))).isFile()
      } catch {
        return false
      }
    })
  const key = (t) => t.slice(1).split('.').map(Number)
  return tags.sort((a, b) => {
    const [x, y] = [key(a), key(b)]
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]
  })[0] ?? null
}

// originOf is owner/name of the remote origin of root on github.com, or null.
export function originOf(root) {
  let url
  try {
    url = execFileSync('git', ['-C', root, 'config', '--get', 'remote.origin.url'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return null
  }
  const m = /^(?:(?:https?|ssh|git):\/\/(?:[^@/\s]+@)?github\.com(?::[0-9]+)?\/|[^@/:\s]+@github\.com:)([A-Za-z0-9-]+\/[A-Za-z0-9._-]+?)(?:\.git)?\/?$/i.exec(url)
  return m ? m[1] : null
}

// preview runs command: check on the working copy with zero network calls and
// prints the announcement and the warnings; deps as prepare takes them.
async function preview(opts, { env, out, err, stdin, deps }) {
  const root = resolve(opts.root)
  const note = opts.note || DEFAULT_NOTE
  const tag = opts.tag || newestTag(root, note)
  if (!tag) throw new UsageError(`no release note ${note} with a stable tag under ${root}; pass --tag vX.Y.Z`)
  const repository = opts.repository || env.GITHUB_REPOSITORY || undefined
  // a warning is printed as it comes, so that a refusal after it loses none
  const warnings = []
  const warn = (m) => {
    warnings.push(m)
    err(`warning: ${m}`)
  }
  const result = await prepare(
    {
      workspace: root,
      sourceTag: tag,
      sourceSha: '',
      eventFile: opts.eventFile || '',
      repositoryFile: opts.repositoryFile || '',
      allowStdin: true,
      stdin,
      callerRepository: repository,
      repositoryId: env.GITHUB_REPOSITORY_ID || '',
      project: opts.project || '',
      note,
      thumb: opts.thumb ?? 'docs/public/thumb.png',
      kind: opts.kind || '',
      notesUrl: opts.notesUrl || '',
      writtenBy: `octomation/changelog-action@v${VERSION}`,
      bodyFile: join(tmpdir(), `changelog-action-preview-${process.pid}.md`),
    },
    { ...deps, log: out, warn },
  )
  rmSync(result.bodyFile, { force: true })
  out(`preview: ${result.path} would be announced for ${result.record.repository} ${tag}${warnings.length ? `, with ${warnings.length} warning${warnings.length === 1 ? '' : 's'}` : ''}`)
  return 0
}

export async function cli(args, { env = process.env, out = console.log, err = console.error, stdin, cue, resolve } = {}) {
  const { opts, error } = parse(args)
  if (error) {
    err(`changelog-action: ${error}\n${USAGE}`)
    return 2
  }
  if (opts.command === 'preview') {
    try {
      return await preview(opts, { env, out, err, stdin, deps: { ...(cue ? { cue } : {}) } })
    } catch (e) {
      err(`changelog-action: ${e instanceof RefusedError ? 'refused: ' : ''}${e.message}`)
      return e instanceof UsageError || e instanceof EventInputError ? 2 : 1
    }
  }
  if (opts.command === 'connect') {
    try {
      const r = connect({ ...opts, version: VERSION, resolve })
      out(r.message)
      if (r.diff) out(r.diff)
      if (r.note) err(`changelog-action: note: ${r.note}`)
      return 0
    } catch (e) {
      err(`changelog-action: ${e.message}`)
      return e instanceof UsageError ? 2 : 1
    }
  }
  let bin
  try {
    bin = cue || (await ensureCue({ env }))
  } catch (e) {
    err(`changelog-action: ${e.message}`)
    return 1
  }
  const result = check(opts.root, { cue: bin })
  if (result.problems.length) {
    const n = result.problems.length
    err(`changelog: ${n} problem${n === 1 ? '' : 's'}\n${result.problems.map((p) => `  ${p}`).join('\n')}`)
    return 1
  }
  out(`changelog: ${result.records} records, ${result.projects} projects`)
  return 0
}
