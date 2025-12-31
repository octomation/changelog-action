// Publishes the announcement of a release: one file
// history/<project>/<day>-<tag>.json, with its picture <day>-<tag>.png next to
// it, in one GitHub-signed commit on main of the changelog repository. The
// announcement is built from the project at the tag, with the links of its
// neighbours, and checked against #ChangelogVersion of schema/hugs/ before
// anything is written; the changelog repository must be a showcase of type
// changelog that accepts the contract. No clone, no branch. See README.md.

import { placeOf, placeProblems } from './check.mjs'
import { ensureCue } from '@octolab/hugs/cue'
import { RefusedError, UsageError } from './errors.mjs'
import { annotation, TITLE } from './attention.mjs'
import { admitted, VARIABLE } from './gate.mjs'
import { client, encodePath } from './github.mjs'
import { neighborsOf } from './neighbors.mjs'
import { FILE as OWNERSHIP, heldBy, MISSING, parse as parseOwnership, serialize } from './ownership.mjs'
import { describe, homepage } from '@octolab/hugs'
import { checkPicture, readNote } from './note.mjs'
import {
  canonical, kindOf, matchesKey, NAME, picturePath, plainURL, PRERELEASE, RECORD_EXT, recordPath, releaseRecord, repositoryKind, ROOT, STABLE, toSecond, TYPE,
} from './record.mjs'
import { CONTRACT, VERSION_DEFINITION, vet } from './schema.mjs'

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

export const SHOWCASE_FILE = 'hugs.json'
const TYPES = ['install', 'brew', 'vanity', 'skills', 'changelog']

// showcaseProblem reads hugs.json of the changelog repository at a commit and
// tells why the action may not write into it, or null: the file is missing,
// its type is not changelog, or it accepts an older contract than the one
// the action writes. The messages are fixed strings: the repository may be
// private.
export async function showcaseProblem(rest, catalog, head) {
  let bytes
  try {
    bytes = await fileAt(rest, catalog, SHOWCASE_FILE, head)
  } catch (err) {
    return `${catalog}: ${SHOWCASE_FILE} could not be read (${Number(err?.status) || 'no response'}); run the job again`
  }
  if (bytes === null) return `${catalog} has no ${SHOWCASE_FILE}: it is not a showcase of the Hugs contract; its owner adds ${SHOWCASE_FILE} of type ${TYPE} first`
  if (bytes === DIRECTORY) return `${catalog}: ${SHOWCASE_FILE} is not a file; the owner has to look at it`
  let config
  try {
    config = JSON.parse(bytes.toString('utf8'))
  } catch {
    return `${catalog}: ${SHOWCASE_FILE} is not JSON; the owner has to look at it`
  }
  if (config?.type !== TYPE) {
    const type = TYPES.includes(config?.type) ? `of type ${config.type}` : 'of no known type'
    return `${catalog} is a showcase ${type}, not ${TYPE}; set catalog-repository to a changelog repository`
  }
  if (!Number.isSafeInteger(config.schema) || config.schema < CONTRACT) {
    if (!Number.isSafeInteger(config.schema)) return `${catalog}: the schema of ${SHOWCASE_FILE} is not a contract number; the owner has to look at it`
    return `${catalog} accepts contract ${config.schema}, older than contract ${CONTRACT} this action writes; the changelog repository moves to a version of Hugs that reads contract ${CONTRACT} first`
  }
  return null
}

// projectFiles lists the files of history/<project>/ at a commit.
async function projectFiles(rest, catalog, head, project) {
  const commit = await rest('GET', `/repos/${catalog}/git/commits/${head}`)
  if (!commit) refuse(`${catalog}: commit ${head} not found`)
  const tree = await rest('GET', `/repos/${catalog}/git/trees/${commit.tree.sha}`)
  const root = (tree?.tree ?? []).find((e) => e.path === ROOT)
  if (!root) return []
  if (root.type !== 'tree') refuse(`${catalog}: ${ROOT} is not a directory; the owner has to look at it`)
  const projects = await rest('GET', `/repos/${catalog}/git/trees/${root.sha}`)
  if (projects?.truncated) refuse(`${catalog}: ${ROOT}/ is too large to list; the owner has to look at it`)
  const dir = (projects?.tree ?? []).find((e) => e.path === project)
  if (!dir) return []
  if (dir.type !== 'tree') refuse(`${catalog}: ${ROOT}/${project} is not a directory; the owner has to look at it`)
  const files = await rest('GET', `/repos/${catalog}/git/trees/${dir.sha}`)
  if (files?.truncated) refuse(`${catalog}: ${ROOT}/${project}/ is too large to list; the owner has to look at it`)
  return (files?.tree ?? []).filter((e) => e.type === 'blob').map((e) => e.path).sort()
}

// readRecord reads and parses history/<project>/<file> at a commit: the
// bytes and the record, or a null record when it is missing or not JSON.
async function readRecord(rest, catalog, project, file, head) {
  const bytes = await fileAt(rest, catalog, `${ROOT}/${project}/${file}`, head)
  if (!bytes || bytes === DIRECTORY) return { bytes: null, record: null }
  try {
    return { bytes, record: JSON.parse(bytes.toString('utf8')) }
  } catch {
    return { bytes, record: null }
  }
}

// readOwnership reads ownership.yml of the changelog repository at a commit:
// its names, a Map, or a refusal. It fails closed: a file that is missing,
// not a file, unreadable or not of the grammar refuses, with the messages of
// the check; nothing is claimed in a file the action cannot read.
async function readOwnership(rest, catalog, head) {
  let bytes
  try {
    bytes = await fileAt(rest, catalog, OWNERSHIP, head)
  } catch (err) {
    refuse(`${catalog}: ${OWNERSHIP} could not be read (${Number(err?.status) || 'no response'}); run the job again`)
  }
  if (bytes === null) refuse(`${catalog}: ${MISSING}`)
  if (bytes === DIRECTORY) refuse(`${catalog}: ${OWNERSHIP} is not a file; the owner has to look at it`)
  const { names, error } = parseOwnership(bytes.toString('utf8'))
  if (error) refuse(`${catalog}: ${error}`)
  return names
}

// otherHolder reads every announcement under history/<project>/ before a
// name is claimed: a record of another repository id means the showcase is
// inconsistent, records without the line of their name, and the claim
// refuses. A read that fails, or a file that is not an announcement with a
// repository id, refuses too. The messages are fixed: nothing of a private
// changelog repository reaches the public log but the decision.
async function otherHolder(rest, catalog, head, files, project, id) {
  for (const file of files.filter((f) => f.endsWith(RECORD_EXT))) {
    let record
    try {
      ;({ record } = await readRecord(rest, catalog, project, file, head))
    } catch (err) {
      refuse(`${catalog}: the announcements of ${project} could not be read (${Number(err?.status) || 'no response'}); run the job again`)
    }
    if (!Number.isSafeInteger(record?.repository_id)) {
      refuse(`${catalog}: ${ROOT}/${project}/${file} is not a readable announcement, and ${project} has no line in ${OWNERSHIP}; the showcase is broken, and the owner fixes it first`)
    }
    if (record.repository_id !== id) {
      refuse(`${catalog}: ${ROOT}/${project}/ holds announcements of another repository, but ${project} has no line in ${OWNERSHIP}; the showcase is broken, and the owner fixes it first`)
    }
  }
}

// --- publish ------------------------------------------------------------------------

// cardFrom reads the card of a project from its repository on GitHub: what
// the schema would refuse is left out with a warning, never refused.
export function cardFrom(repo, caller, warn) {
  const card = describe(repo.description)
  for (const { field, code } of card.diagnostics) {
    if (field === 'project.emoji') warn(`${caller}: the description on GitHub does not start with an emoji the schema takes; the card goes without one`)
    if (code === 'not-a-line') warn(`${caller}: the description on GitHub holds a control character; the card goes without its text`)
  }
  const site = homepage(repo.homepage)
  const url = plainURL(site.url) ? site.url : null
  if (site.diagnostics.length || (site.url && !url)) {
    warn(`${caller}: the website ${JSON.stringify(repo.homepage)} is not a plain https URL with a host; the card goes without one`)
  }
  return { emoji: card.emoji, about: card.about, url }
}

// WHY_KIND says what a form error of the kind asks of the repository.
const WHY_KIND = {
  'multiple-values': (d) => `the topics declare more than one kind (${d}): keep one topic kind--<kind>`,
  'empty-value': () => 'the topic kind-- names no kind',
  'invalid-value': (d) => `the topic kind--${d} is not lowercase words joined by single hyphens`,
  'template-without-flag': () => 'the topic kind--template needs the Template flag of the repository, which alone says it',
  'kind-against-template-flag': (d) => `the repository is a template, and the topic kind--${d} says otherwise: a template needs no kind topic`,
}

// kindFrom is the kind of the project: the input kind when given, else the
// repository (the Template flag, the topic kind--<kind>), else the guess
// from the name (*-action), else null. A repository that declares its kind
// with an error goes without one, and the run warns; the name is not
// guessed over it.
export function kindFrom(repo, caller, input, warn) {
  if (input) return input
  const { kind, problem } = repositoryKind(repo.topics, Boolean(repo.is_template))
  if (problem?.class === 'form-error') {
    warn(`${caller}: project.kind: form error ${problem.code}${problem.detail === undefined ? '' : ` (${problem.detail})`}: ${WHY_KIND[problem.code](problem.detail)}; the announcement goes without a kind`)
    return null
  }
  return kind ?? kindOf(caller.split('/')[1])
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
    kind: kindFrom(repo, caller, opts.kind, warn),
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
    writtenBy: opts.writtenBy,
    neighbors: opts.neighbors,
  })
  return { record, bytes: Buffer.from(canonical(record)), thumb }
}

// publish runs one publication. opts: token, githubToken, catalog, project,
// sourceTag, sourceSha, callerRepository, repositoryId, note, thumb, kind,
// notesUrl, links (the text of the input), writtenBy, dryRun. deps replace
// the API clients, cue, logging and waiting in tests.
export async function publish(opts, deps = {}) {
  const log = deps.log || console.log
  // a warning asks the owner or a maintainer to do something, a notice
  // only informs (scripts/attention.mjs)
  const notice = deps.notice || ((m) => log(annotation('notice', m)))
  const warn = deps.warn || ((m, o = {}) => log(annotation('warning', m, o.title || TITLE)))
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

  // the neighbours first: a broken input stops the run before any call
  // cue is fetched once, and only when something needs it
  let cueBin = deps.cue
  const cueOf = async () => (cueBin ??= await ensureCue())
  const { neighbors, dropped } = await neighborsOf(opts.links, { catalog, cue: cueOf, check: deps.vet || vet })
  for (const d of dropped) notice(`links: the link of type ${d.type} to ${d.showcase} is the changelog repository itself; the announcement goes without it`)

  // the changelog repository may be private: its client keeps response
  // bodies out of errors, which reach the public log
  const cat = deps.catalogClient || client(opts.token, { opaque: true })
  const src = deps.sourceClient || client(opts.githubToken)
  const built = await build({ ...opts, project, neighbors }, { ...deps, sourceClient: src, warn })
  if (built.skip) {
    notice(built.skip)
    return done('skip')
  }
  const { record, bytes, thumb } = built

  // the announcement against the package and the rules of check, before
  // anything is written: what the changelog repository checks, the action
  // checks first
  const { stem } = placeOf(record)
  const placed = placeProblems(project, stem, record, thumb)
  if (placed.length) refuse(`the announcement does not pass the check of a changelog repository: ${placed.join('; ')}`)
  const problems = (deps.vet || vet)(await cueOf(), bytes.toString('utf8'), VERSION_DEFINITION)
  if (problems.length) refuse(`the announcement does not pass ${VERSION_DEFINITION} of schema/hugs/:\n${problems.join('\n')}`)

  const path = recordPath(project, stem)
  const picture = picturePath(project, stem)
  log(`${caller} ${tag} → ${catalog} ${path}:\n${bytes.toString('utf8').trimEnd()}`)
  if (thumb) log(`${picture}: ${thumb.length} bytes`)

  // every attempt decides again at the head the commit goes on: the
  // showcase, the gate, the line of the name in ownership.yml, the
  // announcement of the tag
  // a claim and a rewrite are noticed once, whatever the attempts
  let relabeled = false
  let claimed = false
  for (let attempt = 1; ; attempt++) {
    const head = await headOf(cat.rest, catalog)

    const showcase = await showcaseProblem(cat.rest, catalog, head)
    if (showcase) refuse(showcase)

    const gate = await admitted({ rest: cat.rest, catalog, repository: caller, repositoryId: record.repository_id })
    if (gate.status !== 'admitted') refuse(gate.reason)
    log(`${catalog} admits ${caller}`)
    if (gate.notice && attempt === 1) warn(gate.notice, { title: VARIABLE, command: gate.command })

    // the name is the changelog repository's rule, not the gate's:
    // ownership.yml binds it to one repository by id. A line of another
    // repository refuses; no line is claimed in the same commit as the
    // announcement; a label that no longer names this repository is
    // rewritten on the way.
    const names = await readOwnership(cat.rest, catalog, head)
    const files = await projectFiles(cat.rest, catalog, head, project)
    const line = names.get(project)
    let ownership = null
    if (line && line.id !== record.repository_id) refuse(`${catalog}: ${heldBy(project, line)}`)
    if (!line) {
      await otherHolder(cat.rest, catalog, head, files, project, record.repository_id)
      names.set(project, { id: record.repository_id, label: record.repository })
      ownership = { text: serialize(names), body: `Claims ${project} for ${record.repository} in ${OWNERSHIP}.` }
    } else if (line.label !== record.repository) {
      names.set(project, { id: record.repository_id, label: record.repository })
      ownership = { text: serialize(names), body: `Rewrites the label of ${project} in ${OWNERSHIP} to ${record.repository}.` }
    }

    const same = files.filter((f) => matchesKey(f, tag))
    if (same.length > 1) refuse(`${catalog} holds ${same.length} announcements of ${project} ${tag}; the owner has to look at it`)
    if (same.length === 1) {
      const held = `${ROOT}/${project}/${same[0]}`
      const { bytes: current, record: was } = await readRecord(cat.rest, catalog, project, same[0], head)
      if (!was || !Number.isSafeInteger(was.repository_id) || typeof was.sha !== 'string') {
        refuse(`${catalog}: ${held} is not a readable announcement; the owner has to look at it`)
      }
      if (was.repository_id !== record.repository_id || was.sha !== record.sha) {
        refuse(`${catalog} already announces ${project} ${tag} in ${held}, from another release; the announcement is frozen, the owner edits it by hand`)
      }
      if (!current.equals(bytes)) warn(`${held} differs from this run's announcement; it stays as it is`)
      notice(`${catalog} already announces ${project} ${tag}`)
      // a rerun of an announced release whose name has no line claims it, or
      // whose line names a former owner/repo rewrites its label, in a commit
      // of its own; every announcement of the name is this repository's (otherHolder)
      if (!ownership) return done('unchanged', { path: held, commit: head })
      if (!line) {
        if (!claimed) notice(`${catalog}: ${project} has no line in ${OWNERSHIP}; this run claims it for ${record.repository} in a commit of its own`)
        claimed = true
      } else {
        if (!relabeled) notice(`${OWNERSHIP} of ${catalog} names ${line.label} for ${project}; this run rewrites the line to ${record.repository} in a commit of its own`)
        relabeled = true
      }
      if (opts.dryRun) return done('unchanged', { path: held })
    } else {
      if (!line && !claimed) notice(`${catalog}: ${project} has no line in ${OWNERSHIP}; this publication claims it for ${record.repository}`)
      if (!line) claimed = true
      else if (ownership && !relabeled) notice(`${OWNERSHIP} of ${catalog} names ${line.label} for ${project}; the line is rewritten to ${record.repository} in the same commit`)
      if (line && ownership) relabeled = true
      if (opts.dryRun) return done('publish', { path })
    }
    const ownershipOnly = same.length === 1

    const additions = ownershipOnly ? [] : [{ path, contents: bytes.toString('base64') }]
    if (thumb && !ownershipOnly) additions.push({ path: picture, contents: thumb.toString('base64') })
    if (ownership) additions.push({ path: OWNERSHIP, contents: Buffer.from(ownership.text).toString('base64') })
    const message = ownershipOnly
      ? !line
        ? { headline: `chore(changelog): claim ${project} in ${OWNERSHIP}`, body: [`${ownership.body} ${ROOT}/${project}/ holds its announcements, and the name had no line.`, '', `Written-by: ${opts.writtenBy}`].join('\n') }
        : { headline: `chore(changelog): relabel ${project} in ${OWNERSHIP}`, body: [`${ownership.body} ${ROOT}/${project}/ already announces ${tag}.`, '', `Written-by: ${opts.writtenBy}`].join('\n') }
      : {
          headline: `chore(changelog): announce ${project} ${tag}`,
          body: [record.slogan, '', ...(ownership ? [ownership.body, ''] : []), `Source: ${record.repository}@${record.sha}`, `Written-by: ${opts.writtenBy}`].join('\n'),
        }
    let created
    try {
      const data = await cat.graphql(CREATE_COMMIT, {
        input: {
          branch: { repositoryNameWithOwner: catalog, branchName: 'main' },
          message,
          expectedHeadOid: head,
          fileChanges: { additions },
        },
      })
      created = data.createCommitOnBranch.commit
    } catch (err) {
      if (!isStale(err)) {
        if (!err.graphql?.some((e) => e.type === 'FORBIDDEN')) throw err
        // GitHub can refuse a competing write with an opaque FORBIDDEN.
        // Only a confirmed change of head warrants another attempt.
        const current = await headOf(cat.rest, catalog).catch(() => null)
        if (!current || current === head) throw err
      }
      if (attempt >= ATTEMPTS) refuse(`main of ${catalog} kept moving; ${ATTEMPTS} attempts failed, run it again`)
      log(`main moved while publishing (attempt ${attempt}); retrying`)
      await wait(backoff(attempt))
      continue
    }
    if (ownershipOnly) {
      log(`${!line ? 'claimed' : 'relabeled'} ${project} in ${OWNERSHIP} in ${created.oid}`)
      return done('unchanged', { changed: true, path: `${ROOT}/${project}/${same[0]}`, commit: created.oid })
    }
    log(`published ${path} in ${created.oid}`)
    return done('publish', { changed: true, path, commit: created.oid })
  }
}
