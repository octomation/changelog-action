// The release of this repository: the version and the newest release note
// with its picture pass what the action asks of every project, so ci on main
// catches a bad note before the tag. cd checks the same with
// scripts/release-note.mjs before the release exists.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { vet } from '../scripts/cue.mjs'
import { checkPicture, readNote } from '../scripts/note.mjs'
import { canonical, releaseRecord } from '../scripts/record.mjs'

test('package.json is the version of the newest release note', async () => {
  const { readdirSync } = await import('node:fs')
  const notes = readdirSync(new URL('../docs/content/changelog/', import.meta.url)).filter((f) => /^v\d+\.\d+\.\d+\.md$/.test(f))
  const newest = notes.map((f) => f.slice(1, -3).split('.').map(Number)).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0].join('.')
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(version, newest)
})

test('the newest release note and the picture of this repository pass what the action asks', async () => {
  const { readdirSync } = await import('node:fs')
  const { ensureCue: cueOf } = await import('../scripts/cue.mjs')
  const notes = readdirSync(new URL('../docs/content/changelog/', import.meta.url)).filter((f) => /^v\d+\.\d+\.\d+\.md$/.test(f))
  const tag = notes.map((f) => f.slice(0, -3)).sort((a, b) => {
    const [x, y] = [a, b].map((t) => t.slice(1).split('.').map(Number))
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]
  })[0]
  const note = readNote(readFileSync(new URL(`../docs/content/changelog/${tag}.md`, import.meta.url), 'utf8'), { tag, at: tag })
  assert.deepEqual(checkPicture(readFileSync(new URL('../docs/public/thumb.png', import.meta.url))), [])
  const record = releaseRecord({
    project: 'changelog-action', emoji: '📣', about: 'Publishes the announcement of a release.', kind: 'action', url: null,
    repository: 'octomation/changelog-action', repositoryId: 1, tag, sha: '0'.repeat(40), publishedAt: '2026-01-01T00:00:00Z',
    slogan: note.slogan, description: note.description, notesUrl: null, thumb: true, publisher: `octomation/changelog-action@${tag}`,
  })
  assert.deepEqual(vet(await cueOf(), canonical(record), '#Release'), [])
})
