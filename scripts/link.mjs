// The link of the changelog for the neighbours (command: link): what the
// changelog channel of a release tells the other channels of the same
// release, #ChangelogRef of schema/hugs/: the type, the changelog repository
// it publishes into, the name of the project there, the tag, the note of the
// release on the project's site and its slogan. It reads the release note
// from the workspace, a checkout of the tag, and the repository's visibility
// from GitHub; it never reads a changelog repository. It holds facts only:
// the pages of a changelog are Hugs' to make. README.md, "The link for the
// neighbours", has its rules.
//
// notes is notes-url with the tag, or null without notes-url; slogan is the
// heading of the note, or null when a neighbour's line would refuse it.
// There is no link, and no file, when the tag is not a stable vX.Y.Z, the
// repository is not public, the tag has no published stable release on
// GitHub, or there is no note for the tag: what publish would not announce
// gets no link either.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { annotation, TITLE } from './attention.mjs'
import { RefusedError, UsageError } from './errors.mjs'
import { client, encodePath } from './github.mjs'
import { MAX_SLOGAN, readNote } from './note.mjs'
import { REPOSITORY } from './publish.mjs'
import { NAME, plainURL, STABLE, TYPE } from './record.mjs'

// LINK_SPACE is the white space a link refuses on top of the record's own
// rules (#ChangelogLinkSlogan): a slogan with one of them goes as null.
const LINK_SPACE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/u

// linkSlogan tells whether the slogan of a record passes #ChangelogLinkSlogan,
// the line a neighbour takes: one trimmed line of at most 48 characters with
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
  !LINK_SPACE.test(s)

function readText(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'EISDIR') return null
    throw err
  }
}

// link returns { link, reason }: link is a #ChangelogRef or null, reason
// says why there is none. opts: workspace, tag, callerRepository, catalog,
// project, note, notesUrl, githubToken.
export async function link(opts, deps = {}) {
  const log = deps.log || console.log
  const warn = deps.warn || ((m) => log(annotation('warning', m, TITLE)))
  const { callerRepository: caller, catalog, tag } = opts
  if (!REPOSITORY.test(caller || '')) throw new UsageError(`the caller repository ${caller} is not owner/name`)
  if (!REPOSITORY.test(catalog || '')) throw new UsageError(`catalog-repository ${catalog} is not owner/name; link names the changelog repository the channel publishes into`)
  if (!tag) throw new UsageError('link needs the tag')
  const project = opts.project || caller.split('/')[1].toLowerCase()
  if (!NAME.test(project)) throw new UsageError(`project ${project} is not kebab-case; set the project input`)
  const none = (reason) => ({ link: null, reason })
  if (!STABLE.test(tag)) return none(`${tag} is not a stable release tag, vX.Y.Z`)
  const notes = opts.notesUrl ? opts.notesUrl.replaceAll('{tag}', tag) : null
  if (notes !== null && !plainURL(notes)) throw new UsageError(`notes-url ${notes} is not a plain https URL with a host`)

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
  let { slogan } = readNote(text, { tag, at: notePath })
  if (!linkSlogan(slogan)) {
    warn(`${notePath}: the slogan "${slogan}" is not one line a neighbour takes (#ChangelogLinkSlogan); the link goes without it`)
    slogan = null
  }
  return { link: { type: TYPE, showcase: catalog, name: project, tag, notes, slogan } }
}
