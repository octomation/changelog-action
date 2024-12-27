// changelog-action preview: command check on a working copy, before the
// release exists, from the command line: the newest note by default, the
// repository from origin, the warnings of the card, and a refusal of what
// the announcement would refuse. The repository on GitHub is a fake.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { cli, newestTag, originOf } from '../scripts/cli.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { CALLER, CALLER_ID, NOTE, png } from './fake.mjs'

const cue = await ensureCue()

function workspace(files) {
  const root = mkdtempSync(join(tmpdir(), 'changelog-preview-'))
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), bytes)
  }
  return root
}

const repo = (over = {}) => ({ rest: async () => ({ id: CALLER_ID, full_name: CALLER, description: '📅 AI-native reminders.', homepage: 'https://reminders.octolab.org/', ...over }) })

async function preview(args, { sourceClient = repo() } = {}) {
  const out = []
  const err = []
  const code = await cli(['preview', ...args], { env: {}, out: (m) => out.push(m), err: (m) => err.push(m), cue, sourceClient })
  return { code, out: out.join('\n'), err: err.join('\n') }
}

test('newestTag takes the newest stable note the pattern finds', () => {
  const root = workspace({
    'docs/content/changelog/v0.9.1.md': 'x',
    'docs/content/changelog/v0.10.0.md': 'x',
    'docs/content/changelog/v1.0.0-rc.1.md': 'x',
    'docs/content/changelog/index.mdx': 'x',
    'notes/v2.0.0/index.md': 'x',
    'notes/v3.0.0/other.md': 'x',
  })
  try {
    assert.equal(newestTag(root), 'v0.10.0')
    assert.equal(newestTag(root, 'notes/{tag}/index.md'), 'v2.0.0', 'a directory of a tag counts when the note is there')
    assert.equal(newestTag(root, 'none/{tag}.md'), null)
    assert.equal(newestTag(root, 'docs/content/changelog/notes.md'), null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('originOf reads owner/name of origin on github.com only', () => {
  const root = mkdtempSync(join(tmpdir(), 'changelog-origin-'))
  try {
    execFileSync('git', ['init', '-q', root])
    assert.equal(originOf(root), null)
    execFileSync('git', ['-C', root, 'remote', 'add', 'origin', 'git@github.com:tact-app/reminders.git'])
    assert.equal(originOf(root), 'tact-app/reminders')
    execFileSync('git', ['-C', root, 'remote', 'set-url', 'origin', 'https://gitlab.com/tact-app/reminders.git'])
    assert.equal(originOf(root), null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('preview prints the announcement of the newest note and passes', async () => {
  const root = workspace({ 'docs/content/changelog/v0.1.1.md': NOTE, 'docs/public/thumb.png': png(2400, 1260) })
  try {
    const r = await preview(['--root', root, '--repository', CALLER, '--notes-url', 'https://reminders.octolab.org/changelog/{tag}/'])
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /"tag": "v0\.1\.1"/)
    assert.match(r.out, /"notes": "https:\/\/reminders\.octolab\.org\/changelog\/v0\.1\.1\/"/)
    assert.match(r.out, /preview: history\/reminders\/\d{4}-\d{2}-\d{2}-v0\.1\.1\.json would be announced for tact-app\/reminders v0\.1\.1$/)
    assert.equal(r.err, '')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('preview names what the card goes without, as warnings', async () => {
  const root = workspace({ 'docs/content/changelog/v0.1.1.md': NOTE, 'docs/public/thumb.png': png(1200, 630) })
  try {
    const r = await preview(['--root', root, '--repository', CALLER, '--tag', 'v0.1.1'], { sourceClient: repo({ description: 'AI-native reminders.', homepage: 'http://x' }) })
    assert.equal(r.code, 0, r.err)
    assert.match(r.err, /^warning: .*does not start with an emoji/m)
    assert.match(r.err, /^warning: .*not a plain https URL/m)
    assert.match(r.out, /with 2 warnings$/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("preview --thumb '' checks no picture and leaves no file behind", async () => {
  const root = workspace({ 'docs/content/changelog/v0.1.1.md': NOTE })
  try {
    const before = new Set(readdirSync(tmpdir()).filter((f) => f.startsWith('changelog-action-preview-')))
    const r = await preview(['--root', root, '--repository', CALLER, '--thumb', ''])
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /"thumb": null/)
    assert.deepEqual(readdirSync(tmpdir()).filter((f) => f.startsWith('changelog-action-preview-') && !before.has(f)), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('preview refuses what the announcement would refuse, and says what is missing', async () => {
  const root = workspace({ 'docs/content/changelog/v0.1.1.md': NOTE })
  try {
    let r = await preview(['--root', root, '--repository', CALLER])
    assert.equal(r.code, 1)
    assert.match(r.err, /^changelog-action: refused: docs\/public\/thumb\.png: no picture/)
    r = await preview(['--root', root, '--repository', CALLER, '--tag', 'v0.2.0', '--thumb', 'docs/public/thumb.png'])
    assert.equal(r.code, 1)
    assert.match(r.err, /no release note for v0\.2\.0/)
    r = await preview(['--root', join(root, 'docs'), '--repository', CALLER])
    assert.equal(r.code, 2, 'no note to take')
    assert.match(r.err, /pass --tag vX\.Y\.Z/)
    r = await preview(['--root', root])
    assert.equal(r.code, 2, 'no origin')
    assert.match(r.err, /pass --repository OWNER\/NAME/)
    r = await preview(['--root', root, '--gate', 'required'])
    assert.equal(r.code, 2)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('preview --catalog-repository says where the name stands in ownership.yml of the changelog', async () => {
  const root = workspace({ 'docs/content/changelog/v0.1.1.md': NOTE, 'docs/public/thumb.png': png(2400, 1260) })
  const file = (text) => async () => ({ ok: true, text: async () => text })
  const run = async (fetch) => {
    const out = []
    const err = []
    const code = await cli(['preview', '--root', root, '--repository', CALLER, '--catalog-repository', 'octolab/changelog'], { env: {}, out: (m) => out.push(m), err: (m) => err.push(m), cue, sourceClient: repo(), fetch })
    return { code, out: out.join('\n'), err: err.join('\n') }
  }
  try {
    let r = await run(file(`reminders: {"${CALLER_ID}": "${CALLER}"}\n`))
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /^octolab\/changelog: reminders: yours$/m)
    r = await run(file(''))
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /^octolab\/changelog: reminders: free, claimed by the first publication/m)
    r = await run(file('reminders: {"42": "acme/other"}\n'))
    assert.equal(r.code, 1)
    assert.match(r.err, /^changelog-action: refused: octolab\/changelog: reminders: held by acme\/other \(repository 42\)$/m)
    r = await run(async () => {
      throw new Error('offline')
    })
    assert.equal(r.code, 0, r.err)
    assert.match(r.err, /^warning: not checked: ownership\.yml of octolab\/changelog is not readable$/m)
    r = await preview(['--root', root, '--repository', CALLER])
    assert.match(r.out, /^ownership\.yml is not checked: no catalog-repository$/m)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('preview prints the warnings that came before a refusal', async () => {
  const root = workspace({ 'docs/content/changelog/v0.1.1.md': NOTE, 'docs/public/thumb.png': png(2400, 1260) })
  try {
    const out = []
    const err = []
    const code = await cli(['preview', '--root', root, '--repository', CALLER, '--catalog-repository', 'octolab/changelog'], {
      env: {},
      out: (m) => out.push(m),
      err: (m) => err.push(m),
      cue,
      sourceClient: repo({ description: 'AI-native reminders.' }),
      fetch: async () => ({ ok: true, text: async () => 'reminders: {"42": "acme/other"}\n' }),
    })
    assert.equal(code, 1)
    const text = err.join('\n')
    assert.match(text, /^warning: .*does not start with an emoji/m)
    assert.match(text, /^changelog-action: refused: .*held by acme\/other/m)
    assert.ok(text.indexOf('warning:') < text.indexOf('refused:'), 'the warning comes first')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
