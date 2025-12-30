// command: check, the note and the picture of the workspace before the
// release exists: the record a release would get, through the rules and the
// schema of publish, with no changelog repository.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { main } from '../scripts/action.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { CALLER, CALLER_ID, clients, NOTE, png, TAG, world } from './fake.mjs'

const cue = await ensureCue()

// workspace makes a checkout with the note and the picture of the fixture.
function workspace(files = { 'docs/content/changelog/v0.1.1.md': NOTE, 'docs/public/thumb.png': png(2400, 1260) }) {
  const root = mkdtempSync(join(tmpdir(), 'changelog-ws-'))
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), bytes)
  }
  return root
}

// run runs the action with command: check and no changelog repository at all.
async function run(over = {}, { files, repo, fetch, contents, showcase } = {}) {
  const ws = workspace(files)
  const temp = mkdtempSync(join(tmpdir(), 'changelog-runner-'))
  const output = join(temp, 'output')
  writeFileSync(output, '')
  const logs = []
  const w = world(repo ? { repo } : {})
  const fake = clients(w).sourceClient
  // contents answers the contents API for ownership.yml of a private showcase
  const sourceClient = {
    rest: async (method, path) => {
      if (contents && path.endsWith('/contents/ownership.yml')) return contents(path)
      // the changelog repository itself, readable with the token or not
      if (path === '/repos/octolab/changelog') return showcase ?? null
      return fake.rest(method, path)
    },
  }
  const env = {
    GITHUB_WORKSPACE: ws, GITHUB_OUTPUT: output, RUNNER_TEMP: temp, GITHUB_REPOSITORY: CALLER, GITHUB_REPOSITORY_ID: String(CALLER_ID),
    GITHUB_REF: `refs/tags/${TAG}`, GITHUB_SHA: 'f'.repeat(40),
    INPUT_COMMAND: 'check', 'INPUT_SOURCE-TAG': TAG, INPUT_NOTE: 'docs/content/changelog/{tag}.md', INPUT_THUMB: 'docs/public/thumb.png',
    'INPUT_GITHUB-TOKEN': 'g', 'INPUT_NOTES-URL': 'https://reminders.octolab.org/changelog/{tag}/', 'INPUT_DRY-RUN': 'false',
    ...over,
  }
  const saved = console.log
  console.log = (m) => logs.push(m)
  let code
  try {
    code = await main(env, { sourceClient, cue, log: (m) => logs.push(m), fetch: fetch ?? (async () => assert.fail('check read a showcase')) })
  } finally {
    console.log = saved
  }
  const out = readFileSync(output, 'utf8')
  const cleanup = () => [ws, temp].forEach((d) => rmSync(d, { recursive: true, force: true }))
  return { code, out, logs, cleanup }
}

test('check gives the title and the body file without a token or a release', async () => {
  const r = await run()
  try {
    assert.equal(r.code, 0, r.logs.join('\n'))
    const m = /^decision=pass\nchanged=false\nproject=reminders\ntitle=v0\.1\.1 — Deadline windows for you and your agents\.\nbody-file=(.+)\n$/.exec(r.out)
    assert.ok(m, r.out)
    assert.equal(readFileSync(m[1], 'utf8'), 'The body is not announced.\n')
    // the record it checked is logged, as publish logs it, with the commit of the tag
    assert.match(r.logs.join('\n'), /"sha": "f{40}"/)
    assert.match(r.logs.join('\n'), /"written_by": "octomation\/changelog-action@v\d+\.\d+\.\d+"/)
    assert.match(r.logs.join('\n'), /"type": "changelog",\n {2}"kind": "release"/)
    assert.match(r.logs.join('\n'), /"thumb": "\d{4}-\d{2}-\d{2}-v0\.1\.1\.png"/)
    assert.match(r.logs.join('\n'), /"neighbors": \[\]/)
  } finally {
    r.cleanup()
  }
})

test('check takes the kind from the repository as the release would, and warns where the release would', async () => {
  const repo = { id: CALLER_ID, full_name: CALLER, description: '📅 AI-native reminders in an Obsidian vault.', homepage: 'https://reminders.octolab.org/', private: false, visibility: 'public' }
  for (const [topics, isTemplate, kind, warning] of [
    [['kind--cli'], false, 'cli', null],
    [[], true, 'template', null],
    [['kind--service'], true, null, /tact-app\/reminders: project\.kind: form error kind-against-template-flag \(service\)/],
  ]) {
    const r = await run({}, { repo: { ...repo, topics, is_template: isTemplate } })
    try {
      assert.equal(r.code, 0, r.logs.join('\n'))
      const logs = r.logs.join('\n')
      assert.match(logs, new RegExp(`"url": "https://reminders\\.octolab\\.org/",\n {4}"kind": ${kind === null ? 'null' : `"${kind}"`}\n {2}\\}`))
      if (warning) assert.match(logs, warning)
      else assert.doesNotMatch(logs, /project\.kind/)
    } finally {
      r.cleanup()
    }
  }
})

test('check refuses what the release would be refused for, or announce without', async () => {
  const cases = [
    [{}, { files: { 'docs/content/changelog/v0.1.1.md': NOTE } }, /docs\/public\/thumb.png: no picture/],
    [{}, { files: { 'docs/content/changelog/v0.1.1.md': NOTE, 'docs/public/thumb.png': png(1733, 908) } }, /thumb.png: 1733x908 is not/],
    [{}, { files: { 'docs/public/thumb.png': png(2400, 1260) } }, /no release note for v0.1.1/],
    [{}, { files: { 'docs/content/changelog/v0.1.1.md': '# v0.1.1 — Ends with two periods.. And this slogan is far too long to be one.\n' } }, /the limit is 48/],
    [{ 'INPUT_NOTES-URL': 'https:///{tag}' }, {}, /notes-url https:\/\/\/v0.1.1 is not a plain https URL/],
    [{ 'INPUT_SOURCE-TAG': 'v0.2.0-rc.1' }, {}, /check takes a stable release tag/],
    [{ INPUT_KIND: 'plugin' }, {}, /kind plugin is not one of/],
    [{ GITHUB_REPOSITORY_ID: '42' }, {}, /but the workflow runs in repository 42/],
    [{ INPUT_COMMAND: 'announce' }, {}, /command must be publish or check/],
  ]
  for (const [env, opts, expected] of cases) {
    const r = await run(env, opts)
    try {
      assert.notEqual(r.code, 0, String(expected))
      assert.match(r.logs.join('\n'), expected)
      // a refusal sets decision refuse (exit 1); a usage error, nothing (exit 2)
      assert.equal(r.out, r.code === 1 ? 'decision=refuse\nchanged=false\n' : '', String(expected))
    } finally {
      r.cleanup()
    }
  }
})

test('check drops from the card what the schema would refuse, with a warning, as publish does', async () => {
  const r = await run({}, { repo: { id: CALLER_ID, full_name: CALLER, description: 'ℹ️ Info.', homepage: 'https:///' } })
  try {
    assert.equal(r.code, 0)
    const log = r.logs.join('\n')
    assert.match(log, /^::warning title=changelog-action::.*does not start with an emoji the schema takes/m)
    assert.match(log, /^::warning title=changelog-action::.*is not a plain https URL with a host/m)
    assert.match(log, /"url": null/)
  } finally {
    r.cleanup()
  }
})

test('an empty thumb input checks a release without a picture', async () => {
  const r = await run({ INPUT_THUMB: '' }, { files: { 'docs/content/changelog/v0.1.1.md': NOTE } })
  try {
    assert.equal(r.code, 0, r.logs.join('\n'))
    assert.match(r.logs.join('\n'), /"thumb": null/)
  } finally {
    r.cleanup()
  }
})

// --- the early check of the name: ownership.yml of the changelog repository

const OWNED = `reminders: {"${CALLER_ID}": "${CALLER}"}\n`
const raw = (text, status = 200) => {
  const calls = []
  const fetch = async (url) => (calls.push(url), { ok: status === 200, status, text: async () => text })
  return { fetch, calls }
}

test('check with catalog-repository says the name is yours, from the public file without a token', async () => {
  const { fetch, calls } = raw(OWNED)
  const r = await run({ 'INPUT_CATALOG-REPOSITORY': 'octolab/changelog' }, { fetch })
  try {
    assert.equal(r.code, 0, r.logs.join('\n'))
    assert.deepEqual(calls, ['https://raw.githubusercontent.com/octolab/changelog/HEAD/ownership.yml'])
    assert.ok(r.logs.includes('octolab/changelog: reminders: yours'))
    assert.ok(!r.logs.some((l) => l.startsWith('::notice')))
  } finally {
    r.cleanup()
  }
})

test('check with catalog-repository says a free name is claimed by the first publication', async () => {
  for (const text of ['', 'alpha: {"5": "acme/alpha"}\n']) {
    const r = await run({ 'INPUT_CATALOG-REPOSITORY': 'octolab/changelog' }, { fetch: raw(text).fetch })
    try {
      assert.equal(r.code, 0, r.logs.join('\n'))
      assert.ok(r.logs.includes('octolab/changelog: reminders: free, claimed by the first publication; a maintainer can reserve it now'), r.logs.join('\n'))
      assert.ok(!r.logs.some((l) => l.startsWith('::')), r.logs.join('\n'))
    } finally {
      r.cleanup()
    }
  }
})

test('check with catalog-repository refuses a name held by another repository', async () => {
  const r = await run({ 'INPUT_CATALOG-REPOSITORY': 'octolab/changelog' }, { fetch: raw('reminders: {"7": "octolab/reminders"}\n').fetch })
  try {
    assert.equal(r.code, 1)
    assert.equal(r.out, 'decision=refuse\nchanged=false\n')
    assert.ok(r.logs.includes('::error::octolab/changelog: reminders: held by octolab/reminders (repository 7)'), r.logs.join('\n'))
  } finally {
    r.cleanup()
  }
})

test('check reads ownership.yml of a private changelog repository through the API with the github-token', async () => {
  const calls = []
  const contents = async (path) => (calls.push(path), { type: 'file', encoding: 'base64', content: Buffer.from(OWNED).toString('base64') })
  const r = await run({ 'INPUT_CATALOG-REPOSITORY': 'octolab/changelog' }, { fetch: raw('404: Not Found', 404).fetch, contents })
  try {
    assert.equal(r.code, 0, r.logs.join('\n'))
    assert.deepEqual(calls, ['/repos/octolab/changelog/contents/ownership.yml'])
    assert.ok(r.logs.includes('octolab/changelog: reminders: yours'))
  } finally {
    r.cleanup()
  }
})

test('check warns when ownership.yml is not readable, and passes nothing silently', async () => {
  const offline = async () => {
    throw new Error('getaddrinfo ENOTFOUND')
  }
  const denied = async () => {
    throw Object.assign(new Error('GET contents: 404'), { status: 404 })
  }
  const W = '::warning title=changelog-action::'
  const cases = [
    // the token sees no such repository: a private showcase it cannot read
    [{ fetch: raw('404: Not Found', 404).fetch }, `${W}not checked: ownership.yml of octolab/changelog is not readable`],
    [{ fetch: offline, contents: denied }, `${W}not checked: ownership.yml of octolab/changelog is not readable`],
  ]
  for (const [opts, expected] of cases) {
    const r = await run({ 'INPUT_CATALOG-REPOSITORY': 'octolab/changelog' }, opts)
    try {
      assert.equal(r.code, 0, r.logs.join('\n'))
      assert.ok(r.logs.includes(expected), r.logs.join('\n'))
    } finally {
      r.cleanup()
    }
  }
})

test('check refuses an ownership.yml that breaks the grammar, as the publication would', async () => {
  const r = await run({ 'INPUT_CATALOG-REPOSITORY': 'octolab/changelog' }, { fetch: raw('reminders: 1\n').fetch })
  try {
    assert.equal(r.code, 1)
    assert.equal(r.out, 'decision=refuse\nchanged=false\n')
    assert.ok(r.logs.includes('::error::octolab/changelog: ownership.yml:1: expected <name>: {"<repository id>": "owner/repo"}'), r.logs.join('\n'))
  } finally {
    r.cleanup()
  }
})

test('check warns that a readable changelog repository has no ownership.yml', async () => {
  const r = await run({ 'INPUT_CATALOG-REPOSITORY': 'octolab/changelog' }, { fetch: raw('404: Not Found', 404).fetch, contents: async () => null, showcase: { id: 1, full_name: 'octolab/changelog' } })
  try {
    assert.equal(r.code, 0, r.logs.join('\n'))
    assert.ok(r.logs.includes('::warning title=changelog-action::octolab/changelog: ownership.yml is missing; every showcase holds its names in it'), r.logs.join('\n'))
  } finally {
    r.cleanup()
  }
})

test('check without catalog-repository reads no changelog repository; a malformed one is a usage error', async () => {
  const r = await run()
  try {
    assert.equal(r.code, 0)
    assert.deepEqual(r.logs.filter((l) => /ownership|not checked/.test(l)), ['ownership.yml is not checked: no catalog-repository'])
  } finally {
    r.cleanup()
  }
  const bad = await run({ 'INPUT_CATALOG-REPOSITORY': 'changelog' })
  try {
    assert.equal(bad.code, 2)
    assert.match(bad.logs.join('\n'), /catalog-repository changelog is not owner\/name/)
  } finally {
    bad.cleanup()
  }
})

test('the shipped action checks a release from another directory with its own CUE files', t => {
  const root = workspace()
  t.after(() => rmSync(root, { recursive: true, force: true }))
  cpSync(new URL('../dist/', import.meta.url), join(root, 'dist'), { recursive: true })
  const mock = join(root, 'fixture.mjs')
  writeFileSync(mock, `globalThis.fetch = async () => Response.json(${JSON.stringify(world().repo)})\n`)
  const run = () => spawnSync(process.execPath, ['--import', mock, join(root, 'dist/scripts/action.mjs')], {
    cwd: tmpdir(), encoding: 'utf8',
    env: {
      PATH: process.env.PATH, CUE_BIN: cue, RUNNER_TEMP: root, GITHUB_WORKSPACE: root,
      GITHUB_REPOSITORY: CALLER, GITHUB_REPOSITORY_ID: String(CALLER_ID),
      INPUT_COMMAND: 'check', 'INPUT_SOURCE-TAG': TAG,
    },
  })
  const valid = run()
  assert.equal(valid.status, 0, valid.stdout + valid.stderr)
  assert.match(valid.stdout, /"type": "changelog"/)
  writeFileSync(join(root, 'dist/schema/hugs/restrict.cue'), 'package hugs\n#ChangelogVersion: {added!: string}\n')
  const invalid = run()
  assert.equal(invalid.status, 1)
  assert.match(invalid.stdout + invalid.stderr, /added: field is required/)
})
