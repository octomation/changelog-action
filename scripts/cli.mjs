// The command line of the package, for a changelog repository:
//
//   changelog-action check [--root DIR] [--gate required]
//
// checks the records under DIR/changelog/ (DIR is the current directory by
// default) as scripts/check.mjs says, with the cue of the pinned version: the
// one on PATH, or one downloaded and checked by its sha256. With
// PUB_CHANGELOG in the environment every record that is not "manual" must be
// admitted; without it the admission is not checked, unless --gate required
// makes that a failure, as it should be in the changelog repository's CI.
//
// Exit codes: 0 the records pass, 1 a problem was found or cue is not
// available, 2 usage.

import { check } from './check.mjs'
import { ensureCue } from './cue.mjs'
import { VARIABLE } from './gate.mjs'

const USAGE = 'usage: changelog-action check [--root DIR] [--gate required]'

export function parse(args) {
  const [command, ...rest] = args
  if (command !== 'check') return { error: command ? `unknown command ${command}` : 'no command' }
  const opts = { root: '.', gate: 'optional' }
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    const eq = arg.indexOf('=')
    const flag = eq < 0 ? arg : arg.slice(0, eq)
    const value = eq < 0 ? rest[++i] : arg.slice(eq + 1)
    if (flag === '--root' && value) opts.root = value
    else if (flag === '--gate' && value === 'required') opts.gate = 'required'
    else return { error: `unexpected ${arg}${eq < 0 && value !== undefined ? ` ${value}` : ''}` }
  }
  return { opts }
}

export async function cli(args, { env = process.env, out = console.log, err = console.error, cue } = {}) {
  const { opts, error } = parse(args)
  if (error) {
    err(`changelog-action: ${error}\n${USAGE}`)
    return 2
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
  if (result.unchecked) err(`changelog: ${result.unchecked} record(s) published by a workflow not checked against ${VARIABLE}, which is not set here`)
  return 0
}
