// The command line of the package. For a changelog repository:
//
//   changelog-action check [--root DIR] [--gate required]
//
// checks the announcements under DIR/history/ (DIR is the current directory
// by default) as scripts/check.mjs says, with the cue of the pinned version:
// the one on PATH, or one downloaded and checked by its sha256. With
// PUB_CHANGELOG in the environment every announcement that is not "manual"
// must be admitted; without it the admission is not checked, unless --gate
// required makes that a failure, as it should be in the changelog
// repository's CI.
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
// Exit codes: 0 the records pass or the region is in place, 1 a problem was
// found or cue is not available, 2 usage or a file connect will not change.

import { readFileSync } from 'node:fs'

import { check } from './check.mjs'
import { connect } from './connect.mjs'
import { ensureCue } from './cue.mjs'
import { UsageError } from './errors.mjs'
import { VARIABLE } from './gate.mjs'

const USAGE = `usage: changelog-action check [--root DIR] [--gate required]
       changelog-action connect --catalog-repository OWNER/REPO [--root DIR] [--channel NAME] [--project NAME] [--notes-url URL] [--note PATH] [--pin SHA]`

const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version

const FLAGS = { check: ['--root', '--gate'], connect: ['--root', '--channel', '--catalog-repository', '--project', '--notes-url', '--note', '--pin'] }

export function parse(args) {
  const [command, ...rest] = args
  if (!FLAGS[command]) return { error: command ? `unknown command ${command}` : 'no command' }
  const opts = { command, root: '.', gate: 'optional' }
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    const eq = arg.indexOf('=')
    const flag = eq < 0 ? arg : arg.slice(0, eq)
    const value = eq < 0 ? rest[++i] : arg.slice(eq + 1)
    if (!FLAGS[command].includes(flag) || !value) return { error: `unexpected ${arg}${eq < 0 && value !== undefined ? ` ${value}` : ''}` }
    if (flag === '--root') opts.root = value
    else if (flag === '--gate' && value === 'required') opts.gate = 'required'
    else if (flag === '--channel') opts.channel = value
    else if (flag === '--catalog-repository') opts.catalog = value
    else if (flag === '--project') opts.project = value
    else if (flag === '--notes-url') opts.notesUrl = value
    else if (flag === '--note') opts.note = value
    else if (flag === '--pin') opts.pin = value
    else return { error: `unexpected ${arg}${eq < 0 && value !== undefined ? ` ${value}` : ''}` }
  }
  return { opts }
}

export async function cli(args, { env = process.env, out = console.log, err = console.error, cue, resolve } = {}) {
  const { opts, error } = parse(args)
  if (error) {
    err(`changelog-action: ${error}\n${USAGE}`)
    return 2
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
  const result = check(opts.root, { cue: bin, env, gate: opts.gate })
  if (result.problems.length) {
    const n = result.problems.length
    err(`changelog: ${n} problem${n === 1 ? '' : 's'}\n${result.problems.map((p) => `  ${p}`).join('\n')}`)
    return 1
  }
  out(`changelog: ${result.records} records, ${result.projects} projects`)
  if (result.unchecked) err(`changelog: ${result.unchecked} record(s) written by a workflow not checked against ${VARIABLE}, which is not set here`)
  return 0
}
