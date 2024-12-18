// Publishes the announcement of a release: one record
// changelog/<date>-<project>-<tag>/index.json, with thumb.png next to it, in
// one GitHub-signed commit on main of the changelog repository. The record is
// built from the project at the tag and checked against schema/changelog.cue
// before anything is written. No clone, no branch. See README.md.

import { placeProblems } from './check.mjs'
import { ensureCue } from './cue.mjs'
import { RefusedError, UsageError } from './errors.mjs'
import { admitted } from './gate.mjs'
import { client, encodePath } from './github.mjs'
import { cardOf, checkPicture, readNote } from './note.mjs'
import {
  canonical, dayOf, kindOf, matchesKey, NAME, PICTURE_FILE, plainURL, PRERELEASE, RECORD_FILE, recordDir, releaseRecord, ROOT, STABLE, toSecond,
} from './record.mjs'
import { vet } from './schema.mjs'

export const ATTEMPTS = 5
export const KINDS = ['cli', 'app', 'action', 'service', 'library', 'research', 'catalog', 'template', 'site']
export const REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const refuse = (message) => {
  throw new RefusedError(message)
}
const backoff = (attempt) => 1000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 500)
const isStale = (err) => (err.graphql || []).some((e) => e.type === 'STALE_DATA' || /expected branch to point to/i.test(e.message || ''))

const CREATE_COMMIT = `
mutation ($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) {
    commit { oid url }
  }
}`

// --- files of a repository ---------------------------------------------------------

const DIRECTORY = Symbol('not a file')

// fileAt reads a file of a repository at a ref: its bytes, null when there is
// none, DIRECTORY for anything else. Above 1 MB the contents API returns no
// content: the blob API reads it by its sha.
async function fileAt(rest, repository, path, ref) {
  const res = await rest('GET', `/repos/${encodePath(repository)}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`)
  if (!res) return null
  if (Array.isArray(res) || res.type !== 'file') return DIRECTORY
  let content = res.content
  let encoding = res.encoding
  if (encoding !== 'base64') {
    const blob = await rest('GET', `/repos/${encodePath(repository)}/git/blobs/${res.sha}`)
    if (!blob) refuse(`${repository}: blob ${res.sha} of ${path} not found`)
    content = blob.content
    encoding = blob.encoding
  }
  return Buffer.from(content, encoding === 'utf-8' ? 'utf8' : 'base64')
}

// --- the source: the caller's release ----------------------------------------------

// sourceRelease checks the tag and the release as skills-action does: the tag
// is annotated, signed and verified by GitHub, the release is published and
// stable. Returns { sha, publishedAt }.
export async function sourceRelease(rest, { repository, tag, sha }) {
  const ref = await rest('GET', `/repos/${encodePath(repository)}/git/ref/tags/${encodePath(tag)}`)
  if (!ref) refuse(`${repository}: no tag ${tag}`)
  if (ref.object.type !== 'tag') refuse(`${repository} ${tag}: a lightweight tag; release tags must be annotated and signed`)
  const obj = await rest('GET', `/repos/${encodePath(repository)}/git/tags/${ref.object.sha}`)
  if (!obj) refuse(`${repository} ${tag}: the tag object ${ref.object.sha} not found`)
  // the signature covers the tag object: its own name must be the tag
  if (obj.tag !== tag) refuse(`${repository} ${tag}: the ref points at the tag object of ${obj.tag}`)
  if (obj.object?.type !== 'commit') refuse(`${repository} ${tag}: the tag must point at a commit`)
  if (!obj.verification?.verified) refuse(`${repository} ${tag}: the tag signature is not verified (${obj.verification?.reason || 'unsigned'}); release tags must be signed`)
  const commit = obj.object.sha
  if (sha && sha !== commit) refuse(`${repository} ${tag} points at ${commit}, but the workflow runs on ${sha}`)
  const release = await rest('GET', `/repos/${encodePath(repository)}/releases/tags/${encodePath(tag)}`)
  if (!release) refuse(`${repository}: no published release ${tag}; run the changelog job after the release is published`)
  if (release.draft) refuse(`${repository} ${tag}: the release is a draft; publish it first`)
  if (release.prerelease) return { skip: `${repository} ${tag} is a prerelease on GitHub: only stable releases are announced` }
  if (!release.published_at) refuse(`${repository} ${tag}: the release has no publication time`)
  return { sha: commit, publishedAt: toSecond(release.published_at) }
}

// --- the changelog repository --------------------------------------------------------

async function headOf(rest, catalog) {
  const ref = await rest('GET', `/repos/${catalog}/git/ref/heads/main`)
  if (!ref) refuse(`${catalog}: no main branch, or the token can't read it`)
  return ref.object.sha
}

// recordDirs lists the directories under changelog/ at a commit.
async function recordDirs(rest, catalog, head) {
  const commit = await rest('GET', `/repos/${catalog}/git/commits/${head}`)
  if (!commit) refuse(`${catalog}: commit ${head} not found`)
  const tree = await rest('GET', `/repos/${catalog}/git/trees/${commit.tree.sha}`)
  const root = (tree?.tree ?? []).find((e) => e.path === ROOT)
  if (!root) return []
  if (root.type !== 'tree') refuse(`${catalog}: ${ROOT} is not a directory; the owner has to look at it`)
  const dirs = await rest('GET', `/repos/${catalog}/git/trees/${root.sha}`)
  if (dirs?.truncated) refuse(`${catalog}: ${ROOT}/ is too large to list; the owner has to look at it`)
  return (dirs?.tree ?? []).filter((e) => e.type === 'tree').map((e) => e.path)
}

// readRecord reads and parses changelog/<dir>/index.json at a commit: the
// bytes and the record, or a null record when it is missing or not JSON.
async function readRecord(rest, catalog, dir, head) {
  const bytes = await fileAt(rest, catalog, `${ROOT}/${dir}/${RECORD_FILE}`, head)
  if (!bytes || bytes === DIRECTORY) return { bytes: null, record: null }
  try {
    return { bytes, record: JSON.parse(bytes.toString('utf8')) }
  } catch {
    return { bytes, record: null }
  }
}

// named tells whether a directory may hold a record of the project,
// <day>-<project>-<key>: a longer name ("reminders-web") matches too, so the
// record itself decides.
const named = (dir, project) => /^\d{4}-\d{2}-\d{2}-/.test(dir) && dir.slice(11).startsWith(`${project}-`)

// nameHolder finds the repository that holds a project's name in the
// changelog repository: the repository_id of the first record, of any type and
// by any publisher, whose project.name is the project; null when none has it.
// It reads only the directories named for the project. Some of them are
// another project's ("reminders-web" for "reminders"), so a failed read
// refuses with a fixed message: the path of a record of a private changelog
// repository never reaches the public log.
async function nameHolder(rest, catalog, head, dirs, project) {
  for (const dir of dirs.filter((d) => named(d, project))) {
    let record
    try {
      ;({ record } = await readRecord(rest, catalog, dir, head))
    } catch (err) {
      refuse(`${catalog}: the records of the name ${project} could not be read (${Number(err?.status) || 'no response'}); run the job again`)
    }
    if (record?.project?.name === project) return record.repository_id
  }
  return null
}

// --- publish ------------------------------------------------------------------------

// cardFrom reads the card of a project from its repository on GitHub: what
// the schema would refuse is left out with a warning, never refused.
export function cardFrom(repo, caller, warn) {
  const card = cardOf(repo.description)
  if (card.unreadable) warn(`${caller}: the description on GitHub holds a control character; the card goes without it`)
  else if (card.dropped) warn(`${caller}: the emoji ${card.dropped} of the description is not one the schema takes; the card goes without one`)
  else if (!card.emoji) warn(`${caller}: the description on GitHub does not start with an emoji; the card goes without one`)
  const homepage = repo.homepage || ''
  if (homepage && !plainURL(homepage)) warn(`${caller}: the website ${JSON.stringify(homepage)} is not a plain https URL with a host; the card goes without one`)
  return { emoji: card.emoji, about: card.about, url: plainURL(homepage) ? homepage : null }
}

// build reads everything a record needs from the project at its tag and
// returns { record, bytes, thumb } or { skip }.
export async function build(opts, deps = {}) {
  const warn = deps.warn || console.log
  const src = deps.sourceClient || client(opts.githubToken)
  const { callerRepository: caller, sourceTag: tag } = opts
  const at = `${caller} ${tag}`
  const repo = await src.rest('GET', `/repos/${encodePath(caller)}`)
  if (!repo) refuse(`${caller}: the repository is not readable with the github-token`)
  if (opts.repositoryId && Number(opts.repositoryId) !== repo.id) {
    refuse(`${caller} has id ${repo.id}, but the workflow runs in repository ${opts.repositoryId}`)
  }
  const released = await sourceRelease(src.rest, { repository: caller, tag, sha: opts.sourceSha })
  if (released.skip) return released

  const notePath = opts.note.replaceAll('{tag}', tag)
  // everything is read at the verified commit, not at the tag: a tag that
  // moves after the check cannot mix two releases in one record
  const note = await fileAt(src.rest, caller, notePath, released.sha)
  if (note === null) refuse(`${at}: no release note ${notePath}; set the note input to where the project keeps it`)
  if (note === DIRECTORY) refuse(`${at}: ${notePath} is not a file`)
  const { slogan, description } = readNote(note.toString('utf8'), { tag, at: `${at} ${notePath}` })

  let thumb = null
  if (opts.thumb) {
    const bytes = await fileAt(src.rest, caller, opts.thumb, released.sha)
    if (bytes === null) warn(`${at}: no ${opts.thumb}; the announcement goes without a picture`)
    else if (bytes === DIRECTORY) warn(`${at}: ${opts.thumb} is not a file; the announcement goes without a picture`)
    else {
      const problems = checkPicture(bytes)
      if (problems.length) warn(`${at}: ${opts.thumb}: ${problems.join('; ')}; the announcement goes without a picture`)
      else thumb = bytes
    }
  }

  const { emoji, about, url } = cardFrom(repo, caller, warn)
  const notesUrl = opts.notesUrl ? opts.notesUrl.replaceAll('{tag}', tag) : null
  if (notesUrl && !plainURL(notesUrl)) throw new UsageError(`notes-url ${notesUrl} is not a plain https URL with a host`)

  const record = releaseRecord({
    project: opts.project,
    emoji,
    about,
    kind: opts.kind || kindOf(caller.split('/')[1]),
    url,
    repository: repo.full_name || caller,
    repositoryId: repo.id,
    tag,
    sha: released.sha,
    publishedAt: released.publishedAt,
    slogan,
    description,
    notesUrl,
    thumb: Boolean(thumb),
    publisher: opts.publisher,
  })
  return { record, bytes: Buffer.from(canonical(record)), thumb }
}

// publish runs one publication. opts: token, githubToken, catalog, project,
// sourceTag, sourceSha, callerRepository, repositoryId, note, thumb, kind,
// notesUrl, publisher, dryRun. deps replace the API clients, cue, logging and
// waiting in tests.
export async function publish(opts, deps = {}) {
  const log = deps.log || console.log
  const esc = (m) => String(m).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
  const notice = deps.notice || ((m) => log(`::notice::${esc(m)}`))
  const warn = deps.warn || ((m) => log(`::warning::${esc(m)}`))
  const wait = deps.wait || sleep
  const { catalog, callerRepository: caller, sourceTag: tag } = opts
  if (!REPOSITORY.test(caller || '')) throw new UsageError(`the caller repository ${caller} is not owner/name`)
  if (!REPOSITORY.test(catalog || '')) throw new UsageError(`catalog-repository ${catalog} is not owner/name`)
  const project = opts.project || caller.split('/')[1].toLowerCase()
  if (!NAME.test(project)) throw new UsageError(`project ${project} is not kebab-case; set the project input`)
  const base = { project, path: '', commit: '' }
  const done = (decision, fields) => {
    log(`decision: ${decision}${opts.dryRun ? ' (dry run, nothing written)' : ''}`)
    return { ...base, decision, changed: false, ...fields }
  }

  if (PRERELEASE.test(tag || '')) {
    notice(`${tag} is a prerelease: only stable releases are announced`)
    return done('skip')
  }
  if (!STABLE.test(tag || '')) throw new UsageError(`tag ${tag}: release tags look like vX.Y.Z`)
  if (opts.kind && !KINDS.includes(opts.kind)) throw new UsageError(`kind ${opts.kind} is not one of ${KINDS.join(', ')}`)

  // the changelog repository may be private: its client keeps response
  // bodies out of errors, which reach the public log
  const cat = deps.catalogClient || client(opts.token, { opaque: true })
  const src = deps.sourceClient || client(opts.githubToken)
  const built = await build({ ...opts, project }, { ...deps, sourceClient: src, warn })
  if (built.skip) {
    notice(built.skip)
    return done('skip')
  }
  const { record, bytes, thumb } = built

  // the record against the schema and the rules of check, before anything is
  // written: what the changelog repository checks, the action checks first
  const name = recordDir(dayOf(record.published_at), project, tag).slice(ROOT.length + 1)
  const placed = placeProblems(name, record, thumb ? [RECORD_FILE, PICTURE_FILE] : [RECORD_FILE], thumb)
  if (placed.length) refuse(`the record does not pass the check of a changelog repository: ${placed.join('; ')}`)
  const cue = deps.cue || (await ensureCue())
  const problems = (deps.vet || vet)(cue, bytes.toString('utf8'), '#Release')
  if (problems.length) refuse(`the record does not pass schema/changelog.cue:\n${problems.join('\n')}`)

  const dir = `${ROOT}/${name}`
  const recordPath = `${dir}/${RECORD_FILE}`
  log(`${caller} ${tag} → ${catalog} ${recordPath}:\n${bytes.toString('utf8').trimEnd()}`)
  if (thumb) log(`${dir}/${PICTURE_FILE}: ${thumb.length} bytes`)

  // every attempt decides again at the head the commit goes on: the gate,
  // the holder of the name, the record of the tag
  for (let attempt = 1; ; attempt++) {
    const head = await headOf(cat.rest, catalog)

    const gate = await admitted({ rest: cat.rest, catalog, project, repository: caller, repositoryId: record.repository_id })
    if (gate.status !== 'admitted') refuse(gate.reason)
    log(`${catalog} admits ${project} from ${caller}`)

    const dirs = await recordDirs(cat.rest, catalog, head)
    const holder = await nameHolder(cat.rest, catalog, head, dirs, project)
    if (holder !== null && holder !== record.repository_id) {
      refuse(`${catalog} holds records of ${project} from another repository, not ${caller}; a name in a changelog belongs to one repository for good: set the project input to another name`)
    }

    const same = dirs.filter((d) => matchesKey(d, project, tag))
    if (same.length > 1) refuse(`${catalog} holds ${same.length} records of ${project} ${tag}; the owner has to look at it`)
    if (same.length === 1) {
      const path = `${ROOT}/${same[0]}/${RECORD_FILE}`
      const { bytes: current, record: held } = await readRecord(cat.rest, catalog, same[0], head)
      if (!held || !Number.isSafeInteger(held.repository_id) || typeof held.sha !== 'string') {
        refuse(`${catalog}: ${ROOT}/${same[0]} has no readable ${RECORD_FILE}; the owner has to look at it`)
      }
      if (held.repository_id !== record.repository_id || held.sha !== record.sha) {
        refuse(`${catalog} already announces ${project} ${tag} in ${ROOT}/${same[0]}, from another release; the record is frozen, the owner edits it by hand`)
      }
      if (!current.equals(bytes)) warn(`${path} differs from this run's record; it stays as it is`)
      notice(`${catalog} already announces ${project} ${tag}`)
      return done('unchanged', { path, commit: head })
    }
    if (opts.dryRun) return done('publish', { path: recordPath })

    const additions = [{ path: recordPath, contents: bytes.toString('base64') }]
    if (thumb) additions.push({ path: `${dir}/${PICTURE_FILE}`, contents: thumb.toString('base64') })
    let created
    try {
      const data = await cat.graphql(CREATE_COMMIT, {
        input: {
          branch: { repositoryNameWithOwner: catalog, branchName: 'main' },
          message: {
            headline: `chore(changelog): announce ${project} ${tag}`,
            body: [record.slogan, '', `Source: ${record.repository}@${record.sha}`, `Publisher: ${opts.publisher}`].join('\n'),
          },
          expectedHeadOid: head,
          fileChanges: { additions },
        },
      })
      created = data.createCommitOnBranch.commit
    } catch (err) {
      if (!isStale(err)) throw err
      if (attempt >= ATTEMPTS) refuse(`main of ${catalog} kept moving; ${ATTEMPTS} attempts failed, run it again`)
      log(`main moved while publishing (attempt ${attempt}); retrying`)
      await wait(backoff(attempt))
      continue
    }
    log(`published ${recordPath} in ${created.oid}`)
    return done('publish', { changed: true, path: recordPath, commit: created.oid })
  }
}
