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
//   changelog-action preview [--root DIR] [--tag vX.Y.Z] [--repository OWNER/NAME] [--catalog-repository OWNER/REPO]
//                            [--project NAME] [--note PATH] [--thumb PATH] [--kind KIND] [--notes-url URL]
//
// runs command: check of the action on the working copy at DIR: the note and
// the picture of the workspace, the card from the repository on GitHub, and
// the announcement they make, checked as publish checks it. --tag is the tag
// of the release, the newest stable note by default; --repository is the
// repository on GitHub, origin of DIR by default. The token of GITHUB_TOKEN
// or GH_TOKEN reads the repository when it is set; --thumb '' checks no
// picture. --catalog-repository reads ownership.yml of that changelog
// repository and says whether the project's name is the repository's, free
// or held by another, which refuses. It prints the announcement and every
// warning, a field the card goes without or a file it could not read.
//
// Exit codes: 0 the records pass, the region is in place or the release
// would be announced, 1 a problem was found, cue is not available or the
// repository could not be read, 2 usage or a file connect will not change.

import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { check } from './check.mjs'
import { connect, DEFAULT_NOTE } from './connect.mjs'
import { ensureCue } from '@octolab/hugs/cue'
import { RefusedError, UsageError } from './errors.mjs'
import { prepare } from './prepare.mjs'
import { STABLE } from './record.mjs'

const USAGE = `usage: changelog-action check [--root DIR]
       changelog-action connect --catalog-repository OWNER/REPO [--root DIR] [--channel NAME] [--project NAME] [--notes-url URL] [--note PATH] [--pin SHA]
       changelog-action preview [--root DIR] [--tag vX.Y.Z] [--repository OWNER/NAME] [--catalog-repository OWNER/REPO] [--project NAME] [--note PATH] [--thumb PATH] [--kind KIND] [--notes-url URL]`

const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version

const FLAGS = {
  check: ['--root'],
  connect: ['--root', '--channel', '--catalog-repository', '--project', '--notes-url', '--note', '--pin'],
  preview: ['--root', '--tag', '--repository', '--catalog-repository', '--project', '--note', '--thumb', '--kind', '--notes-url'],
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
    // --thumb '' is no picture, as the input thumb of the action
    if (!FLAGS[command].includes(flag) || value === undefined || (value === '' && flag !== '--thumb')) return { error: `unexpected ${arg}${eq < 0 && value !== undefined ? ` ${value}` : ''}` }
    if (flag === '--root') opts.root = value
    else if (flag === '--channel') opts.channel = value
    else if (flag === '--catalog-repository') opts.catalog = value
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

// preview runs command: check on the working copy and prints the
// announcement and the warnings; deps as prepare takes them.
async function preview(opts, { env, out, err, deps }) {
  const root = resolve(opts.root)
  const note = opts.note || DEFAULT_NOTE
  const tag = opts.tag || newestTag(root, note)
  if (!tag) throw new UsageError(`no release note ${note} with a stable tag under ${root}; pass --tag vX.Y.Z`)
  const repository = opts.repository || originOf(root)
  if (!repository) throw new UsageError(`${root}: no origin on github.com; pass --repository OWNER/NAME`)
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
      callerRepository: repository,
      repositoryId: '',
      project: opts.project || '',
      note,
      thumb: opts.thumb ?? 'docs/public/thumb.png',
      kind: opts.kind || '',
      notesUrl: opts.notesUrl || '',
      catalog: opts.catalog || '',
      githubToken: env.GITHUB_TOKEN || env.GH_TOKEN || '',
      writtenBy: `octomation/changelog-action@v${VERSION}`,
      bodyFile: join(tmpdir(), `changelog-action-preview-${process.pid}.md`),
    },
    { ...deps, log: out, warn },
  )
  rmSync(result.bodyFile, { force: true })
  out(`preview: ${result.path} would be announced for ${repository} ${tag}${warnings.length ? `, with ${warnings.length} warning${warnings.length === 1 ? '' : 's'}` : ''}`)
  return 0
}

export async function cli(args, { env = process.env, out = console.log, err = console.error, cue, resolve, sourceClient, fetch } = {}) {
  const { opts, error } = parse(args)
  if (error) {
    err(`changelog-action: ${error}\n${USAGE}`)
    return 2
  }
  if (opts.command === 'preview') {
    try {
      return await preview(opts, { env, out, err, deps: { ...(cue ? { cue } : {}), ...(sourceClient ? { sourceClient } : {}), ...(fetch ? { fetch } : {}) } })
    } catch (e) {
      err(`changelog-action: ${e instanceof RefusedError ? 'refused: ' : ''}${e.message}`)
      return e instanceof UsageError ? 2 : 1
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
