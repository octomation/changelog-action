// The check a changelog repository runs (scripts/check.mjs, changelog-action
// check), and the example changelog the package ships: written by the action
// itself from the fixture release, and kept current here. tests/fixtures/
// showcase/ is the changelog showcase of the made-up family of the contract,
// octolab/hugs schema/examples/, with a picture of the size the action takes.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { VERSION } from '../scripts/action.mjs'
import { check } from '../scripts/check.mjs'
import { cli, parse } from '../scripts/cli.mjs'
import { ensureCue } from '@octolab/hugs/cue'
import { canonical } from '../scripts/record.mjs'
import { publish } from '../scripts/publish.mjs'
import { CALLER, CALLER_ID, CATALOG, clients, png, SHOWCASE, TAG, world } from './fake.mjs'

const cue = await ensureCue()
const EXAMPLES = fileURLToPath(new URL('../examples/changelog/', import.meta.url))
const FIXTURE = fileURLToPath(new URL('./fixtures/showcase/', import.meta.url))

// example builds the example changelog: hugs.json, the announcement and the
// picture the action writes for the fixture release, and a milestone written
// by hand.
async function example() {
  // the first publication claims the name: ownership.yml is the action's too
  const w = world({ ownership: '' })
  w.files['docs/public/thumb.png'] = readFileSync(new URL('./fixtures/project/thumb.png', import.meta.url))
  const quiet = () => {}
  await publish(
    {
      token: 't', githubToken: 'g', catalog: CATALOG, project: '', sourceTag: TAG, sourceSha: '', callerRepository: CALLER, repositoryId: String(CALLER_ID),
      note: 'docs/content/changelog/{tag}.md', thumb: 'docs/public/thumb.png', kind: 'service', notesUrl: 'https://reminders.octolab.org/changelog/{tag}/',
      links: '', writtenBy: `octomation/changelog-action@v${VERSION}`, dryRun: false,
    },
    { ...clients(w), cue, log: quiet, notice: quiet, warn: quiet, wait: async () => {} },
  )
  const files = { 'hugs.json': Buffer.from(`${JSON.stringify(SHOWCASE, null, 2)}\n`) }
  for (const a of w.commits[0].fileChanges.additions) files[a.path] = Buffer.from(a.contents, 'base64')
  files['history/reminders/2026-11-30-started.json'] = Buffer.from(
    canonical({
      schema: 1,
      type: 'changelog',
      kind: 'milestone',
      project: { name: 'reminders', emoji: '📅', about: 'AI-native reminders in an Obsidian vault.', url: 'https://reminders.octolab.org/', kind: 'service' },
      repository: CALLER,
      repository_id: CALLER_ID,
      tag: null,
      sha: null,
      milestone: 'started',
      published_at: '2026-11-30T10:00:00Z',
      slogan: 'Reminders started',
      description: null,
      links: { release: null, notes: null, page: null },
      thumb: null,
      written_by: 'manual',
      neighbors: [],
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
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listed(join(dir, e.name), base) : [join(dir, e.name).slice(base.length)]))

test('examples/ is what the action writes for the fixture release (UPDATE_EXAMPLES=1 rewrites it)', async () => {
  const files = await example()
  if (process.env.UPDATE_EXAMPLES === '1') {
    rmSync(EXAMPLES, { recursive: true, force: true })
    for (const [path, bytes] of Object.entries(files)) {
      mkdirSync(join(EXAMPLES, path, '..'), { recursive: true })
      writeFileSync(join(EXAMPLES, path), bytes)
    }
  }
  const hint = 'examples/ is stale: run UPDATE_EXAMPLES=1 npm test'
  assert.deepEqual(listed(EXAMPLES).sort(), Object.keys(files).sort(), hint)
  for (const [path, bytes] of Object.entries(files)) assert.ok(readFileSync(join(EXAMPLES, path)).equals(bytes), `${path}: ${hint}`)
})

test('the example changelog passes the check', () => {
  const result = check(EXAMPLES, { cue })
  assert.deepEqual(result, { problems: [], records: 2, projects: 1 })
})

test('the changelog showcase of the made-up family passes the check', () => {
  const result = check(FIXTURE, { cue })
  assert.deepEqual(result, { problems: [], records: 4, projects: 3 })
})

test('each broken changelog fails with its one problem', async () => {
  const base = await example()
  const release = 'history/reminders/2026-12-03-v0.1.1'
  const json = (path) => JSON.parse(base[path].toString('utf8'))
  const edit = (path, change) => Buffer.from(JSON.stringify(change(json(path))))
  const at = `${release}.json`
  const started = 'history/reminders/2026-11-30-started.json'
  const cases = {
    'a stray file': [{ ...base, 'history/reminders/notes.md': Buffer.from('x') }, /history\/reminders\/notes.md: only announcements and their pictures belong in history\/reminders\//],
    'a file in history/': [{ ...base, 'history/README.md': Buffer.from('x') }, /history\/README.md: only project directories belong in history\//],
    'a directory in a project': [{ ...base, 'history/reminders/old/x.json': Buffer.from('{}') }, /history\/reminders\/old: a directory does not belong/],
    'a picture alone': [{ ...base, 'history/reminders/2026-12-04-v1.0.0.png': png(1200, 630) }, /2026-12-04-v1.0.0.png: no announcement 2026-12-04-v1.0.0.json next to the picture/],
    'not JSON': [{ ...base, [at]: Buffer.from('{') }, /v0.1.1.json: not JSON/],
    'an unknown kind': [{ ...base, [at]: edit(at, (r) => ({ ...r, kind: 'news' })) }, /v0.1.1.json: kind must be one of release, milestone, revival/],
    'another day': [{ ...base, [started]: edit(started, (r) => ({ ...r, published_at: '2026-12-01T00:00:01Z' })) }, /2026-11-30-started.json: the announcement must be history\/reminders\/2026-12-01-started.json/],
    'another project': [{ ...base, [started]: edit(started, (r) => ({ ...r, project: { ...r.project, name: 'other' } })) }, /2026-11-30-started.json: the announcement must be history\/other\/2026-11-30-started.json/],
    'thumb without the picture': [Object.fromEntries(Object.entries(base).filter(([p]) => !p.endsWith('.png'))), /thumb is 2026-12-03-v0.1.1.png, but there is no 2026-12-03-v0.1.1.png/],
    'the picture without thumb': [{ ...base, [at]: edit(at, (r) => ({ ...r, thumb: null })) }, /2026-12-03-v0.1.1.png is there, but thumb is null/],
    'a picture of another size': [{ ...base, [`${release}.png`]: png(1733, 908) }, /2026-12-03-v0.1.1.png: 1733x908 is not 2400x1260 or 1200x630/],
    'an announcement the package refuses': [{ ...base, [at]: edit(at, ({ schema: _, ...r }) => r) }, /v0.1.1.json: #ChangelogVersion:\n/],
    'an announcement of the previous contract': [{ ...base, [at]: edit(at, ({ written_by: w, ...r }) => ({ ...r, publisher: w })) }, /v0.1.1.json: #ChangelogVersion:\n/],
    'a neighbour of no known form': [{ ...base, [at]: edit(at, (r) => ({ ...r, neighbors: [{ type: 'brew', showcase: 'example/homebrew-tap', name: 'x', tag: null, url: 'https://brew.example.org/x/' }] })) }, /v0.1.1.json: #ChangelogVersion:\n/],
    'an announcement of another repository than its line': [
      { ...base, [started]: edit(started, (r) => ({ ...r, repository_id: 7 })) },
      /^history\/reminders\/2026-11-30-started.json: repository 7 does not hold reminders; ownership.yml gives it to tact-app\/reminders \(1477481831\)$/,
    ],
    // the name is the changelog's own rule: a hand-written announcement agrees with the line too
    'a release of another repository than its line': [
      { ...base, [at]: edit(at, (r) => ({ ...r, repository_id: 7 })) },
      /^history\/reminders\/2026-12-03-v0.1.1.json: repository 7 does not hold reminders; ownership.yml gives it to tact-app\/reminders \(1477481831\)$/,
    ],
    'no ownership.yml': [Object.fromEntries(Object.entries(base).filter(([p]) => p !== 'ownership.yml')), /^ownership.yml is missing; every showcase holds its names in it$/],
    'a project without its line': [{ ...base, 'ownership.yml': Buffer.from('') }, /^reminders has records but no line in ownership.yml$/],
    'a project without its line, among others': [{ ...base, 'ownership.yml': Buffer.from('other: {"7": "acme/other"}\n') }, /^reminders has records but no line in ownership.yml$/],
    'ownership.yml not of the grammar': [{ ...base, 'ownership.yml': Buffer.from('# names\nreminders: {"1477481831": "tact-app/reminders"}\n') }, /^ownership.yml:1: expected <name>: \{"<repository id>": "owner\/repo"\}$/],
    'ownership.yml with a name twice': [
      { ...base, 'ownership.yml': Buffer.from('reminders: {"1477481831": "tact-app/reminders"}\nreminders: {"1477481831": "tact-app/reminders"}\n') },
      /^ownership.yml:2: reminders appears twice$/,
    ],
  }
  for (const [what, [files, expected]] of Object.entries(cases)) {
    const root = tree(files)
    try {
      const { problems } = check(root, { cue })
      assert.equal(problems.length, 1, `${what}: ${problems.join('\n')}`)
      assert.match(problems[0], expected, what)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
})

test('the check reads no gate: PUB_CHANGELOG in the environment changes nothing', async () => {
  const io = { out: () => {}, err: () => {}, cue }
  for (const value of [undefined, '', 'secret=1', '{}', '{"reminders":7}']) {
    const env = value === undefined ? {} : { PUB_CHANGELOG: value }
    assert.equal(await cli(['check', '--root', EXAMPLES], { ...io, env }), 0, String(value))
  }
})

test('a line with no announcements is a reservation, and one repository may hold several projects', async () => {
  const base = await example()
  const lines = `reminders: {"${CALLER_ID}": "${CALLER}"}\nreminders-web: {"${CALLER_ID}": "${CALLER}"}\nzz-reserved: {"7": "acme/other"}\n`
  const root = tree({ ...base, 'ownership.yml': Buffer.from(lines) })
  try {
    assert.deepEqual(check(root, { cue }), { problems: [], records: 2, projects: 1 })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('no history/ is a problem', () => {
  const root = mkdtempSync(join(tmpdir(), 'changelog-check-'))
  try {
    assert.match(check(root, { cue }).problems[0], /^history: no such directory/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('changelog-action check: flags and exit codes', async () => {
  assert.deepEqual(parse(['check']).opts, { command: 'check', root: '.' })
  assert.deepEqual(parse(['check', '--root', 'x']).opts, { command: 'check', root: 'x' })
  assert.deepEqual(parse(['check', '--root=x']).opts, { command: 'check', root: 'x' })
  for (const args of [[], ['render'], ['check', '--root'], ['check', 'x']]) assert.ok(parse(args).error, args.join(' '))
  // the gate is gone from the check: the earlier flag is an unknown option
  assert.equal(parse(['check', '--gate', 'required']).error, 'unexpected --gate required')
  assert.equal(parse(['check', '--gate=required']).error, 'unexpected --gate=required')

  const out = []
  const err = []
  const io = { out: (m) => out.push(m), err: (m) => err.push(m), cue }
  assert.equal(await cli(['check', '--root', EXAMPLES], { ...io, env: {} }), 0)
  assert.deepEqual(out, ['changelog: 2 records, 1 projects'])
  assert.deepEqual(err, [])
  assert.equal(await cli(['check', '--root', EXAMPLES, '--gate', 'required'], { ...io, env: {} }), 2)
  assert.match(err.at(-1), /^changelog-action: unexpected --gate required\nusage:/)
  assert.equal(await cli(['chek'], { ...io, env: {} }), 2)
})

test('the package ships the check, its command, the contract and the example', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.deepEqual(pkg.files, ['dist/', 'examples/'])
  assert.equal(pkg.bin['changelog-action'], 'dist/bin/changelog-action.mjs')
  assert.ok(existsSync(new URL('../dist/bin/changelog-action.mjs', import.meta.url)))
  // a copy of the package checks the example on its own
  const root = mkdtempSync(join(tmpdir(), 'changelog-pkg-'))
  try {
    for (const f of [...pkg.files, 'package.json']) cpSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), join(root, f), { recursive: true })
    const env = { ...process.env, CUE_BIN: cue }
    const fixture = join(root, 'examples', 'changelog')
    const run = () => spawnSync(process.execPath, [join(root, pkg.bin['changelog-action']), 'check', '--root', fixture], {
      cwd: tmpdir(), encoding: 'utf8', env,
    })
    const action = () => spawnSync(process.execPath, [join(root, 'dist/scripts/action.mjs')], {
      cwd: tmpdir(), encoding: 'utf8', env: { ...env, GITHUB_WORKSPACE: root, INPUT_COMMAND: 'vet', INPUT_PATH: 'examples/changelog' },
    })
    const valid = run()
    assert.equal(valid.status, 0, valid.stderr)
    const accepted = action()
    assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr)
    assert.match(valid.stdout, /changelog: 2 records, 1 projects/)

    const history = join(fixture, 'history', 'reminders')
    const name = readdirSync(history).find((file) => file.endsWith('.json'))
    const recordPath = join(history, name)
    const invalidRecord = JSON.parse(readFileSync(recordPath, 'utf8'))
    invalidRecord.project.emoji = 'ascii'
    writeFileSync(recordPath, JSON.stringify(invalidRecord))
    const invalid = run()
    assert.equal(invalid.status, 1, invalid.stderr)
    assert.match(invalid.stderr, /#ChangelogVersion/)
    const refused = action()
    assert.equal(refused.status, 1, refused.stdout + refused.stderr)
    assert.match(refused.stdout, /#ChangelogVersion/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
