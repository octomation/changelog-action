// The check a changelog repository runs on its announcements, and that
// publish runs on the announcement it is about to write: what the package of
// the contract says, by the pinned cue, and what CUE cannot see across the
// files. A changelog repository calls it and writes none of these rules
// itself:
//
//   changelog-action check [--root DIR]
//
// - each history/<project>/<day>-<key>.json against #ChangelogVersion;
// - history/ holds a directory for each project, and a project directory
//   holds announcements and their pictures, nothing else;
// - the directory is project.name, the file name <UTC day of
//   published_at>-<key>, the key being the tag, the milestone or "revived";
// - thumb is "<day>-<key>.png" exactly when the picture is there, and the
//   picture is a PNG of 2400x1260 or 1200x630, at most 2 MiB;
// - ownership.yml at the root parses (scripts/ownership.mjs), every project
//   with announcements has its line there, and every announcement, "manual"
//   ones included, is of the repository id of its project's line: the name
//   is the changelog repository's rule, kept in its own file. A line with no
//   announcements is a reservation. One repository may hold several
//   projects.
//
// It reads no organization variable: PUB_CHANGELOG admits a repository to
// publish, and only publish reads it.
//
// The rest of the repository, hugs.json and the traces of the previous
// contract included, is the check of Hugs.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { checkPicture } from './note.mjs'
import { FILE as OWNERSHIP, MISSING, parse as parseOwnership, recordProblem } from './ownership.mjs'
import { dayOf, keyOf, PICTURE_EXT, RECORD_EXT, ROOT, stemOf } from './record.mjs'
import { VERSION_DEFINITION, vetFiles } from './schema.mjs'

export const KINDS = ['release', 'milestone', 'revival']

// placeOf is where an announcement belongs: { project, stem }.
export const placeOf = (record) => ({ project: record.project?.name, stem: stemOf(dayOf(record.published_at), keyOf(record)) })

// placeProblems checks an announcement against its place and its picture,
// with no schema and no other announcement: project and stem name the file,
// history/<project>/<stem>.json; picture is the bytes of <stem>.png when it
// is there, else null.
export function placeProblems(project, stem, record, picture) {
  const problems = []
  if (!KINDS.includes(record?.kind)) {
    problems.push(`kind must be one of ${KINDS.join(', ')}`)
    return problems
  }
  const want = placeOf(record)
  if (want.project !== project || want.stem !== stem) problems.push(`the announcement must be ${ROOT}/${want.project}/${want.stem}${RECORD_EXT}`)
  const file = `${stem}${PICTURE_EXT}`
  if (record.thumb === file && !picture) problems.push(`thumb is ${file}, but there is no ${file}`)
  if (record.thumb === null && picture) problems.push(`${file} is there, but thumb is null`)
  if (picture) for (const p of checkPicture(picture)) problems.push(`${file}: ${p}`)
  return problems
}

const isDir = (path) => statSync(path).isDirectory()

// readTree reads the announcements under root/history/: { records, problems },
// each record { at, project, stem, path, record, picture }; at is the path
// from the root.
export function readTree(root) {
  const base = join(root, ROOT)
  const problems = []
  let projects
  try {
    projects = readdirSync(base).sort()
  } catch {
    return { records: [], problems: [`${ROOT}: no such directory under ${root}`] }
  }
  const records = []
  for (const project of projects) {
    const dir = join(base, project)
    if (!isDir(dir)) {
      problems.push(`${ROOT}/${project}: only project directories belong in ${ROOT}/`)
      continue
    }
    const files = readdirSync(dir).sort()
    for (const file of files) {
      const at = `${ROOT}/${project}/${file}`
      if (isDir(join(dir, file))) {
        problems.push(`${at}: a directory does not belong in a project directory`)
        continue
      }
      if (file.endsWith(PICTURE_EXT)) {
        if (!files.includes(file.slice(0, -PICTURE_EXT.length) + RECORD_EXT)) problems.push(`${at}: no announcement ${file.slice(0, -PICTURE_EXT.length)}${RECORD_EXT} next to the picture`)
        continue
      }
      if (!file.endsWith(RECORD_EXT)) {
        problems.push(`${at}: only announcements and their pictures belong in ${ROOT}/${project}/`)
        continue
      }
      const path = join(dir, file)
      let record
      try {
        record = JSON.parse(readFileSync(path, 'utf8'))
      } catch (err) {
        problems.push(`${at}: not JSON: ${err.message}`)
        continue
      }
      const stem = file.slice(0, -RECORD_EXT.length)
      const pictureFile = `${stem}${PICTURE_EXT}`
      const picture = files.includes(pictureFile) ? readFileSync(join(dir, pictureFile)) : null
      records.push({ at, project, stem, path, record, picture })
    }
  }
  return { records, problems }
}

// readOwnership reads root/ownership.yml: { names } or { error }.
export function readOwnership(root) {
  let text
  try {
    text = readFileSync(join(root, OWNERSHIP), 'utf8')
  } catch (err) {
    return { error: err.code === 'ENOENT' ? MISSING : `${OWNERSHIP}: not readable: ${err.code || err.message}` }
  }
  return parseOwnership(text)
}

// ownershipProblems checks the announcements against ownership.yml: a
// project with announcements and no line, once; an announcement of another
// repository id than its project's line. The project is the directory.
export function ownershipProblems(root, records) {
  const { names, error } = readOwnership(root)
  if (error) return [error]
  const problems = []
  const unheld = new Set()
  for (const r of records) {
    if (!names.has(r.project)) {
      if (!unheld.has(r.project)) problems.push(recordProblem(names, r.project, r.record?.repository_id))
      unheld.add(r.project)
      continue
    }
    // an id that is not one is the schema's problem, reported above
    const id = r.record?.repository_id
    if (!Number.isSafeInteger(id)) continue
    const p = recordProblem(names, r.project, id)
    if (p) problems.push(`${r.at}: ${p}`)
  }
  return problems
}

// check runs every rule on the announcements under root and returns
// { problems, records, projects }.
export function check(root, { cue, vet = vetFiles } = {}) {
  const { records, problems } = readTree(root)

  for (const r of records) for (const p of placeProblems(r.project, r.stem, r.record, r.picture)) problems.push(`${r.at}: ${p}`)
  // one cue run for all of a known kind, the others are refused above; a
  // failure is run again file by file, so that each problem names its file
  const known = records.filter((r) => KINDS.includes(r.record?.kind))
  if (known.length && vet(cue, known.map((r) => r.path), VERSION_DEFINITION).length) {
    for (const r of known) {
      const errors = vet(cue, [r.path], VERSION_DEFINITION)
      if (errors.length) problems.push(`${r.at}: ${VERSION_DEFINITION}:\n${errors.map((e) => `    ${e}`).join('\n')}`)
    }
  }

  const projects = [...new Set(records.map((r) => r.project))]
  problems.push(...ownershipProblems(root, records))
  return { problems, records: records.length, projects: projects.length }
}
