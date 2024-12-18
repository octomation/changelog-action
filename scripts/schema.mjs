// The schema of the changelog, schema/changelog.cue, and its checks with the
// cue of cue.mjs: the record files of a changelog repository, and the text of
// one record or link.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { cueVet } from './cue.mjs'

export const SCHEMA = fileURLToPath(new URL('../schema/changelog.cue', import.meta.url))

// vetFiles checks record files against a definition of the schema in one
// run of cue and returns the problems it reports, empty when they pass.
export function vetFiles(cue, files, definition) {
  return cueVet(cue, ['-c', '-d', definition, SCHEMA, ...files])
}

// vet checks the text of a record against a definition of the schema and
// returns the problems cue reports, empty when it passes.
export function vet(cue, record, definition = '#Release') {
  const dir = mkdtempSync(join(tmpdir(), 'changelog-record-'))
  try {
    const file = join(dir, 'index.json')
    writeFileSync(file, record)
    return vetFiles(cue, [file], definition).map((line) => line.replaceAll(dir, '.'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
