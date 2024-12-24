import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

import { ensureCue } from '../scripts/cue.mjs'
import { RefusedError } from '../scripts/errors.mjs'
import { publish } from '../scripts/publish.mjs'
import { SCHEMA, vet } from '../scripts/schema.mjs'
import { CALLER, CALLER_ID, CATALOG, clients, forbidden, png, SHA, TAG, world } from './fake.mjs'

const cue = await ensureCue()

function run(w, over = {}) {
  const logs = []
  const warnings = []
  const opts = {
    token: 't',
    githubToken: 'g',
    catalog: CATALOG,
    project: '',
    sourceTag: TAG,
    sourceSha: '',
    callerRepository: CALLER,
    repositoryId: String(CALLER_ID),
    note: 'docs/content/changelog/{tag}.md',
    thumb: 'docs/public/thumb.png',
    kind: 'service',
    notesUrl: 'https://reminders.octolab.org/changelog/{tag}/',
    links: '',
    writtenBy: 'octomation/changelog-action@v0.2.2',
    dryRun: false,
    ...over,
  }
  const deps = {
    ...clients(w),
    cue,
    log: (m) => logs.push(m),
    notice: (m) => logs.push(`notice: ${m}`),
    warn: (m) => warnings.push(m),
    wait: async () => {},
  }
  return { result: publish(opts, deps), logs, warnings }
}

const FILE = '2026-12-03-v0.1.1.json'
const PATH = `history/reminders/${FILE}`

// LINKS are the links of the other channels of the release, as cd.hub.yml
// collects them: the neighbours of the synthetic family of the contract.
const LINKS = [
  { type: 'install', showcase: 'example/install', name: 'reminders', tag: TAG, since: 'v0.1.0', platforms: ['darwin/arm64', 'linux/amd64'] },
  { type: 'brew', showcase: 'example/homebrew-tap', name: 'reminders', tag: TAG, package: 'formula', service: true },
]

const written = (w, i = 0) => JSON.parse(Buffer.from(w.commits[0].fileChanges.additions[i].contents, 'base64').toString('utf8'))

test('publishes the announcement and its picture in one commit', async () => {
  const w = world()
  const { result, warnings } = run(w, { links: JSON.stringify(LINKS) })
  const out = await result
  assert.equal(out.decision, 'publish')
  assert.equal(out.changed, true)
  assert.equal(out.path, PATH)
  assert.deepEqual(warnings, [])
  assert.equal(w.commits.length, 1)
  const c = w.commits[0]
  assert.equal(c.message.headline, 'chore(changelog): announce reminders v0.1.1')
  assert.match(c.message.body, /^Deadline windows for you and your agents\n\nSource: tact-app\/reminders@0123.*\nWritten-by: octomation\/changelog-action@v0.2.2$/s)
  assert.deepEqual(c.fileChanges.additions.map((a) => a.path), [PATH, 'history/reminders/2026-12-03-v0.1.1.png'])
  assert.deepEqual(written(w), {
    schema: 1,
    type: 'changelog',
    kind: 'release',
    project: { name: 'reminders', emoji: '📅', about: 'AI-native reminders in an Obsidian vault.', url: 'https://reminders.octolab.org/', kind: 'service' },
    repository: CALLER,
    repository_id: CALLER_ID,
    tag: TAG,
    sha: SHA,
    milestone: null,
    published_at: '2026-12-03T09:12:44Z',
    slogan: 'Deadline windows for you and your agents',
    description: 'Track active deadlines in a local Markdown vault.',
    links: { release: `https://github.com/${CALLER}/releases/tag/${TAG}`, notes: 'https://reminders.octolab.org/changelog/v0.1.1/', page: null },
    thumb: '2026-12-03-v0.1.1.png',
    written_by: 'octomation/changelog-action@v0.2.2',
    neighbors: LINKS,
  })
})

test('the written bytes are canonical and pass #ChangelogVersion of the package', async () => {
  const w = world()
  await run(w, { links: JSON.stringify(LINKS) }).result
  const text = Buffer.from(w.commits[0].fileChanges.additions[0].contents, 'base64').toString('utf8')
  assert.match(text, /\\ud83d\\udcc5/)
  assert.ok(text.endsWith('}\n'))
  assert.deepEqual(vet(cue, text, '#ChangelogVersion'), [])
})

test('without links and without notes-url the announcement says so with [] and null', async () => {
  const w = world()
  await run(w, { notesUrl: '', thumb: '' }).result
  const record = written(w)
  assert.deepEqual(record.neighbors, [])
  assert.equal(record.links.notes, null)
  assert.equal(record.thumb, null)
  assert.equal(w.commits[0].fileChanges.additions.length, 1)
})

test('a second run of the same release is unchanged and writes nothing', async () => {
  const w = world()
  await run(w).result
  const bytes = Buffer.from(w.commits[0].fileChanges.additions[0].contents, 'base64')
  w.records.reminders = { [FILE]: bytes }
  const { result, warnings } = run(w)
  const out = await result
  assert.equal(out.decision, 'unchanged')
  assert.equal(out.path, PATH)
  assert.equal(w.commits.length, 1)
  assert.deepEqual(warnings, [])
})

test('an announcement of the release on another day still counts, and a hand edit stays', async () => {
  const w = world()
  await run(w).result
  const record = written(w)
  record.slogan = 'Edited by the owner'
  w.records.reminders = { '2026-12-04-v0.1.1.json': Buffer.from(JSON.stringify(record)) }
  const { result, warnings } = run(w)
  assert.equal((await result).decision, 'unchanged')
  assert.match(warnings[0], /history\/reminders\/2026-12-04-v0.1.1.json differs from this run's announcement; it stays/)
})

test('an announcement of the tag from another commit is frozen', async () => {
  const w = world({ records: { reminders: { [FILE]: Buffer.from(JSON.stringify({ repository_id: CALLER_ID, sha: 'f'.repeat(40) })) } } })
  await assert.rejects(run(w).result, /already announces reminders v0.1.1 .* frozen/)
})

test('another project, or another key of the project, is not a match', async () => {
  const w = world({
    records: {
      'old-reminders': { [FILE]: Buffer.from('{}') },
      reminders: { '2026-12-03-v0.1.10.json': Buffer.from(JSON.stringify({ project: { name: 'reminders' }, repository_id: CALLER_ID, sha: SHA })) },
    },
  })
  assert.equal((await run(w).result).decision, 'publish')
})

test('a dry run decides without writing', async () => {
  const w = world()
  const out = await run(w, { dryRun: true }).result
  assert.equal(out.decision, 'publish')
  assert.equal(out.changed, false)
  assert.equal(w.commits.length, 0)
})

test('a prerelease tag is skipped before any call', async () => {
  const out = await run(world(), { sourceTag: 'v0.2.0-rc.1' }).result
  assert.equal(out.decision, 'skip')
})

test('a release marked prerelease on GitHub is skipped', async () => {
  const w = world({ release: { draft: false, prerelease: true, published_at: '2026-12-03T09:12:44Z' } })
  assert.equal((await run(w).result).decision, 'skip')
})

test('the release checks of skills-action', async () => {
  await assert.rejects(run(world({ tagRef: { object: { type: 'commit', sha: SHA } } })).result, /lightweight tag/)
  await assert.rejects(run(world({ tagObj: { tag: TAG, object: { type: 'commit', sha: SHA }, verification: { verified: false, reason: 'unsigned' } } })).result, /not verified \(unsigned\)/)
  await assert.rejects(run(world({ release: null })).result, /no published release/)
  await assert.rejects(run(world({ release: { draft: true } })).result, /draft/)
  await assert.rejects(run(world(), { sourceSha: 'e'.repeat(40) }).result, /but the workflow runs on/)
})

test('the repository id of the workflow must be the repository read', async () => {
  await assert.rejects(run(world(), { repositoryId: '42' }).result, /has id 1477481831, but the workflow runs in repository 42/)
})

test('the gate refuses an unknown project with the command that admits it', async () => {
  const w = world({ variables: [{ name: 'PUB_CHANGELOG', value: '{}' }] })
  await assert.rejects(run(w).result, (err) => err instanceof RefusedError && /does not admit reminders .*gh variable get PUB_CHANGELOG --org octolab/.test(err.message))
  assert.equal(w.commits.length, 0)
})

test('the gate refuses a name held by another repository', async () => {
  const w = world({ variables: [{ name: 'PUB_CHANGELOG', value: '{"reminders":7}' }] })
  await assert.rejects(run(w).result, /admits reminders for another repository/)
})

test('the gate refuses without the variable, and fails on a token that cannot read it', async () => {
  await assert.rejects(run(world({ variables: [] })).result, /has no PUB_CHANGELOG.*shares it with the changelog repository: gh api -X PUT .*\. If it has none, the owner creates it with the first project: .*gh api -X POST .*\. Then run the job again\.$/s)
  await assert.rejects(run(world({ variablesError: forbidden() })).result, /cannot read the organization variables/)
})

test('a failure to read the gate refuses: nothing unchecked is written', async () => {
  const w = world({ variablesError: Object.assign(new Error('socket hang up'), { status: 0 }) })
  await assert.rejects(run(w).result, /could not be read \(no response\); run the job again/)
  assert.equal(w.commits.length, 0)
})

test('a malformed registry never reaches the log', async () => {
  for (const value of ['secretproject=5', '{"secretproject":"x","reminders":1477481831}']) {
    const w = world({ variables: [{ name: 'PUB_CHANGELOG', value }] })
    await assert.rejects(run(w).result, (err) => !err.message.includes('secretproject') && /PUB_CHANGELOG (is not valid JSON|holds a value)/.test(err.message))
  }
})

test('PUB_CHANGELOG is found on a later page of the variables', async () => {
  const filler = Array.from({ length: 40 }, (_, i) => ({ name: `PUB_X${i}`, value: 'x' }))
  const w = world({ variables: [...filler, { name: 'PUB_CHANGELOG', value: JSON.stringify({ reminders: CALLER_ID }) }] })
  assert.equal((await run(w).result).decision, 'publish')
})

test('a tag ref pointing at the signed object of another tag is refused', async () => {
  const w = world({ tagObj: { tag: 'v9.9.9', object: { type: 'commit', sha: SHA }, verification: { verified: true } } })
  await assert.rejects(run(w).result, /points at the tag object of v9.9.9/)
})

test('two announcements of one release, or one that is not readable, are left to the owner', async () => {
  const bytes = Buffer.from(JSON.stringify({ repository_id: CALLER_ID, sha: SHA }))
  await assert.rejects(run(world({ records: { reminders: { [FILE]: bytes, '2026-12-04-v0.1.1.json': bytes } } })).result, /holds 2 announcements/)
  await assert.rejects(run(world({ records: { reminders: { [FILE]: Buffer.from('not json') } } })).result, /history\/reminders\/2026-12-03-v0.1.1.json is not a readable announcement/)
  await assert.rejects(run(world({ records: { reminders: { [FILE]: Buffer.from('{}') } } })).result, /is not a readable announcement/)
})

test('a tree too large to list is refused', async () => {
  await assert.rejects(run(world({ records: { x: {} }, truncated: true })).result, /too large to list/)
})

test('retries run out, and another GraphQL error is not retried', async () => {
  await assert.rejects(run(world({ stale: 10 })).result, /kept moving; 5 attempts failed/)
  const w = world({ graphqlError: Object.assign(new Error('graphql: 200 FORBIDDEN'), { graphql: [{ type: 'FORBIDDEN' }] }) })
  await assert.rejects(run(w).result, /FORBIDDEN/)
  assert.equal(w.commits.length, 0)
})

test('an emoji the schema would refuse is dropped with a warning, and spaces collapse', async () => {
  const w = world({ repo: { id: CALLER_ID, full_name: CALLER, description: 'ℹ️ Two  spaces here.', homepage: 'http://insecure.example/' } })
  const { result, warnings } = run(w)
  await result
  const record = JSON.parse(Buffer.from(w.commits[0].fileChanges.additions[0].contents, 'base64').toString('utf8'))
  assert.equal(record.project.emoji, null)
  assert.equal(record.project.about, 'Two spaces here.')
  assert.equal(record.project.url, null)
  assert.match(warnings[0], /is not one the schema takes/)
})

test('an unknown kind is a usage error', async () => {
  await assert.rejects(run(world(), { kind: 'plugin' }).result, (err) => err.constructor.name === 'UsageError')
})

test('the gate never logs the registry', async () => {
  const w = world({ variables: [{ name: 'PUB_CHANGELOG', value: JSON.stringify({ secretproject: 5, reminders: CALLER_ID }) }] })
  const { result, logs, warnings } = run(w)
  await result
  assert.ok(![...logs, ...warnings].some((l) => l.includes('secretproject')))
})

test('a stale head is retried', async () => {
  const w = world({ stale: 2 })
  assert.equal((await run(w).result).decision, 'publish')
  assert.equal(w.commits.length, 1)
})

test('a picture of another size, or none, goes without a picture', async () => {
  for (const files of [{ 'docs/public/thumb.png': png(1733, 908) }, {}]) {
    const w = world()
    w.files = { 'docs/content/changelog/v0.1.1.md': w.files['docs/content/changelog/v0.1.1.md'], ...files }
    const { result, warnings } = run(w)
    assert.equal((await result).decision, 'publish')
    assert.equal(w.commits[0].fileChanges.additions.length, 1)
    assert.match(warnings[0], /without a picture/)
  }
})

test('a description without an emoji goes without one, and the kind defaults by name', async () => {
  const w = world({ repo: { id: CALLER_ID, full_name: CALLER, description: 'Plain words.', homepage: '' } })
  const { result, warnings } = run(w, { kind: '' })
  await result
  const record = JSON.parse(Buffer.from(w.commits[0].fileChanges.additions[0].contents, 'base64').toString('utf8'))
  assert.deepEqual(record.project, { name: 'reminders', emoji: null, about: 'Plain words.', url: null, kind: null })
  assert.match(warnings[0], /does not start with an emoji/)
})

test('a note without the release heading is refused', async () => {
  const w = world()
  w.files['docs/content/changelog/v0.1.1.md'] = Buffer.from('# v0.1.0 — Wrong tag.\n')
  await assert.rejects(run(w).result, /is not "v0.1.1 — Slogan."/)
  w.files['docs/content/changelog/v0.1.1.md'] = undefined
  await assert.rejects(run(w).result, /no release note docs\/content\/changelog\/v0.1.1.md/)
})

test('the project input must be kebab-case', async () => {
  await assert.rejects(run(world(), { project: 'kamil.samigullin.info' }).result, /not kebab-case/)
})

test('schema/hugs/ is the package of the contract, the files the action vets with', () => {
  const files = readdirSync(new URL('../schema/hugs/', import.meta.url)).sort()
  assert.deepEqual(files, ['brew.cue', 'changelog.cue', 'core.cue', 'install.cue', 'schema.cue', 'skills.cue', 'vanity.cue'])
  assert.equal(SCHEMA.length, files.length)
  for (const f of files) assert.match(readFileSync(new URL(`../schema/hugs/${f}`, import.meta.url), 'utf8'), /^package hugs$/m)
})

const recordOf = (fields) => Buffer.from(JSON.stringify({ schema: 1, type: 'changelog', written_by: 'manual', ...fields }))

test('a name held by another repository in the changelog is refused before any write', async () => {
  // a hand-written milestone is enough: a name belongs to one repository for good
  const held = { reminders: { '2026-10-04-started.json': recordOf({ kind: 'milestone', project: { name: 'reminders' }, repository_id: 7 }) } }
  const w = world({ records: held })
  await assert.rejects(run(w).result, (err) => err instanceof RefusedError && /holds announcements of reminders from another repository, not tact-app\/reminders; .*for good: set the project input/.test(err.message) && !/\b7\b/.test(err.message))
  assert.equal(w.commits.length, 0)
  await assert.rejects(run(world({ records: held }), { dryRun: true }).result, /holds announcements of reminders from another repository/)
})

test('another name, a broken file or the same repository are no conflict', async () => {
  const records = {
    'reminders-web': { '2026-10-04-v1.0.0.json': recordOf({ kind: 'release', project: { name: 'reminders-web' }, repository_id: 7 }) },
    reminders: {
      '2026-10-05-broken.json': Buffer.from('not json'),
      '2026-11-30-v0.1.0.json': recordOf({ kind: 'release', project: { name: 'reminders' }, repository_id: CALLER_ID }),
      '2026-11-30-v0.1.0.png': png(1200, 630),
    },
  }
  const w = world({ records })
  assert.equal((await run(w).result).decision, 'publish')
  assert.equal(w.commits.length, 1)
})

test('the gate and the holder of the name are read again on every attempt', async () => {
  const w = world({ stale: 1, onStale: (x) => (x.variables = [{ name: 'PUB_CHANGELOG', value: '{}' }]) })
  await assert.rejects(run(w).result, /does not admit reminders/)
  assert.equal(w.commits.length, 0)

  const v = world({
    stale: 1,
    onStale: (x) => (x.records.reminders = { '2026-12-03-started.json': recordOf({ kind: 'milestone', project: { name: 'reminders' }, repository_id: 7 }) }),
  })
  await assert.rejects(run(v).result, /holds announcements of reminders from another repository/)
  assert.equal(v.commits.length, 0)
})

test('a website the schema would refuse is left out with a warning; such a notes-url is a usage error', async () => {
  for (const homepage of ['https:///', 'https://x/"><b>']) {
    const w = world({ repo: { id: CALLER_ID, full_name: CALLER, description: '📅 Reminders.', homepage } })
    const { result, warnings } = run(w)
    await result
    const record = JSON.parse(Buffer.from(w.commits[0].fileChanges.additions[0].contents, 'base64').toString('utf8'))
    assert.equal(record.project.url, null)
    assert.match(warnings.join('\n'), /is not a plain https URL with a host; the card goes without one/)
  }
  await assert.rejects(run(world(), { notesUrl: 'https:///{tag}' }).result, (err) => err.constructor.name === 'UsageError')
})

test('a failed read of an announcement of the name refuses with a fixed message', async () => {
  const file = '2026-10-04-private-roadmap.json'
  for (const status of [403, 500, 0]) {
    const w = world({
      records: { reminders: { [file]: recordOf({ kind: 'milestone', project: { name: 'reminders' }, repository_id: CALLER_ID }) } },
      recordError: { reminders: Object.assign(new Error(`GET /repos/${CATALOG}/contents/history/reminders/${file}?ref=head0: ${status}`), { status }) },
    })
    await assert.rejects(run(w).result, (err) => err instanceof RefusedError && !err.message.includes('roadmap') && /the announcements of the name reminders could not be read/.test(err.message))
    assert.equal(w.commits.length, 0)
  }
})

// --- the showcase: hugs.json of the changelog repository, before any write

test('a changelog repository without hugs.json, of another type or of an older contract is refused', async () => {
  const cases = [
    [null, /has no hugs.json: it is not a showcase of the Hugs contract/],
    [{ schema: 1, type: 'brew', site: 'https://brew.example.org' }, /is a showcase of type brew, not changelog/],
    [{ schema: 1, type: 'secret-type', site: 'https://x.example.org' }, (err) => !err.message.includes('secret') && /of no known type, not changelog/.test(err.message)],
    [{ schema: 0, type: 'changelog', site: 'https://changelog.example.org' }, /accepts contract 0, older than contract 1 this action writes; .*moves to a version of Hugs/],
    [{ type: 'changelog', site: 'https://changelog.example.org' }, /the schema of hugs.json is not a contract number/],
    [{ schema: '1', type: 'changelog', site: 'https://changelog.example.org' }, /the schema of hugs.json is not a contract number/],
    ['{', /hugs.json is not JSON/],
  ]
  for (const [showcase, expected] of cases) {
    const w = world({ showcase })
    await assert.rejects(run(w).result, (err) => err instanceof RefusedError && (typeof expected === 'function' ? expected(err) : expected.test(err.message)))
    assert.equal(w.commits.length, 0)
    await assert.rejects(run(world({ showcase }), { dryRun: true }).result, RefusedError)
  }
})

test('a newer contract of the changelog repository is no obstacle', async () => {
  assert.equal((await run(world({ showcase: { schema: 2, type: 'changelog', site: 'https://changelog.example.org' } })).result).decision, 'publish')
})

test('a failed read of hugs.json refuses with a fixed message', async () => {
  const w = world({ showcaseError: Object.assign(new Error(`GET /repos/${CATALOG}/contents/hugs.json: 500`), { status: 500 }) })
  await assert.rejects(run(w).result, /hugs.json could not be read \(500\); run the job again/)
})

test('hugs.json is read again on every attempt', async () => {
  const w = world({ stale: 1, onStale: (x) => (x.showcase = null) })
  await assert.rejects(run(w).result, /has no hugs.json/)
  assert.equal(w.commits.length, 0)
})

// --- the neighbours: the input links

test('a link to the changelog repository itself is left out with a notice', async () => {
  const self = { type: 'changelog', showcase: CATALOG.toUpperCase(), name: 'reminders', tag: TAG, notes: null, slogan: null }
  const w = world()
  const { result, logs } = run(w, { links: JSON.stringify([self, ...LINKS]) })
  await result
  assert.deepEqual(written(w).neighbors, LINKS)
  assert.match(logs.join('\n'), /notice: links: the link of type changelog to OCTOLAB\/CHANGELOG is the changelog repository itself/)
})

test('a link of any type to the changelog repository itself is left out, but only in a known form', async () => {
  const brew = { type: 'brew', showcase: CATALOG, name: 'reminders', tag: TAG, package: 'formula', service: false }
  const w = world()
  await run(w, { links: JSON.stringify([brew, LINKS[0]]) }).result
  assert.deepEqual(written(w).neighbors, [LINKS[0]])
  const junk = { type: 'changelog', showcase: CATALOG, name: 'reminders', tag: TAG, junk: 1 }
  await assert.rejects(run(world(), { links: JSON.stringify([junk]) }).result, (err) => err.constructor.name === 'UsageError' && /links does not pass #Neighbors/.test(err.message))
})

test('a link to another changelog repository stays', async () => {
  const other = { type: 'changelog', showcase: 'example/changelog', name: 'reminders', tag: TAG, notes: null, slogan: 'Deadline windows for you and your agents' }
  const w = world()
  await run(w, { links: JSON.stringify([other]) }).result
  assert.deepEqual(written(w).neighbors, [other])
})

test('two links of one type and showcase, a link of no known form, or broken links refuse before any call', async () => {
  const cases = [
    [JSON.stringify([LINKS[1], { ...LINKS[1], name: 'other' }]), /two links of type brew to example\/homebrew-tap/],
    [JSON.stringify([LINKS[1], { ...LINKS[1], showcase: 'Example/Homebrew-Tap' }]), /two links of type brew to Example\/Homebrew-Tap/],
    [JSON.stringify([{ a: 1 }, { b: 2 }]), /links does not pass #Neighbors/],
    [JSON.stringify([{ type: 'brew', showcase: 'example/homebrew-tap', name: 'reminders', tag: TAG }]), /links does not pass #Neighbors/],
    [JSON.stringify([{ type: 'npm', showcase: 'example/npm', name: 'reminders', tag: TAG }]), /links does not pass #Neighbors/],
    [JSON.stringify([{ ...LINKS[0], url: 'https://install.example.org/reminders' }]), /links does not pass #Neighbors/],
    ['{"type":"brew"}', /must be a JSON array/],
    ['[1]', /links\[0\] is not a JSON object/],
    ['not json', /links is not JSON/],
  ]
  for (const [links, expected] of cases) {
    const w = world()
    await assert.rejects(run(w, { links }).result, (err) => err.constructor.name === 'UsageError' && expected.test(err.message))
    assert.equal(w.commits.length, 0)
  }
})
