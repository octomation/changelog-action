// The check a changelog repository runs on its records, and that publish runs
// on the record it is about to write: what the schema says, by the pinned cue,
// and what CUE cannot see across the records. A changelog repository calls it
// and writes none of these rules itself:
//
//   changelog-action check [--root DIR] [--gate required]
//
// - each changelog/<dir>/index.json against the definition of its type;
// - a record directory holds index.json and an optional thumb.png, nothing else;
// - the directory is <UTC day of published_at>-<project.name>-<key>, the key
//   being the tag, the milestone or "revived";
// - thumb is "thumb.png" exactly when the picture is there, and the picture is
//   a PNG of 2400x1260 or 1200x630, at most 2 MiB;
// - one project.name belongs to one repository_id, across all records;
// - with PUB_CHANGELOG in the environment, every record that is not "manual"
//   is admitted for its repository_id; --gate required fails without it.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { registryOf, VARIABLE } from './gate.mjs'
import { checkPicture } from './note.mjs'
import { PICTURE_FILE, RECORD_FILE, ROOT } from './record.mjs'
import { vetFiles } from './schema.mjs'

// DEFINITIONS maps the type of a record to its definition in the schema.
export const DEFINITIONS = { release: '#Release', milestone: '#Milestone', revival: '#Revival' }

// keyOf is the key of a record in its directory name.
export const keyOf = (record) => (record.type === 'release' ? record.tag : record.type === 'milestone' ? record.milestone : 'revived')

// dirOf is the directory a record belongs in, under changelog/.
export const dirOf = (record) => `${String(record.published_at).slice(0, 10)}-${record.project?.name}-${keyOf(record)}`

// placeProblems checks a record against its directory and its files, with no
// schema and no other record: files are the names in the directory, picture
// the bytes of thumb.png when it is there.
export function placeProblems(dir, record, files, picture) {
  const problems = []
  for (const f of files) if (f !== RECORD_FILE && f !== PICTURE_FILE) problems.push(`${f} does not belong in a record`)
  if (!Object.hasOwn(DEFINITIONS, record?.type)) {
    problems.push(`type must be one of ${Object.keys(DEFINITIONS).join(', ')}`)
    return problems
  }
  const expected = dirOf(record)
  if (dir !== expected) problems.push(`the directory must be ${expected}`)
  const hasPicture = files.includes(PICTURE_FILE)
  if (record.thumb === PICTURE_FILE && !hasPicture) problems.push(`thumb is ${PICTURE_FILE}, but there is no ${PICTURE_FILE}`)
  if (record.thumb === null && hasPicture) problems.push(`${PICTURE_FILE} is there, but thumb is null`)
  if (hasPicture && picture) for (const p of checkPicture(picture)) problems.push(`${PICTURE_FILE}: ${p}`)
  return problems
}

// ownerProblem tells whether a record takes a name another repository holds:
// owners maps a name to { id, dir } of the first record seen with it.
export function ownerProblem(owners, dir, record) {
  const name = record?.project?.name
  const id = record?.repository_id
  const owner = owners.get(name)
  if (!owner) {
    owners.set(name, { id, dir })
    return null
  }
  return owner.id === id ? null : `project ${name} is repository ${owner.id} in ${owner.dir}, here ${id}`
}

// admissionProblem checks a record against the registry of the gate: a record
// published by a workflow, not "manual", must be admitted for its id.
export function admissionProblem(registry, record) {
  if (record?.publisher === 'manual') return null
  const name = record?.project?.name
  if (Object.hasOwn(registry, name) && registry[name] === record?.repository_id) return null
  return `${VARIABLE} does not admit ${name} from repository ${record?.repository_id}`
}

// readTree reads the records under root/changelog/: { records, problems },
// each record { dir, path, record, files, picture }.
export function readTree(root) {
  const base = join(root, ROOT)
  const problems = []
  let names
  try {
    names = readdirSync(base).sort()
  } catch {
    return { records: [], problems: [`${ROOT}: no such directory under ${root}`] }
  }
  const records = []
  for (const dir of names) {
    const at = join(base, dir)
    if (!statSync(at).isDirectory()) {
      problems.push(`${ROOT}/${dir}: only record directories belong in ${ROOT}/`)
      continue
    }
    const files = readdirSync(at).sort()
    if (!files.includes(RECORD_FILE)) {
      problems.push(`${ROOT}/${dir}: no ${RECORD_FILE}`)
      continue
    }
    const path = join(at, RECORD_FILE)
    let record
    try {
      record = JSON.parse(readFileSync(path, 'utf8'))
    } catch (err) {
      problems.push(`${ROOT}/${dir}: ${RECORD_FILE} is not JSON: ${err.message}`)
      continue
    }
    const picture = files.includes(PICTURE_FILE) ? readFileSync(join(at, PICTURE_FILE)) : null
    records.push({ dir, path, record, files, picture })
  }
  return { records, problems }
}

// check runs every rule on the records under root and returns
// { problems, records, projects, unchecked }: unchecked counts the records
// not checked against the gate because env has no PUB_CHANGELOG.
export function check(root, { cue, env = process.env, gate = 'optional', vet = vetFiles } = {}) {
  const { records, problems } = readTree(root)
  const at = (dir) => `${ROOT}/${dir}`

  const byType = {}
  for (const r of records) {
    for (const p of placeProblems(r.dir, r.record, r.files, r.picture)) problems.push(`${at(r.dir)}: ${p}`)
    if (Object.hasOwn(DEFINITIONS, r.record?.type)) (byType[r.record.type] ??= []).push(r)
  }
  // one cue run for each type; a failure is run again record by record, so
  // that each problem names its record
  for (const [type, list] of Object.entries(byType)) {
    if (!vet(cue, list.map((r) => r.path), DEFINITIONS[type]).length) continue
    for (const r of list) {
      const errors = vet(cue, [r.path], DEFINITIONS[type])
      if (errors.length) problems.push(`${at(r.dir)}: ${DEFINITIONS[type]}:\n${errors.map((e) => `    ${e}`).join('\n')}`)
    }
  }

  const owners = new Map()
  for (const r of records) {
    const p = ownerProblem(owners, r.dir, r.record)
    if (p) problems.push(`${at(r.dir)}: ${p}`)
  }

  let unchecked = 0
  const raw = env[VARIABLE]
  if (raw === undefined || raw === '') {
    const published = records.filter((r) => r.record?.publisher !== 'manual').length
    if (gate === 'required') problems.push(`${VARIABLE} is not set, and --gate required needs it`)
    else unchecked = published
  } else {
    const parsed = registryOf(raw)
    if (parsed.error) problems.push(parsed.error)
    else {
      for (const r of records) {
        const p = admissionProblem(parsed.registry, r.record)
        if (p) problems.push(`${at(r.dir)}: ${p}`)
      }
    }
  }
  return { problems, records: records.length, projects: owners.size, unchecked }
}
