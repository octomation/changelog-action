// The check of a project before its release exists (command: check): the note
// and the picture from the workspace, the card from the repository on GitHub,
// and the record a release would get from them, through the same rules and
// schema as publish. It needs no token of a changelog repository and no
// published release. What it cannot check, publish does: the time of the
// release, the signature of the tag, the admission by the gate.

import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { placeOf, placeProblems } from './check.mjs'
import { ensureCue } from './cue.mjs'
import { RefusedError, UsageError } from './errors.mjs'
import { client, encodePath } from './github.mjs'
import { checkPicture, readNote } from './note.mjs'
import { cardFrom, KINDS, REPOSITORY } from './publish.mjs'
import { canonical, kindOf, NAME, plainURL, recordPath, releaseRecord, STABLE, toSecond } from './record.mjs'
import { VERSION_DEFINITION, vet } from './schema.mjs'

const refuse = (message) => {
  throw new RefusedError(message)
}

// readFile reads a file of the workspace: its bytes, or null when there is none.
function readFile(path) {
  try {
    return readFileSync(path)
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'EISDIR') return null
    throw err
  }
}

// prepare checks a release before it exists and returns { title, body,
// bodyFile, path, project, record }: title and body are the heading and what
// follows it, for the GitHub release; bodyFile holds the body. opts:
// workspace, sourceTag, sourceSha, callerRepository, repositoryId, project,
// note, thumb, kind, notesUrl, githubToken, writtenBy, bodyFile. The record
// has no neighbours: the links of a release exist only after it.
export async function prepare(opts, deps = {}) {
  const log = deps.log || console.log
  const warn = deps.warn || ((m) => log(`::warning::${m}`))
  const { callerRepository: caller, sourceTag: tag } = opts
  if (!REPOSITORY.test(caller || '')) throw new UsageError(`the caller repository ${caller} is not owner/name`)
  if (!STABLE.test(tag || '')) throw new UsageError(`tag ${tag}: check takes a stable release tag, vX.Y.Z`)
  const project = opts.project || caller.split('/')[1].toLowerCase()
  if (!NAME.test(project)) throw new UsageError(`project ${project} is not kebab-case; set the project input`)
  if (opts.kind && !KINDS.includes(opts.kind)) throw new UsageError(`kind ${opts.kind} is not one of ${KINDS.join(', ')}`)
  const notesUrl = opts.notesUrl ? opts.notesUrl.replaceAll('{tag}', tag) : null
  if (notesUrl && !plainURL(notesUrl)) throw new UsageError(`notes-url ${notesUrl} is not a plain https URL with a host`)
  const workspace = opts.workspace || '.'

  const notePath = opts.note.replaceAll('{tag}', tag)
  const text = readFile(resolve(workspace, notePath))
  if (text === null) refuse(`${notePath}: no release note for ${tag}`)
  const note = readNote(text.toString('utf8'), { tag, at: notePath })

  // a picture the action would leave out at the release fails here: the
  // project fixes it before the tag
  let thumb = null
  if (opts.thumb) {
    thumb = readFile(resolve(workspace, opts.thumb))
    if (thumb === null) refuse(`${opts.thumb}: no picture; set the thumb input to where the project keeps it, or to empty for none`)
    const problems = checkPicture(thumb)
    if (problems.length) refuse(`${opts.thumb}: ${problems.join('; ')}`)
  }

  // the card as the release would take it: from the repository on GitHub
  const src = deps.sourceClient || client(opts.githubToken)
  const repo = await src.rest('GET', `/repos/${encodePath(caller)}`)
  if (!repo) refuse(`${caller}: the repository is not readable with the github-token`)
  if (opts.repositoryId && Number(opts.repositoryId) !== repo.id) refuse(`${caller} has id ${repo.id}, but the workflow runs in repository ${opts.repositoryId}`)
  const { emoji, about, url } = cardFrom(repo, caller, warn)

  // what only the release knows stands in with a value the schema takes
  const sha = /^[0-9a-f]{40}$/.test(opts.sourceSha || '') ? opts.sourceSha : '0'.repeat(40)
  const record = releaseRecord({
    project,
    emoji,
    about,
    kind: opts.kind || kindOf(caller.split('/')[1]),
    url,
    repository: repo.full_name || caller,
    repositoryId: repo.id,
    tag,
    sha,
    publishedAt: toSecond(deps.now ? deps.now() : new Date()),
    slogan: note.slogan,
    description: note.description,
    notesUrl,
    thumb: Boolean(thumb),
    writtenBy: opts.writtenBy,
    neighbors: [],
  })
  const bytes = canonical(record)
  const { stem } = placeOf(record)
  const placed = placeProblems(project, stem, record, thumb)
  if (placed.length) refuse(`the record of ${tag} would not pass the check of a changelog repository: ${placed.join('; ')}`)
  const cue = deps.cue || (await ensureCue())
  const errors = (deps.vet || vet)(cue, bytes, VERSION_DEFINITION)
  if (errors.length) refuse(`the record of ${tag} would not pass ${VERSION_DEFINITION} of schema/hugs/:\n${errors.join('\n')}`)
  log(`${caller} ${tag}: the record its release would get passes:\n${bytes.trimEnd()}`)

  const bodyFile = opts.bodyFile || join(tmpdir(), `changelog-action-${project}-${tag}.md`)
  writeFileSync(bodyFile, note.body)
  return { title: note.title, body: note.body, bodyFile, path: recordPath(project, stem), project, record }
}
