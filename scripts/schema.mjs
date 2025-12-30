// The CUE assets of the pinned Hugs package, shipped beside the bundle.
// Its checks run with the cue
// of @octolab/hugs/cue: the announcement files of a changelog repository, the text of
// one announcement or link, the links of the neighbours.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { schemaDirectory, schemaFiles, vetFiles as vetSchemaFiles } from '@octolab/hugs/cue'

export { CONTRACT } from '@octolab/hugs/contract'

export const SCHEMA_DIR = schemaDirectory(import.meta.url)
export const SCHEMA = schemaFiles(SCHEMA_DIR)

// the definitions of the package the action uses
export const VERSION_DEFINITION = '#ChangelogVersion'
export const REF_DEFINITION = '#ChangelogRef'
export const NEIGHBORS_DEFINITION = '#Neighbors'

// vetFiles checks files against a definition of the package in one run of
// cue and returns the problems it reports, empty when they pass.
export function vetFiles(cue, files, definition) {
  return vetSchemaFiles(cue, definition, SCHEMA, files)
}

// vet checks a text, the JSON of a record or a link, against a definition of
// the package and returns the problems cue reports, empty when it passes.
export function vet(cue, text, definition = VERSION_DEFINITION) {
  const dir = mkdtempSync(join(tmpdir(), 'changelog-record-'))
  try {
    const file = join(dir, 'record.json')
    writeFileSync(file, text)
    return vetFiles(cue, [file], definition).map((line) => line.replaceAll(dir, '.').replaceAll(SCHEMA_DIR, 'schema/hugs'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
