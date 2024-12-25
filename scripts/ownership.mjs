// ownership.yml, the names a changelog repository holds: one line per
// project, the repository it belongs to, by id, and its owner/repo for the
// people who read it:
//
//   reminders: {"1477481831": "tact-app/reminders"}
//
// The file is at the root of the showcase, in git history, like CODEOWNERS:
// the first publication of a name adds its line, a maintainer may add one by
// hand to reserve a name, and only removing the line frees it. One
// repository may hold several projects; a project belongs to one repository.
// The id decides; the label decides nothing.
//
// The grammar is the same in every action of the line: one line per name,
// sorted bytewise by name, each name once; nothing else, no comments, blank
// lines or indentation; LF line ends and a final newline. An empty file
// holds no names. It is valid YAML, but it is read by this line grammar,
// with no YAML dependency. The gate PUB_CHANGELOG never reads it.

import { NAME } from './record.mjs'

export const FILE = 'ownership.yml'

// LABEL is the shape of the owner/repo of a line, the gate's.
export const LABEL = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const ID = /^[1-9][0-9]*$/
const LINE = /^([^:\s"'{}]+): \{"([^"]*)": "([^"]*)"\}$/

export const EXPECTED = `expected <name>: {"<repository id>": "owner/repo"}`
export const MISSING = `${FILE} is missing; every showcase holds its names in it`

const isId = (s) => ID.test(s) && Number.isSafeInteger(Number(s))
const before = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) < 0

// parse reads the text of ownership.yml: { names } with names a Map of name
// to { id, label } in the order of the file, or { error } naming the line.
export function parse(text) {
  const names = new Map()
  if (text === '') return { names }
  const lines = text.split('\n')
  // the text after the last newline: empty when the file ends with one
  const tail = lines.pop()
  if (tail !== '') lines.push(null)
  let last = null
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1
    // a last line without its newline is not a line of the form
    const m = lines[i] === null ? null : LINE.exec(lines[i])
    if (!m || !NAME.test(m[1]) || !isId(m[2]) || !LABEL.test(m[3])) return { error: `${FILE}:${n}: ${EXPECTED}` }
    const [, name, id, label] = m
    if (names.has(name)) return { error: `${FILE}:${n}: ${name} appears twice` }
    if (last !== null && !before(last, name)) return { error: `${FILE}:${n}: ${name} is out of order; lines are sorted by name` }
    names.set(name, { id: Number(id), label })
    last = name
  }
  return { names }
}

// line writes one line, without its newline.
export const line = (name, { id, label }) => `${name}: {${JSON.stringify(String(id))}: ${JSON.stringify(label)}}`

// serialize writes names, a Map of name to { id, label }, in the form parse
// reads: sorted bytewise, a final newline, empty for none.
export function serialize(names) {
  const sorted = [...names].sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
  return sorted.map(([name, v]) => `${line(name, v)}\n`).join('')
}

// held is the message of a name another repository holds.
export const heldBy = (name, { id, label }) => `${name} is held by ${label} (repository ${id}) in ${FILE}; choose another name, or a maintainer moves the line`

// recordProblem tells whether a record agrees with the file: null, or the
// message without the record's path.
export function recordProblem(names, name, id) {
  const owner = names.get(name)
  if (!owner) return `${name} has records but no line in ${FILE}`
  if (owner.id !== id) return `repository ${id} does not hold ${name}; ${FILE} gives it to ${owner.label} (${owner.id})`
  return null
}

// --- the early check: what command check tells before the release -------------

// standing tells where a project stands in the file: { status, message }
// with status yours, free or held.
export function standing(names, { name, id }) {
  const owner = names.get(name)
  if (!owner) return { status: 'free', message: `${name}: free, claimed by the first publication; a maintainer can reserve it now` }
  if (owner.id === id) return { status: 'yours', message: `${name}: yours` }
  return { status: 'held', message: `${name}: held by ${owner.label} (repository ${owner.id})` }
}

// readShowcaseFile reads ownership.yml of a showcase without a clone: the
// public file first, without a token, then the contents API with the token
// the command has. { text }, { missing: message } when the showcase is
// readable and has no file, or { unreadable: message }: the early check
// never passes silently.
export async function readShowcaseFile(showcase, { fetch = globalThis.fetch, rest } = {}) {
  try {
    const res = await fetch(`https://raw.githubusercontent.com/${showcase}/HEAD/${FILE}`, { signal: AbortSignal.timeout(30_000) })
    if (res.ok) return { text: await res.text() }
  } catch {
    // a private showcase, or no network: the API below
  }
  if (rest) {
    try {
      const res = await rest('GET', `/repos/${showcase}/contents/${FILE}`)
      if (res && res.type === 'file' && typeof res.content === 'string') return { text: Buffer.from(res.content, 'base64').toString('utf8') }
      // no such file: missing when the showcase itself is readable, since a
      // repository the token cannot see answers 404 too
      if (res === null && (await rest('GET', `/repos/${showcase}`))) return { missing: `${showcase}: ${MISSING}` }
    } catch {
      // not readable with this token
    }
  }
  return { unreadable: `not checked: ${FILE} of ${showcase} is not readable` }
}
