// command: link, the link of the changelog for the other channels of the
// release, #ChangelogRef: the changelog repository, the name, the tag, the
// note of the release and its slogan from the workspace, no changelog
// repository read at all.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { ensureCue } from '@octolab/hugs/cue'
import { linkSlogan } from '../scripts/link.mjs'
import { vet } from '../scripts/schema.mjs'
import { CATALOG, NOTE, TAG } from './fake.mjs'
import { EXAMPLE_LINK, exampleLink, run } from './example-link.mjs'

const cue = await ensureCue()
const EXAMPLES = new URL('../examples/', import.meta.url).pathname
const RECORD = join(EXAMPLES, 'changelog/history/reminders/2026-12-03-v0.1.1.json')

const LINK = {
  type: 'changelog',
  showcase: CATALOG,
  name: 'reminders',
  tag: TAG,
  notes: 'https://reminders.octolab.org/changelog/v0.1.1/',
  slogan: 'Deadline windows for you and your agents',
}

test('link gives the facts of the changelog channel, as the announcement has them', async () => {
  const r = await run()
  assert.equal(r.code, 0, r.logs.join('\n'))
  const json = JSON.stringify(LINK)
  assert.equal(r.out, `decision=link\nchanged=false\nlink=${json}\n`)
  assert.equal(r.file, `${json}\n`)
  assert.ok(r.logs.includes(`changelog link: ${json}`))
  // the link is the announcement's own project.name, tag, links.notes and slogan
  const record = JSON.parse(readFileSync(RECORD, 'utf8'))
  assert.deepEqual(JSON.parse(json), { type: record.type, showcase: CATALOG, name: record.project.name, tag: record.tag, notes: record.links.notes, slogan: record.slogan })
  assert.deepEqual(vet(cue, r.file, '#ChangelogRef'), [])
})

test('examples/link.json is the link of the fixture release and passes #ChangelogRef', async () => {
  assert.equal(readFileSync(EXAMPLE_LINK, 'utf8'), exampleLink(await run()), 'examples/link.json is stale: run npm run fixtures:update')
  assert.deepEqual(vet(cue, readFileSync(EXAMPLE_LINK, 'utf8'), '#ChangelogRef'), [])
  assert.deepEqual(vet(cue, readFileSync(EXAMPLE_LINK, 'utf8'), '#Neighbor'), [])
})

test('the project input names the project, and without notes-url notes is null', async () => {
  const r = await run({ INPUT_PROJECT: 'tact-reminders', 'INPUT_NOTES-URL': '' })
  assert.equal(r.code, 0, r.logs.join('\n'))
  assert.deepEqual(JSON.parse(r.file), { ...LINK, name: 'tact-reminders', notes: null })
  assert.deepEqual(vet(cue, r.file, '#ChangelogRef'), [])
})

test('#ChangelogRef refuses an address, a command or a slogan a neighbour would refuse', () => {
  for (const ok of [LINK, { ...LINK, notes: null, slogan: null }, { ...LINK, slogan: 'Wait...' }, { ...LINK, tag: null }]) assert.deepEqual(vet(cue, JSON.stringify(ok), '#ChangelogRef'), [], JSON.stringify(ok))
  const { notes: _, ...noNotes } = LINK
  for (const broken of [
    {},
    noNotes,
    { ...LINK, showcase: 'not a repository' },
    { ...LINK, name: 'Reminders' },
    { ...LINK, notes: 'http://reminders.octolab.org/' },
    { ...LINK, slogan: 'Ends with a period.' },
    { ...LINK, slogan: '.' },
    { ...LINK, slogan: 'Non\u00A0breaking' },
    { ...LINK, slogan: 'x'.repeat(49) },
    { ...LINK, url: 'https://changelog.example.org/catalog/reminders/' },
    { ...LINK, install: [] },
  ]) assert.notDeepEqual(vet(cue, JSON.stringify(broken), '#ChangelogRef'), [], JSON.stringify(broken))
})

test('the input tag wins over source-tag, which stands in when tag is empty', async () => {
  const r = await run({ INPUT_TAG: '', 'INPUT_SOURCE-TAG': TAG })
  assert.equal(r.code, 0, r.logs.join('\n'))
  assert.match(r.out, /^decision=link\nchanged=false\nlink=\{"type":"changelog",.*"tag":"v0\.1\.1"/)
})

test('no link, no file, an empty output, decision none and a green step', async (t) => {
  for (const [name, over, opts, reason] of [
    ['a prerelease', { INPUT_TAG: 'v0.1.1-rc.1' }, {}, /v0\.1\.1-rc\.1 is not a stable release tag/],
    ['a branch', { INPUT_TAG: 'main' }, {}, /main is not a stable release tag/],
    ['a private repository', {}, { repo: { private: true, visibility: 'private' } }, /is not public/],
    ['an internal repository', {}, { repo: { private: true, visibility: 'internal' } }, /is not public/],
    ['no note for the tag', {}, { files: {} }, /no release note for v0\.1\.1/],
    ['no release on GitHub', {}, { release: null }, /has no published release v0\.1\.1/],
    ['a draft release', {}, { release: { draft: true } }, /the release is a draft/],
    ['a prerelease on GitHub', {}, { release: { prerelease: true } }, /is a prerelease on GitHub/],
    ['a stale file of an earlier run', {}, { stale: true, repo: { private: true, visibility: 'private' } }, /is not public/],
  ]) {
    await t.test(name, async () => {
      const r = await run(over, opts)
      assert.equal(r.code, 0, r.logs.join('\n'))
      assert.equal(r.out, 'decision=none\nchanged=false\nlink=\n')
      assert.equal(r.file, null)
      assert.ok(r.logs.some((l) => reason.test(l)), r.logs.join('\n'))
    })
  }
})

test('a slogan a neighbour would refuse is null, the rest stays', async () => {
  // the note folds other white space into spaces; a lone period stays
  const note = NOTE.replaceAll('Deadline windows for you and your agents.', '.')
  const r = await run({}, { files: { 'docs/content/changelog/v0.1.1.md': note } })
  assert.equal(r.code, 0, r.logs.join('\n'))
  assert.equal(r.file, `${JSON.stringify({ ...LINK, slogan: null })}\n`)
  assert.ok(r.logs.some((l) => /^::warning title=changelog-action::.*the link goes without it/.test(l)), r.logs.join('\n'))
  assert.equal(linkSlogan('Deadline windows'), true)
  assert.equal(linkSlogan('.'), false)
  assert.equal(linkSlogan('Non\u00a0breaking'), false)
  for (const bad of ['Hello ', ' Hello', 'Two  spaces', 'Ends.', 'x'.repeat(49), 'Tab\there']) assert.equal(linkSlogan(bad), false, bad)
  for (const good of ['Wait...', 'Deadline windows…', 'x'.repeat(48)]) assert.equal(linkSlogan(good), true, good)
  // "# v0.1.1 — Hello ." leaves "Hello " in the note: the link goes without it
  const spaced = await run({}, { files: { 'docs/content/changelog/v0.1.1.md': NOTE.replaceAll('Deadline windows for you and your agents.', 'Hello .') } })
  assert.equal(spaced.file, `${JSON.stringify({ ...LINK, slogan: null })}\n`)
})

test('a broken note, a broken notes-url and an unreadable repository fail the step', async () => {
  const broken = await run({}, { files: { 'docs/content/changelog/v0.1.1.md': '# v0.1.1\n' } })
  assert.equal(broken.code, 1)
  assert.equal(broken.file, null)
  assert.ok(broken.logs.some((l) => /^::error::.*heading/.test(l)), broken.logs.join('\n'))
  const url = await run({ 'INPUT_NOTES-URL': 'http://reminders.octolab.org/{tag}/' })
  assert.equal(url.code, 2)
  for (const over of [{ 'INPUT_CATALOG-REPOSITORY': '' }, { 'INPUT_CATALOG-REPOSITORY': 'https://changelog.example.org' }, { INPUT_PROJECT: 'Reminders' }]) {
    const usage = await run(over, { stale: true })
    assert.equal(usage.code, 2, JSON.stringify(over))
    assert.equal(usage.file, null)
  }
  const stale = await run({}, { repo: null, stale: true })
  assert.equal(stale.code, 1)
  assert.equal(stale.file, null, 'a failure leaves no file of an earlier run')
  const untagged = await run({ INPUT_TAG: '', 'INPUT_SOURCE-TAG': '' }, { stale: true })
  assert.equal(untagged.code, 2)
  assert.equal(untagged.file, null, 'a usage error leaves no file of an earlier run')
  const gone = await run({}, { repo: null })
  assert.equal(gone.code, 1)
  assert.ok(gone.logs.some((l) => /^::error::.*not readable/.test(l)), gone.logs.join('\n'))
})
