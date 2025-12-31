// The announcement of a release and its place in a changelog repository:
// history/<project>/<day>-<key>.json, with its picture <day>-<key>.png next
// to it. #ChangelogVersion of schema/hugs/ is the contract; this file only
// writes it.

import { axes } from '@octolab/hugs'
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

// repositoryKind reads the axis kind of the Hugs contract from the
// repository, as every hub reads it: the topics kind--<kind>, one, and the
// Template flag, which alone gives template. The dictionary is open: a value
// outside the kinds in use is carried as it is. { kind, problem }: problem
// is null, or { class, code, detail } with the class and the label of the
// shared specification of the hubs; a form error gives the kind null.
export function repositoryKind(topics, isTemplate) {
  const { kind, diagnostics } = axes(topics, isTemplate)
  const kindNote = diagnostics.find(({ field }) => field === 'project.kind')
  if (!kindNote) return { kind, problem: null }
  const { class: klass, code, detail } = kindNote
  // The former public diagnostic spells out the bad value for this case.
  return { kind, problem: { class: klass, code,
    ...(detail !== undefined || code === 'template-without-flag' ? { detail: detail ?? 'template' } : {}),
  } }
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

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const REPO_FORM = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/
const SHA_FORM = /^[0-9a-f]{40}$/
const TIME_FORM = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
const WRITTEN_BY_FORM = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+@v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/
const EMOJI_FORBIDDEN = /[\x00-\x7f\p{L}\p{N}\p{Z}\p{Cc}]/u
const LINE_FORBIDDEN = /[\p{Cc}\u2028\u2029]/u
const ASCII_WS_START = /^[^ \t\n\f\r]/
const ASCII_WS_END = /[^ \t\n\f\r]$/
const ASCII_WS_DOUBLE = /[ \t\n\f\r]{2}/
const REF_TAG_FORM = /^[^ \t\n\f\r]+$/
const PLATFORM_FORM = /^[a-z0-9]+\/[a-z0-9]+$/
const VANITY_NAME_FORM = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/
const VANITY_MODULE_FORM = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(\/[a-z0-9]([a-z0-9._-]*[a-z0-9])?)*$/
const VANITY_PACKAGE_FORM = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(\/[A-Za-z0-9._~+-]+)*$/
const VANITY_CMD_FORBIDDEN = /\/cmd\/(testdata|vendor)$/
const VANITY_CMD_NAME_FORM = /^[A-Za-z0-9~+-][A-Za-z0-9._~+-]*$/
const LINK_SLOGAN_FORBIDDEN_WS = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/

const VERSION_KEYS = ['schema', 'type', 'kind', 'project', 'repository', 'repository_id', 'tag', 'sha', 'milestone', 'published_at', 'slogan', 'description', 'links', 'thumb', 'written_by', 'neighbors']
const PROJECT_KEYS = ['name', 'emoji', 'about', 'url', 'kind']
const LINKS_KEYS = ['release', 'notes', 'page']
const INSTALL_REF_KEYS = ['type', 'showcase', 'name', 'tag', 'since', 'platforms']
const BREW_REF_KEYS = ['type', 'showcase', 'name', 'tag', 'package', 'service']
const VANITY_REF_KEYS = ['type', 'showcase', 'name', 'tag', 'module', 'main_packages']
const SKILLS_REF_KEYS = ['type', 'showcase', 'name', 'tag', 'skills']
const CHANGELOG_REF_KEYS = ['type', 'showcase', 'name', 'tag', 'notes', 'slogan']

const isChangelogLine = (s) =>
  typeof s === 'string' && s.length > 0 && ASCII_WS_START.test(s) && ASCII_WS_END.test(s) && !LINE_FORBIDDEN.test(s) && !ASCII_WS_DOUBLE.test(s)

const isChangelogSlogan = (s) => isChangelogLine(s) && [...s].length <= 48 && !/[^.]\.$/u.test(s)

const isChangelogLinkSlogan = (s) => isChangelogSlogan(s) && !LINK_SLOGAN_FORBIDDEN_WS.test(s) && s !== '.'

const isSortedUnique = (arr) => {
  for (let i = 1; i < arr.length; i++) {
    if (!(arr[i - 1] < arr[i])) return false
  }
  return true
}

const isRefTag = (v) => v === null || (typeof v === 'string' && REF_TAG_FORM.test(v))

function validateNeighbor(n, prefix, errors) {
  switch (n.type) {
    case 'install':
      checkExactKeys(n, INSTALL_REF_KEYS, prefix, errors)
      if (typeof n.showcase !== 'string' || !REPO_FORM.test(n.showcase)) errors.push(`${prefix}showcase: must match #Repository`)
      if (typeof n.name !== 'string' || !NAME.test(n.name) || n.name.length > 64) errors.push(`${prefix}name: must match #InstallName`)
      if (!isRefTag(n.tag)) errors.push(`${prefix}tag: must be non-whitespace string or null`)
      if (n.since !== null && (typeof n.since !== 'string' || !STABLE.test(n.since))) errors.push(`${prefix}since: must be #InstallTag or null`)
      if (!Array.isArray(n.platforms) || n.platforms.length < 1 || !n.platforms.every((p) => typeof p === 'string' && PLATFORM_FORM.test(p)) || !isSortedUnique(n.platforms)) {
        errors.push(`${prefix}platforms: must match #InstallPlatforms`)
      }
      return
    case 'brew':
      checkExactKeys(n, BREW_REF_KEYS, prefix, errors)
      if (typeof n.showcase !== 'string' || !REPO_FORM.test(n.showcase)) errors.push(`${prefix}showcase: must match #Repository`)
      if (typeof n.name !== 'string' || !NAME.test(n.name) || n.name.length > 100) errors.push(`${prefix}name: must match #BrewName`)
      if (!isRefTag(n.tag)) errors.push(`${prefix}tag: must be non-whitespace string or null`)
      if (n.package !== 'formula' && n.package !== 'cask') errors.push(`${prefix}package: must match #BrewPackage`)
      if (typeof n.service !== 'boolean') errors.push(`${prefix}service: must be boolean`)
      return
    case 'vanity': {
      checkExactKeys(n, VANITY_REF_KEYS, prefix, errors)
      if (typeof n.showcase !== 'string' || !REPO_FORM.test(n.showcase)) errors.push(`${prefix}showcase: must match #Repository`)
      if (typeof n.name !== 'string' || !VANITY_NAME_FORM.test(n.name) || n.name.length > 64) errors.push(`${prefix}name: must match #VanityName`)
      if (!isRefTag(n.tag)) errors.push(`${prefix}tag: must be non-whitespace string or null`)
      const moduleOk = typeof n.module === 'string' && VANITY_MODULE_FORM.test(n.module)
      if (!moduleOk) errors.push(`${prefix}module: must match #VanityModule`)
      if (!Array.isArray(n.main_packages)) {
        errors.push(`${prefix}main_packages: expected an array`)
      } else {
        const allValid = n.main_packages.every((p) => {
          if (typeof p !== 'string' || !VANITY_PACKAGE_FORM.test(p) || VANITY_CMD_FORBIDDEN.test(p)) return false
          if (!moduleOk) return true
          return p === n.module || (p.startsWith(`${n.module}/cmd/`) && VANITY_CMD_NAME_FORM.test(p.slice(n.module.length + 5)))
        })
        if (!allValid || !isSortedUnique(n.main_packages)) errors.push(`${prefix}main_packages: must match #VanityMainPackages for module`)
      }
      return
    }
    case 'skills':
      checkExactKeys(n, SKILLS_REF_KEYS, prefix, errors)
      if (typeof n.showcase !== 'string' || !REPO_FORM.test(n.showcase)) errors.push(`${prefix}showcase: must match #Repository`)
      if (typeof n.name !== 'string' || !NAME.test(n.name) || n.name.length > 64) errors.push(`${prefix}name: must match #SkillName`)
      if (!isRefTag(n.tag)) errors.push(`${prefix}tag: must be non-whitespace string or null`)
      if (!Array.isArray(n.skills) || n.skills.length < 1 || !n.skills.every((s) => typeof s === 'string' && NAME.test(s) && s.length <= 64)) {
        errors.push(`${prefix}skills: must be a non-empty list of #SkillName`)
      }
      return
    case 'changelog':
      checkExactKeys(n, CHANGELOG_REF_KEYS, prefix, errors)
      if (typeof n.showcase !== 'string' || !REPO_FORM.test(n.showcase)) errors.push(`${prefix}showcase: must match #Repository`)
      if (typeof n.name !== 'string' || !NAME.test(n.name)) errors.push(`${prefix}name: must match #ChangelogName`)
      if (!isRefTag(n.tag)) errors.push(`${prefix}tag: must be non-whitespace string or null`)
      if (n.notes !== null && !isSchemaURL(n.notes)) errors.push(`${prefix}notes: must be #URL or null`)
      if (n.slogan !== null && !isChangelogLinkSlogan(n.slogan)) errors.push(`${prefix}slogan: must be #ChangelogLinkSlogan or null`)
      return
    default:
      errors.push(`${prefix}type: invalid neighbor type ${JSON.stringify(n.type)}`)
  }
}

const isEmoji = (s) => {
  if (typeof s !== 'string') return false
  const len = [...s].length
  return len >= 1 && len <= 8 && !EMOJI_FORBIDDEN.test(s)
}

const isValidTime = (s) => {
  if (typeof s !== 'string' || !TIME_FORM.test(s)) return false
  const d = new Date(s)
  return !Number.isNaN(d.getTime()) && d.toISOString().replace('.000Z', 'Z') === s
}

const isSchemaURL = (s) => typeof s === 'string' && URL_FORM.test(s)

function checkExactKeys(obj, required, prefix, errors) {
  const keys = Object.keys(obj)
  for (const k of required) {
    if (!Object.hasOwn(obj, k)) errors.push(`${prefix}${k}: field is required`)
  }
  const allowed = new Set(required)
  for (const k of keys) {
    if (!allowed.has(k)) errors.push(`${prefix}${k}: field not allowed`)
  }
}

// validateChangelogVersion checks a record against #ChangelogVersion of
// schema/hugs/changelog.cue and core.cue in pure JavaScript (zero network,
// zero cue subprocess). Returns an array of error strings (empty when valid).
export function validateChangelogVersion(record) {
  const errors = []
  if (!isPlainObject(record)) return ['record: expected an object']
  checkExactKeys(record, VERSION_KEYS, '', errors)

  if (record.schema !== CONTRACT) errors.push(`schema: conflicting value ${JSON.stringify(record.schema)} (expected ${CONTRACT})`)
  if (record.type !== TYPE) errors.push(`type: conflicting value ${JSON.stringify(record.type)} (expected "${TYPE}")`)
  const validKind = ['release', 'milestone', 'revival'].includes(record.kind)
  if (!validKind) errors.push(`kind: invalid value ${JSON.stringify(record.kind)}`)

  if (!isPlainObject(record.project)) {
    errors.push('project: expected an object')
  } else {
    checkExactKeys(record.project, PROJECT_KEYS, 'project.', errors)
    const p = record.project
    if (typeof p.name !== 'string' || !NAME.test(p.name)) errors.push('project.name: must match #ChangelogName')
    if (p.emoji !== null && !isEmoji(p.emoji)) errors.push('project.emoji: must be #Emoji or null')
    if (p.about !== null && !isChangelogLine(p.about)) errors.push('project.about: must be #ChangelogLine or null')
    if (p.url !== null && !isSchemaURL(p.url)) errors.push('project.url: must be #URL or null')
    if (p.kind !== null && (typeof p.kind !== 'string' || !NAME.test(p.kind))) errors.push('project.kind: must be #Kind or null')
  }

  if (typeof record.repository !== 'string' || !REPO_FORM.test(record.repository)) errors.push('repository: must match #Repository')
  if (typeof record.repository_id !== 'number' || !Number.isSafeInteger(record.repository_id) || record.repository_id <= 0) {
    errors.push('repository_id: must be a positive safe integer')
  }
  if (record.tag !== null && (typeof record.tag !== 'string' || !STABLE.test(record.tag))) errors.push('tag: must be #ChangelogTag or null')
  if (record.sha !== null && (typeof record.sha !== 'string' || !SHA_FORM.test(record.sha))) errors.push('sha: must be #SHA or null')
  if (record.milestone !== null && (typeof record.milestone !== 'string' || !NAME.test(record.milestone) || record.milestone === 'revived')) {
    errors.push('milestone: must be #ChangelogName (not "revived") or null')
  }
  const timeOk = isValidTime(record.published_at)
  if (!timeOk) errors.push('published_at: must be #Time')

  if (!isChangelogSlogan(record.slogan)) {
    errors.push('slogan: must be #ChangelogSlogan')
  }
  if (record.description !== null && (!isChangelogLine(record.description) || [...record.description].length > 400)) {
    errors.push('description: must be #ChangelogLine of at most 400 runes or null')
  }

  if (!isPlainObject(record.links)) {
    errors.push('links: expected an object')
  } else {
    checkExactKeys(record.links, LINKS_KEYS, 'links.', errors)
    for (const k of LINKS_KEYS) {
      if (record.links[k] !== null && !isSchemaURL(record.links[k])) errors.push(`links.${k}: must be #URL or null`)
    }
  }

  if (record.written_by !== 'manual' && (typeof record.written_by !== 'string' || !WRITTEN_BY_FORM.test(record.written_by))) {
    errors.push('written_by: must match #WrittenBy')
  }

  if (!Array.isArray(record.neighbors)) {
    errors.push('neighbors: expected an array')
  } else {
    const seen = new Set()
    for (let i = 0; i < record.neighbors.length; i++) {
      const n = record.neighbors[i]
      if (!isPlainObject(n)) {
        errors.push(`neighbors.${i}: expected an object`)
        continue
      }
      validateNeighbor(n, `neighbors.${i}.`, errors)
      if (typeof n.type === 'string' && typeof n.showcase === 'string') {
        const pair = `${n.type} ${n.showcase}`
        if (seen.has(pair)) errors.push(`neighbors.${i}: duplicate showcase ${pair}`)
        seen.add(pair)
      }
    }
  }

  if (validKind) {
    let key = null
    if (record.kind === 'release') {
      if (typeof record.tag !== 'string') errors.push('tag: required for release')
      if (typeof record.sha !== 'string') errors.push('sha: required for release')
      if (record.milestone !== null) errors.push('milestone: must be null for release')
      if (isPlainObject(record.links)) {
        const wantRelease = `https://github.com/${record.repository}/releases/tag/${record.tag}`
        if (record.links.release !== wantRelease) errors.push(`links.release: must be ${wantRelease}`)
        if (record.links.page !== null) errors.push('links.page: must be null for release')
      }
      if (typeof record.tag === 'string') key = record.tag
    } else if (record.kind === 'milestone') {
      if (record.tag !== null) errors.push('tag: must be null for milestone')
      if (record.sha !== null) errors.push('sha: must be null for milestone')
      if (typeof record.milestone !== 'string') errors.push('milestone: required for milestone')
      if (isPlainObject(record.links)) {
        if (record.links.release !== null) errors.push('links.release: must be null for milestone')
        if (record.links.notes !== null) errors.push('links.notes: must be null for milestone')
      }
      if (typeof record.milestone === 'string') key = record.milestone
    } else if (record.kind === 'revival') {
      if (record.tag !== null) errors.push('tag: must be null for revival')
      if (record.sha !== null) errors.push('sha: must be null for revival')
      if (record.milestone !== null) errors.push('milestone: must be null for revival')
      if (isPlainObject(record.links)) {
        if (record.links.release !== null) errors.push('links.release: must be null for revival')
        if (record.links.notes !== null) errors.push('links.notes: must be null for revival')
      }
      key = 'revived'
    }
    if (timeOk && key !== null) {
      const wantThumb = `${record.published_at.slice(0, 10)}-${key}.png`
      if (record.thumb !== null && record.thumb !== wantThumb) {
        errors.push(`thumb: must be ${wantThumb} or null`)
      }
    } else if (record.thumb !== null && typeof record.thumb !== 'string') {
      errors.push('thumb: must be a string or null')
    }
  }

  return errors
}
