// command: link, the link of the changelog for the hubs: the note of the
// release and its slogan from the workspace, no changelog repository at all.

import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { main } from '../scripts/action.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { linkSlogan } from '../scripts/link.mjs'
import { vet } from '../scripts/schema.mjs'
import { CALLER, clients, NOTE, TAG, world } from './fake.mjs'

const cue = await ensureCue()
const EXAMPLES = new URL('../examples/', import.meta.url).pathname
const EXAMPLE = join(EXAMPLES, 'link.json')
const RECORD = join(EXAMPLES, 'changelog/2026-12-03-reminders-v0.1.1/index.json')

// run runs the action with command: link in a checkout of the tag.
async function run(over = {}, { files = { 'docs/content/changelog/v0.1.1.md': NOTE }, repo, release, stale = false } = {}) {
  const ws = mkdtempSync(join(tmpdir(), 'changelog-ws-'))
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(join(ws, path, '..'), { recursive: true })
    writeFileSync(join(ws, path), bytes)
  }
  if (stale) {
    mkdirSync(join(ws, '.hub-links'))
    writeFileSync(join(ws, '.hub-links/changelog.json'), '{}\n')
  }
  const temp = mkdtempSync(join(tmpdir(), 'changelog-runner-'))
  const output = join(temp, 'output')
  writeFileSync(output, '')
  const logs = []
  const w = world(repo ? { repo: { ...world().repo, ...repo } } : {})
  if (repo === null) w.repo = null
  if (release !== undefined) w.release = release && { ...w.release, ...release }
  const { sourceClient } = clients(w)
  const env = {
    GITHUB_WORKSPACE: ws, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: CALLER, GITHUB_REF: 'refs/heads/main', 'INPUT_SOURCE-TAG': 'main',
    INPUT_COMMAND: 'link', INPUT_TAG: TAG, 'INPUT_LINK-FILE': '.hub-links/changelog.json', 'INPUT_GITHUB-TOKEN': 'g',
    'INPUT_NOTES-URL': 'https://reminders.octolab.org/changelog/{tag}/',
    ...over,
  }
  const saved = console.log
  console.log = (m) => logs.push(m)
  let code
  try {
    code = await main(env, { sourceClient, log: (m) => logs.push(m) })
  } finally {
    console.log = saved
  }
  const file = join(ws, '.hub-links/changelog.json')
  const result = { code, out: readFileSync(output, 'utf8'), logs, file: existsSync(file) ? readFileSync(file, 'utf8') : null }
  for (const d of [ws, temp]) rmSync(d, { recursive: true, force: true })
  return result
}

test('link gives the note of the release and its slogan, as the record has them', async () => {
  const r = await run()
  assert.equal(r.code, 0, r.logs.join('\n'))
  const json = '{"url":"https://reminders.octolab.org/changelog/v0.1.1/","slogan":"Deadline windows for you and your agents"}'
  assert.equal(r.out, `decision=link\nchanged=false\nlink=${json}\n`)
  assert.equal(r.file, `${json}\n`)
  assert.ok(r.logs.includes(`changelog link: ${json}`))
  // the link is the record's own links.notes and slogan
  const record = JSON.parse(readFileSync(RECORD, 'utf8'))
  assert.deepEqual(JSON.parse(json), { url: record.links.notes, slogan: record.slogan })
})

test('examples/link.json is the link of the fixture release (UPDATE_EXAMPLES=1 rewrites it) and passes #Link', async () => {
  const r = await run()
  if (process.env.UPDATE_EXAMPLES === '1') writeFileSync(EXAMPLE, `${JSON.stringify(JSON.parse(r.file), null, 2)}\n`)
  assert.deepEqual(JSON.parse(readFileSync(EXAMPLE, 'utf8')), JSON.parse(r.file), 'examples/link.json is stale: run UPDATE_EXAMPLES=1 npm test')
  assert.deepEqual(vet(cue, readFileSync(EXAMPLE, 'utf8'), '#Link'), [])
})

test('#Link takes the url alone and refuses what a hub would refuse', () => {
  const url = 'https://reminders.octolab.org/changelog/v0.1.1/'
  for (const ok of [{ url }, { url, slogan: 'Deadline windows…' }, { url, slogan: 'Wait...' }]) assert.deepEqual(vet(cue, JSON.stringify(ok), '#Link'), [], JSON.stringify(ok))
  for (const broken of [
    {},
    { slogan: 'No url' },
    { url: 'http://reminders.octolab.org/' },
    { url, slogan: 'Ends with a period.' },
    { url, slogan: '.' },
    { url, slogan: 'Non\u00A0breaking' },
    { url, slogan: 'x'.repeat(49) },
    { url, slogan: 'Extra', install: [] },
  ]) assert.notDeepEqual(vet(cue, JSON.stringify(broken), '#Link'), [], JSON.stringify(broken))
})

test('the input tag wins over source-tag, which stands in when tag is empty', async () => {
  const r = await run({ INPUT_TAG: '', 'INPUT_SOURCE-TAG': TAG })
  assert.equal(r.code, 0, r.logs.join('\n'))
  assert.match(r.out, /^decision=link\nchanged=false\nlink=\{"url":"https:\/\/reminders\.octolab\.org\/changelog\/v0\.1\.1\/"/)
})

test('no link, no file, an empty output, decision none and a green step', async (t) => {
  for (const [name, over, opts, reason] of [
    ['a prerelease', { INPUT_TAG: 'v0.1.1-rc.1' }, {}, /v0\.1\.1-rc\.1 is not a stable release tag/],
    ['a branch', { INPUT_TAG: 'main' }, {}, /main is not a stable release tag/],
    ['no notes-url', { 'INPUT_NOTES-URL': '' }, {}, /no notes-url/],
    ['a private repository', {}, { repo: { private: true, visibility: 'private' } }, /is not public/],
    ['an internal repository', {}, { repo: { private: true, visibility: 'internal' } }, /is not public/],
    ['no note for the tag', {}, { files: {} }, /no release note for v0\.1\.1/],
    ['no release on GitHub', {}, { release: null }, /has no published release v0\.1\.1/],
    ['a draft release', {}, { release: { draft: true } }, /the release is a draft/],
    ['a prerelease on GitHub', {}, { release: { prerelease: true } }, /is a prerelease on GitHub/],
    ['a stale file of an earlier run', { 'INPUT_NOTES-URL': '' }, { stale: true }, /no notes-url/],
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

test('a slogan a hub would refuse leaves the fact out, the url stays', async () => {
  // the note folds other white space into spaces; a lone period stays
  const note = NOTE.replaceAll('Deadline windows for you and your agents.', '.')
  const r = await run({}, { files: { 'docs/content/changelog/v0.1.1.md': note } })
  assert.equal(r.code, 0, r.logs.join('\n'))
  assert.equal(r.file, '{"url":"https://reminders.octolab.org/changelog/v0.1.1/"}\n')
  assert.ok(r.logs.some((l) => /^::warning::.*the link goes without it/.test(l)), r.logs.join('\n'))
  assert.equal(linkSlogan('Deadline windows'), true)
  assert.equal(linkSlogan('.'), false)
  assert.equal(linkSlogan('Non\u00a0breaking'), false)
  for (const bad of ['Hello ', ' Hello', 'Two  spaces', 'Ends.', 'x'.repeat(49), 'Tab\there']) assert.equal(linkSlogan(bad), false, bad)
  for (const good of ['Wait...', 'Deadline windows…', 'x'.repeat(48)]) assert.equal(linkSlogan(good), true, good)
  // "# v0.1.1 — Hello ." leaves "Hello " in the note: the link goes without it
  const spaced = await run({}, { files: { 'docs/content/changelog/v0.1.1.md': NOTE.replaceAll('Deadline windows for you and your agents.', 'Hello .') } })
  assert.equal(spaced.file, '{"url":"https://reminders.octolab.org/changelog/v0.1.1/"}\n')
})

test('a broken note, a broken notes-url and an unreadable repository fail the step', async () => {
  const broken = await run({}, { files: { 'docs/content/changelog/v0.1.1.md': '# v0.1.1\n' } })
  assert.equal(broken.code, 1)
  assert.equal(broken.file, null)
  assert.ok(broken.logs.some((l) => /^::error::.*heading/.test(l)), broken.logs.join('\n'))
  const url = await run({ 'INPUT_NOTES-URL': 'http://reminders.octolab.org/{tag}/' })
  assert.equal(url.code, 2)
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
