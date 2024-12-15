// The check a changelog repository runs (scripts/check.mjs, changelog-action
// check), and the example changelog the package ships: written by the action
// itself from the fixture release, and kept current here.

import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { VERSION } from '../scripts/action.mjs'
import { check } from '../scripts/check.mjs'
import { cli, parse } from '../scripts/cli.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { canonical } from '../scripts/record.mjs'
import { publish } from '../scripts/publish.mjs'
import { CALLER, CALLER_ID, CATALOG, clients, png, solidPNG, TAG, world } from './fake.mjs'

const cue = await ensureCue()
const EXAMPLES = fileURLToPath(new URL('../examples/', import.meta.url))
const REGISTRY = JSON.stringify({ reminders: CALLER_ID })

// example builds the example changelog: the record and the picture the
// action writes for the fixture release, and a milestone written by hand.
async function example() {
  const w = world()
  w.files['docs/public/thumb.png'] = await solidPNG(1200, 630, [0x6d, 0x28, 0xd9])
  const quiet = () => {}
  await publish(
    {
      token: 't', githubToken: 'g', catalog: CATALOG, project: '', sourceTag: TAG, sourceSha: '', callerRepository: CALLER, repositoryId: String(CALLER_ID),
      note: 'docs/content/changelog/{tag}.md', thumb: 'docs/public/thumb.png', kind: 'service', notesUrl: 'https://reminders.octolab.org/changelog/{tag}/',
      publisher: `octomation/changelog-action@v${VERSION}`, dryRun: false,
    },
    { ...clients(w), cue, log: quiet, notice: quiet, warn: quiet, wait: async () => {} },
  )
  const files = {}
  for (const a of w.commits[0].fileChanges.additions) files[a.path] = Buffer.from(a.contents, 'base64')
  files['changelog/2026-11-30-reminders-started/index.json'] = Buffer.from(
    canonical({
      schema: 1,
      type: 'milestone',
      project: { name: 'reminders', emoji: '📅', about: 'AI-native reminders in an Obsidian vault.', url: 'https://reminders.octolab.org/', kind: 'service' },
      repository: CALLER,
      repository_id: CALLER_ID,
      milestone: 'started',
      published_at: '2026-11-30T10:00:00Z',
      slogan: 'Reminders started',
      description: null,
      links: { page: null },
      thumb: null,
      publisher: 'manual',
    }),
  )
  return files
}

// tree writes files { path: bytes } under a new directory and returns it.
function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'changelog-check-'))
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), bytes)
  }
  return root
}

const listed = (dir, base = dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listed(join(dir, e.name), base) : [join(dir, e.name).slice(base.length + 1)]))

test('examples/ is what the action writes for the fixture release (UPDATE_EXAMPLES=1 rewrites it)', async () => {
  const files = await example()
  if (process.env.UPDATE_EXAMPLES === '1') {
    rmSync(join(EXAMPLES, 'changelog'), { recursive: true, force: true })
    for (const [path, bytes] of Object.entries(files)) {
      mkdirSync(join(EXAMPLES, path, '..'), { recursive: true })
      writeFileSync(join(EXAMPLES, path), bytes)
    }
  }
  const hint = 'examples/ is stale: run UPDATE_EXAMPLES=1 npm test'
  assert.deepEqual(listed(join(EXAMPLES, 'changelog')).sort(), Object.keys(files).map((p) => p.slice('changelog/'.length)).sort(), hint)
  for (const [path, bytes] of Object.entries(files)) assert.ok(readFileSync(join(EXAMPLES, path)).equals(bytes), `${path}: ${hint}`)
})

test('the example changelog passes the check, the gate required', () => {
  const result = check(EXAMPLES, { cue, env: { PUB_CHANGELOG: REGISTRY }, gate: 'required' })
  assert.deepEqual(result, { problems: [], records: 2, projects: 1, unchecked: 0 })
})

test('each broken changelog fails with its one problem', async () => {
  const base = await example()
  const release = 'changelog/2026-12-03-reminders-v0.1.1'
  const json = (path) => JSON.parse(base[path].toString('utf8'))
  const edit = (path, change) => Buffer.from(JSON.stringify(change(json(path))))
  const cases = {
    'a stray file': [{ ...base, [`${release}/notes.md`]: Buffer.from('x') }, /2026-12-03-reminders-v0.1.1: notes.md does not belong in a record/],
    'a file in changelog/': [{ ...base, 'changelog/README.md': Buffer.from('x') }, /changelog\/README.md: only record directories belong/],
    'no index.json': [{ ...base, 'changelog/2026-12-04-x-v1.0.0/thumb.png': png(1200, 630) }, /2026-12-04-x-v1.0.0: no index.json/],
    'not JSON': [{ ...base, [`${release}/index.json`]: Buffer.from('{') }, /v0.1.1: index.json is not JSON/],
    'an unknown type': [{ ...base, [`${release}/index.json`]: edit(`${release}/index.json`, (r) => ({ ...r, type: 'news' })) }, /v0.1.1: type must be one of release, milestone, revival/],
    'another directory': [{ ...base, [`${release}/index.json`]: edit(`${release}/index.json`, (r) => ({ ...r, published_at: '2026-12-04T00:00:01Z' })) }, /the directory must be 2026-12-04-reminders-v0.1.1/],
    'thumb without the picture': [Object.fromEntries(Object.entries(base).filter(([p]) => !p.endsWith('thumb.png'))), /thumb is thumb.png, but there is no thumb.png/],
    'the picture without thumb': [{ ...base, [`${release}/index.json`]: edit(`${release}/index.json`, (r) => ({ ...r, thumb: null })) }, /thumb.png is there, but thumb is null/],
    'a picture of another size': [{ ...base, [`${release}/thumb.png`]: png(1733, 908) }, /thumb.png: 1733x908 is not 2400x1260 or 1200x630/],
    'a record the schema refuses': [{ ...base, [`${release}/index.json`]: edit(`${release}/index.json`, ({ schema: _, ...r }) => r) }, /v0.1.1: #Release:\n/],
    'a name of two repositories': [{ ...base, 'changelog/2026-11-30-reminders-started/index.json': edit('changelog/2026-11-30-reminders-started/index.json', (r) => ({ ...r, repository_id: 7 })) }, /project reminders is repository 7 in 2026-11-30-reminders-started, here 1477481831/],
  }
  for (const [what, [files, expected]] of Object.entries(cases)) {
    const root = tree(files)
    try {
      const { problems } = check(root, { cue, env: { PUB_CHANGELOG: REGISTRY } })
      assert.equal(problems.length, 1, `${what}: ${problems.join('\n')}`)
      assert.match(problems[0], expected, what)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
})

test('the gate: admitted for the id, manual records exempt, required when asked', () => {
  const root = EXAMPLES
  const run = (env, gate) => check(root, { cue, env, gate })
  assert.deepEqual(run({}, 'optional').problems, [])
  assert.equal(run({}, 'optional').unchecked, 1)
  assert.deepEqual(run({}, 'required').problems, ['PUB_CHANGELOG is not set, and --gate required needs it'])
  assert.deepEqual(run({ PUB_CHANGELOG: '{"reminders":7}' }).problems, ['changelog/2026-12-03-reminders-v0.1.1: PUB_CHANGELOG does not admit reminders from repository 1477481831'])
  assert.deepEqual(run({ PUB_CHANGELOG: '{}' }).problems.length, 1)
  assert.deepEqual(run({ PUB_CHANGELOG: 'secret=1' }).problems, ['PUB_CHANGELOG is not valid JSON'])
  assert.deepEqual(run({ PUB_CHANGELOG: '{"reminders":null}' }).problems, ['PUB_CHANGELOG holds a value that is not a repository id'])
})

test('no changelog/ is a problem', () => {
  const root = mkdtempSync(join(tmpdir(), 'changelog-check-'))
  try {
    assert.match(check(root, { cue, env: {} }).problems[0], /^changelog: no such directory/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('changelog-action check: flags and exit codes', async () => {
  assert.deepEqual(parse(['check']).opts, { command: 'check', root: '.', gate: 'optional' })
  assert.deepEqual(parse(['check', '--root', 'x', '--gate', 'required']).opts, { command: 'check', root: 'x', gate: 'required' })
  assert.deepEqual(parse(['check', '--root=x', '--gate=required']).opts, { command: 'check', root: 'x', gate: 'required' })
  for (const args of [[], ['render'], ['check', '--gate', 'optional'], ['check', '--root'], ['check', 'x']]) assert.ok(parse(args).error, args.join(' '))

  const out = []
  const err = []
  const io = { out: (m) => out.push(m), err: (m) => err.push(m), cue }
  assert.equal(await cli(['check', '--root', EXAMPLES, '--gate', 'required'], { ...io, env: { PUB_CHANGELOG: REGISTRY } }), 0)
  assert.deepEqual(out, ['changelog: 2 records, 1 projects'])
  assert.equal(await cli(['check', '--root', EXAMPLES, '--gate', 'required'], { ...io, env: {} }), 1)
  assert.match(err.at(-1), /^changelog: 1 problem\n {2}PUB_CHANGELOG is not set/)
  assert.equal(await cli(['check', '--root', EXAMPLES], { ...io, env: {} }), 0)
  assert.match(err.at(-1), /1 record\(s\) published by a workflow not checked against PUB_CHANGELOG/)
  assert.equal(await cli(['chek'], { ...io, env: {} }), 2)
})

test('the package ships the check, its command and the example', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.deepEqual(pkg.files, ['bin/', 'examples/', 'schema/', 'scripts/'])
  assert.equal(pkg.bin['changelog-action'], 'bin/changelog-action.mjs')
  assert.ok(existsSync(new URL('../bin/changelog-action.mjs', import.meta.url)))
  // a copy of the package checks the example on its own
  const root = mkdtempSync(join(tmpdir(), 'changelog-pkg-'))
  try {
    for (const f of [...pkg.files, 'package.json']) cpSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), join(root, f), { recursive: true })
    assert.deepEqual(check(join(root, 'examples'), { cue, env: { PUB_CHANGELOG: REGISTRY }, gate: 'required' }).problems, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
