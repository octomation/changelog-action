// The link of the changelog for the hubs (command: link): the note of a
// release and its slogan, the thin form a hub's record keeps under
// neighbors.changelog. It reads the release note from the workspace, a
// checkout of the tag, and the repository's visibility from GitHub; it never
// reads a changelog repository or a hub. schema/changelog.cue (#Link) is its
// form; README.md, "The link for the hubs", its rules.
//
// The link is the record's own links.notes and slogan: url is notes-url with
// the tag, slogan the heading of the note. There is no link, and no file,
// when the tag is not a stable vX.Y.Z, the project gives no notes-url, the
// repository is not public, the tag has no published stable release on
// GitHub, or there is no note for the tag: what publish would not announce
// gets no link either.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { RefusedError, UsageError } from './errors.mjs'
import { client, encodePath } from './github.mjs'
import { MAX_SLOGAN, readNote } from './note.mjs'
import { REPOSITORY } from './publish.mjs'
import { plainURL, STABLE } from './record.mjs'

// HUB_SPACE is the white space a hub's line refuses on top of the record's
// own rules (#LinkSlogan): a slogan with one of them goes without the fact.
const HUB_SPACE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/u

// linkSlogan tells whether the slogan of a record passes #LinkSlogan, the
// line every hub takes: one trimmed line of at most 48 characters with
// single spaces, no white space but U+0020, no controls, no closing period
// but an ellipsis, and not a lone period.
export const linkSlogan = (s) =>
  typeof s === 'string' &&
  s !== '.' &&
  [...s].length <= MAX_SLOGAN &&
  /^\S/.test(s) &&
  /\S$/.test(s) &&
  !/\s{2}/.test(s) &&
  !/[\p{Cc}\u2028\u2029]/u.test(s) &&
  !/[^.]\.$/.test(s) &&
  !HUB_SPACE.test(s)

function readText(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'EISDIR') return null
    throw err
  }
}

// link returns { link, reason }: link is { url, slogan? } or null, reason
// says why there is none. opts: workspace, tag, callerRepository, note,
// notesUrl, githubToken.
export async function link(opts, deps = {}) {
  const log = deps.log || console.log
  const warn = deps.warn || ((m) => log(`::warning::${m}`))
  const { callerRepository: caller, tag } = opts
  if (!REPOSITORY.test(caller || '')) throw new UsageError(`the caller repository ${caller} is not owner/name`)
  if (!tag) throw new UsageError('link needs the tag')
  const none = (reason) => ({ link: null, reason })
  if (!STABLE.test(tag)) return none(`${tag} is not a stable release tag, vX.Y.Z`)
  if (!opts.notesUrl) return none('no notes-url: the project shows no release notes of its own')
  const url = opts.notesUrl.replaceAll('{tag}', tag)
  if (!plainURL(url)) throw new UsageError(`notes-url ${url} is not a plain https URL with a host`)

  const src = deps.sourceClient || client(opts.githubToken)
  const repo = await src.rest('GET', `/repos/${encodePath(caller)}`)
  if (!repo) throw new RefusedError(`${caller}: the repository is not readable with the github-token`)
  if (repo.private !== false || (repo.visibility && repo.visibility !== 'public')) return none(`${caller} is not public`)
  const release = await src.rest('GET', `/repos/${encodePath(caller)}/releases/tags/${encodePath(tag)}`)
  if (!release) return none(`${caller} has no published release ${tag}`)
  if (release.draft) return none(`${caller} ${tag}: the release is a draft`)
  if (release.prerelease) return none(`${caller} ${tag} is a prerelease on GitHub`)

  const notePath = opts.note.replaceAll('{tag}', tag)
  const text = readText(resolve(opts.workspace || '.', notePath))
  if (text === null) return none(`${notePath}: no release note for ${tag}`)
  const { slogan } = readNote(text, { tag, at: notePath })
  if (!linkSlogan(slogan)) {
    warn(`${notePath}: the slogan "${slogan}" is not one line every hub takes (#LinkSlogan); the link goes without it`)
    return { link: { url } }
  }
  return { link: { url, slogan } }
}
