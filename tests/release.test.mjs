// The release of this repository: the version and the newest release note
// with its picture pass what the action asks of every project, so ci on main
// catches a bad note before the tag. cd checks the same with the action's
// command check before the release exists.

import assert from 'node:assert/strict'
import { readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { VERSION } from '../scripts/action.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { prepare } from '../scripts/prepare.mjs'

const newest = () => {
  const notes = readdirSync(new URL('../docs/content/changelog/', import.meta.url)).filter((f) => /^v\d+\.\d+\.\d+\.md$/.test(f))
  return notes.map((f) => f.slice(0, -3)).sort((a, b) => {
    const [x, y] = [a, b].map((t) => t.slice(1).split('.').map(Number))
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]
  })[0]
}

test('package.json is the version of the newest release note', () => {
  assert.equal(`v${VERSION}`, newest())
})

test('the newest release note and the picture of this repository pass command check', async () => {
  const tag = newest()
  const bodyFile = join(tmpdir(), `changelog-action-release-test-${process.pid}.md`)
  // the card as cd reads it from GitHub
  const sourceClient = {
    rest: async () => ({ id: 1480960522, full_name: 'octomation/changelog-action', description: '📣 Publishes the announcement of a release.', homepage: 'https://changelog-action.octolab.org/' }),
  }
  try {
    const out = await prepare(
      {
        workspace: fileURLToPath(new URL('..', import.meta.url)), sourceTag: tag, sourceSha: '', callerRepository: 'octomation/changelog-action', repositoryId: '',
        project: '', note: 'docs/content/changelog/{tag}.md', thumb: 'docs/public/thumb.png', kind: '', notesUrl: 'https://changelog-action.octolab.org/changelog/{tag}/',
        githubToken: '', publisher: `octomation/changelog-action@v${VERSION}`, bodyFile,
      },
      { sourceClient, cue: await ensureCue(), log: () => {}, warn: (m) => assert.fail(m) },
    )
    assert.match(out.title, new RegExp(`^${tag.replaceAll('.', '\\.')} — `))
    assert.equal(readFileSync(bodyFile, 'utf8'), out.body)
    assert.equal(out.record.project.kind, 'action')
  } finally {
    rmSync(bodyFile, { force: true })
  }
})
