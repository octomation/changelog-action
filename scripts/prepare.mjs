// The check of a project before its release exists (command: check): a pure,
// zero-network function of explicit local inputs. It reads repository metadata
// from event-file or repository-file, reads the release note and the picture
// from the workspace, builds the record a release would get, and validates it
// against the rules of a changelog repository and #ChangelogVersion in pure JS
// with zero network calls and zero subprocess downloads. What only publish can
// check stays in publish: the signed tag, the published release, PUB_CHANGELOG
// admission and ownership.yml.

import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { annotation, TITLE } from './attention.mjs'
import { placeOf, placeProblems } from './check.mjs'
import { RefusedError, UsageError } from './errors.mjs'
import { checkRepositoryIdentity, EventInputError, loadRepository, validateRepository } from './event.mjs'
import { checkPicture, readNote } from './note.mjs'
import { cardFrom, KINDS, kindFrom, REPOSITORY } from './publish.mjs'
import { canonical, NAME, plainURL, recordPath, releaseRecord, STABLE, toSecond, validateChangelogVersion } from './record.mjs'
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

// prepare checks a release before it exists with zero network calls and
// returns { title, body, bodyFile, path, project, record }: title and body
// are the heading and what follows it, for the GitHub release; bodyFile holds
// the body. opts: workspace, sourceTag, sourceSha, eventFile / repositoryFile
// (mutually exclusive, or pre-parsed repo for tests), allowStdin, stdin,
// callerRepository (optional identity cross-check), repositoryId (optional
// identity cross-check), project, note, thumb, kind, notesUrl, writtenBy,
// bodyFile. The record has no neighbours: the links of a release exist only
// after it.
export async function prepare(opts, deps = {}) {
  const log = deps.log || console.log
  const warn = deps.warn || ((m) => log(annotation('warning', m, TITLE)))
  const { sourceTag: tag } = opts
  if (opts.catalog) throw new UsageError('check does not take catalog-repository; check makes no network calls and reads no changelog repository')
  if (opts.callerRepository && !REPOSITORY.test(opts.callerRepository)) {
    throw new UsageError(`the caller repository ${opts.callerRepository} is not owner/name`)
  }
  if (!STABLE.test(tag || '')) throw new UsageError(`tag ${tag}: check takes a stable release tag, vX.Y.Z`)
  if (opts.kind && !KINDS.includes(opts.kind)) throw new UsageError(`kind ${opts.kind} is not one of ${KINDS.join(', ')}`)
  const notesUrl = opts.notesUrl ? opts.notesUrl.replaceAll('{tag}', tag) : null
  if (notesUrl && !plainURL(notesUrl)) throw new UsageError(`notes-url ${notesUrl} is not a plain https URL with a host`)
  const workspace = opts.workspace || '.'

  let repo
  try {
    if (opts.repo !== undefined) {
      if (opts.eventFile || opts.repositoryFile) {
        throw new UsageError('repo cannot be combined with event-file or repository-file')
      }
      repo = validateRepository(opts.repo, 'repository')
    } else {
      repo = loadRepository({
        eventFile: opts.eventFile,
        repositoryFile: opts.repositoryFile,
        cwd: workspace,
        allowStdin: opts.allowStdin === true,
        stdin: opts.stdin,
      })
    }
  } catch (err) {
    if (err instanceof EventInputError) throw new UsageError(err.message)
    throw err
  }

  const identityRefusals = checkRepositoryIdentity(repo, {
    repository: opts.callerRepository,
    repositoryId: opts.repositoryId,
  })
  if (identityRefusals.length) refuse(identityRefusals.join('; '))

  const caller = repo.full_name
  const project = opts.project || caller.split('/')[1].toLowerCase()
  if (!NAME.test(project)) throw new UsageError(`project ${project} is not kebab-case; set the project input`)

  const notePath = (opts.note || 'docs/content/changelog/{tag}.md').replaceAll('{tag}', tag)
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

  const { emoji, about, url } = cardFrom(repo, caller, warn)

  // what only the release knows stands in with a value the schema takes
  const sha = /^[0-9a-f]{40}$/.test(opts.sourceSha || '') ? opts.sourceSha : '0'.repeat(40)
  const record = releaseRecord({
    project,
    emoji,
    about,
    kind: kindFrom(repo, caller, opts.kind, warn),
    url,
    repository: caller,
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
  const schemaErrors = validateChangelogVersion(record)
  if (schemaErrors.length) refuse(`the record of ${tag} would not pass ${VERSION_DEFINITION} of schema/hugs/:\n${schemaErrors.join('\n')}`)
  if (deps.cue || deps.vet) {
    const errors = (deps.vet || vet)(deps.cue, bytes, VERSION_DEFINITION)
    if (errors.length) refuse(`the record of ${tag} would not pass ${VERSION_DEFINITION} of schema/hugs/:\n${errors.join('\n')}`)
  }
  log(`${caller} ${tag}: the record its release would get passes:\n${bytes.trimEnd()}`)

  const bodyFile = opts.bodyFile || join(tmpdir(), `changelog-action-${project}-${tag}.md`)
  writeFileSync(bodyFile, note.body)
  return { title: note.title, body: note.body, bodyFile, path: recordPath(project, stem), project, record }
}
