// The announcement of a release and its place in a changelog repository:
// history/<project>/<day>-<key>.json, with its picture <day>-<key>.png next
// to it. #ChangelogVersion of schema/hugs/ is the contract; this file only
// writes it.

import { CONTRACT } from './schema.mjs'

export const ROOT = 'history'
export const RECORD_EXT = '.json'
export const PICTURE_EXT = '.png'
export const TYPE = 'changelog'

export const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const STABLE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
export const PRERELEASE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)-/

// URL_FORM is the form of #URL in the schema: https, a host name, an
// optional port, and the plain characters only.
export const URL_FORM = /^https:\/\/[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]+)?([/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/

// plainURL tells whether the schema takes a URL, and the URL parser reads it
// as https with that host: a site that builds a link from it never throws.
export function plainURL(s) {
  if (typeof s !== 'string' || !URL_FORM.test(s)) return false
  try {
    const u = new URL(s)
    return u.protocol === 'https:' && u.hostname !== '' && u.username === '' && u.password === ''
  } catch {
    return false
  }
}

// dayOf is the UTC day of a timestamp: the day in the file name.
export const dayOf = (publishedAt) => String(publishedAt).slice(0, 10)

// toSecond drops fractions: the schema keeps timestamps to the second in UTC.
export function toSecond(timestamp) {
  const t = new Date(timestamp)
  if (Number.isNaN(t.getTime())) throw new Error(`not a timestamp: ${timestamp}`)
  return t.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

// keyOf is the key of an announcement in its file name: the tag of a
// release, the milestone, or "revived".
export const keyOf = (record) => (record.kind === 'release' ? record.tag : record.kind === 'milestone' ? record.milestone : 'revived')

// stemOf is the file name of an announcement without its extension,
// <day>-<key>; the announcement and its picture share it.
export const stemOf = (day, key) => `${day}-${key}`

// recordPath and picturePath are the files of an announcement under the
// root of a changelog repository.
export const recordPath = (project, stem) => `${ROOT}/${project}/${stem}${RECORD_EXT}`
export const picturePath = (project, stem) => `${ROOT}/${project}/${stem}${PICTURE_EXT}`

// matchesKey tells whether a file of history/<project>/ holds the
// announcement of a key on any day.
export function matchesKey(file, key) {
  const m = /^(\d{4}-\d{2}-\d{2})-(.+)\.json$/.exec(file)
  return Boolean(m) && m[2] === key
}

// kindOf guesses the kind of a project from its repository name.
export const kindOf = (repositoryName) => (/-action$/.test(repositoryName) ? 'action' : null)

// AXIS_VALUE is the value of an axis of the Hugs contract: lowercase words
// joined by single hyphens.
export const AXIS_VALUE = /^[a-z0-9]+(-[a-z0-9]+)*$/

// repositoryKind reads the axis kind of the Hugs contract from the
// repository, as every hub reads it: the topics kind--<kind>, one, and the
// Template flag, which alone gives template. The dictionary is open: a value
// outside the kinds in use is carried as it is. { kind, problem }: problem
// is null, or { class, code, detail } with the class and the label of the
// shared specification of the hubs; a form error gives the kind null.
export function repositoryKind(topics, isTemplate) {
  const values = (Array.isArray(topics) ? topics : []).filter((t) => typeof t === 'string' && t.startsWith('kind--')).map((t) => t.slice(6))
  const error = (code, detail) => ({ kind: null, problem: detail === undefined ? { class: 'form-error', code } : { class: 'form-error', code, detail } })
  if (values.length > 1) return error('multiple-values', values.join(', '))
  if (!values.length) return isTemplate ? { kind: 'template', problem: null } : { kind: null, problem: { class: 'warning', code: 'no-declaration' } }
  const [v] = values
  if (!v) return error('empty-value')
  if (!AXIS_VALUE.test(v)) return error('invalid-value', v)
  if (v === 'template' && !isTemplate) return error('template-without-flag', v)
  if (v !== 'template' && isTemplate) return error('kind-against-template-flag', v)
  return { kind: v, problem: null }
}

// releaseRecord builds the announcement of a release, every key in the order
// of the schema and every absent value null.
export function releaseRecord(r) {
  const stem = stemOf(dayOf(r.publishedAt), r.tag)
  return {
    schema: CONTRACT,
    type: TYPE,
    kind: 'release',
    project: {
      name: r.project,
      emoji: r.emoji ?? null,
      about: r.about ?? null,
      url: r.url ?? null,
      kind: r.kind ?? null,
    },
    repository: r.repository,
    repository_id: r.repositoryId,
    tag: r.tag,
    sha: r.sha,
    milestone: null,
    published_at: r.publishedAt,
    slogan: r.slogan,
    description: r.description ?? null,
    links: {
      release: `https://github.com/${r.repository}/releases/tag/${r.tag}`,
      notes: r.notesUrl ?? null,
      page: null,
    },
    thumb: r.thumb ? `${stem}${PICTURE_EXT}` : null,
    written_by: r.writtenBy,
    neighbors: r.neighbors ?? [],
  }
}

// canonical is the one byte form of a record: two-space JSON in the key order
// it was built with, every character past ASCII escaped, a final newline. Two
// runs of one release write the same bytes.
export const canonical = (record) =>
  JSON.stringify(record, null, 2).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) + '\n'
