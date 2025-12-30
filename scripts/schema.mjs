// The CUE assets of the pinned Hugs package, shipped beside the bundle.
// Its checks run with the cue
// of cue.mjs: the announcement files of a changelog repository, the text of
// one announcement or link, the links of the neighbours.

import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { cueVet } from './cue.mjs'

export const SCHEMA_DIR = fileURLToPath(
  typeof HUGS_BUNDLED !== 'undefined' && HUGS_BUNDLED
    ? new URL('../schema/hugs/', import.meta.url)
    : new URL('.', import.meta.resolve('@octolab/hugs/schema/core.cue')),
)

// SCHEMA is every file of the package, in a stable order.
export const SCHEMA = readdirSync(SCHEMA_DIR)
  .filter((f) => f.endsWith('.cue'))
  .sort()
  .map((f) => join(SCHEMA_DIR, f))

// CONTRACT is the number of the package: the schema of every record it
// writes, and the least schema a changelog repository must accept.
export const CONTRACT = 1

// the definitions of the package the action uses
export const VERSION_DEFINITION = '#ChangelogVersion'
export const REF_DEFINITION = '#ChangelogRef'
export const NEIGHBORS_DEFINITION = '#Neighbors'

// vetFiles checks files against a definition of the package in one run of
// cue and returns the problems it reports, empty when they pass.
export function vetFiles(cue, files, definition) {
  return cueVet(cue, ['-c', '-d', definition, ...SCHEMA, ...files])
}

// vet checks a text, the JSON of a record or a link, against a definition of
// the package and returns the problems cue reports, empty when it passes.
export function vet(cue, text, definition = VERSION_DEFINITION) {
  const dir = mkdtempSync(join(tmpdir(), 'changelog-record-'))
  try {
    const file = join(dir, 'record.json')
    writeFileSync(file, text)
    return vetFiles(cue, [file], definition).map((line) => line.replaceAll(dir, '.').replaceAll(SCHEMA_DIR, 'schema/hugs/'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
