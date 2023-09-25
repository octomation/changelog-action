#!/usr/bin/env node
// cd's check of this repository's own release before the release exists and
// locks the tag: the note and the picture must pass what the action asks of
// every project, and the record they make must pass the schema. Prints the
// release title and writes the release body, both read with the action's
// own parser.
//
//   node scripts/release-note.mjs v0.1.0 "$RUNNER_TEMP/notes.md"

import { readFileSync, writeFileSync } from 'node:fs'

import { ensureCue, vet } from './cue.mjs'
import { checkPicture, readNote } from './note.mjs'
import { canonical, releaseRecord } from './record.mjs'

const [tag, out] = process.argv.slice(2)
const fail = (message) => {
  // stderr: cd captures stdout as the title
  console.error(`::error::${message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`)
  process.exit(1)
}
if (!tag || !out) fail('usage: release-note.mjs <tag> <body file>')

const path = `docs/content/changelog/${tag}.md`
let note
try {
  note = readNote(readFileSync(path, 'utf8'), { tag, at: path })
} catch (err) {
  fail(err.code === 'ENOENT' ? `${path}: no release note at the tag` : err.message)
}
const problems = checkPicture(readFileSync('docs/public/thumb.png'))
if (problems.length) fail(`docs/public/thumb.png: ${problems.join('; ')}`)

const record = releaseRecord({
  project: 'changelog-action', emoji: '📣', about: 'Publishes the announcement of a release.', kind: 'action', url: null,
  repository: 'octomation/changelog-action', repositoryId: 1, tag, sha: '0'.repeat(40), publishedAt: '2026-01-01T00:00:00Z',
  slogan: note.slogan, description: note.description, notesUrl: null, thumb: true,
  publisher: `octomation/changelog-action@${tag}`,
})
const errors = vet(await ensureCue(), canonical(record), '#Release')
if (errors.length) fail(`the announcement of ${tag} would not pass the schema:\n${errors.join('\n')}`)

writeFileSync(out, note.body)
console.log(note.title)
