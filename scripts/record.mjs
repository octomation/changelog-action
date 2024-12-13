// The record of a release and its place in a changelog repository:
// changelog/<date>-<project>-<tag>/index.json, with thumb.png next to it.
// schema/changelog.cue is the contract; this file only writes it.

export const ROOT = 'changelog'
export const RECORD_FILE = 'index.json'
export const PICTURE_FILE = 'thumb.png'
export const SCHEMA_VERSION = 1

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

// dayOf is the UTC day of a timestamp: the date in the path.
export const dayOf = (publishedAt) => publishedAt.slice(0, 10)

// toSecond drops fractions: the schema keeps timestamps to the second in UTC.
export function toSecond(timestamp) {
  const t = new Date(timestamp)
  if (Number.isNaN(t.getTime())) throw new Error(`not a timestamp: ${timestamp}`)
  return t.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

export const recordDir = (date, project, key) => `${ROOT}/${date}-${project}-${key}`

// matchesKey tells whether a directory under changelog/ holds the record of
// a project and key on any day. Anchored: project "action" never matches
// "…-vanity-action-v0.1.0".
export function matchesKey(dir, project, key) {
  const m = /^(\d{4}-\d{2}-\d{2})-(.+)$/.exec(dir)
  return Boolean(m) && m[2] === `${project}-${key}`
}

// kindOf guesses the kind of a project from its repository name.
export const kindOf = (repositoryName) => (/-action$/.test(repositoryName) ? 'action' : null)

// releaseRecord builds the record of a release, every key in the order of the
// schema and every absent value null.
export function releaseRecord(r) {
  return {
    schema: SCHEMA_VERSION,
    type: 'release',
    project: {
      name: r.project,
      emoji: r.emoji ?? null,
      about: r.about ?? null,
      kind: r.kind ?? null,
      url: r.url ?? null,
    },
    repository: r.repository,
    repository_id: r.repositoryId,
    tag: r.tag,
    sha: r.sha,
    published_at: r.publishedAt,
    slogan: r.slogan,
    description: r.description ?? null,
    links: {
      release: `https://github.com/${r.repository}/releases/tag/${r.tag}`,
      notes: r.notesUrl ?? null,
    },
    thumb: r.thumb ? PICTURE_FILE : null,
    publisher: r.publisher,
  }
}

// canonical is the one byte form of a record: two-space JSON in the key order
// it was built with, every character past ASCII escaped, a final newline. Two
// runs of one release write the same bytes.
export const canonical = (record) =>
  JSON.stringify(record, null, 2).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) + '\n'
