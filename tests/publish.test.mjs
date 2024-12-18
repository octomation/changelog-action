import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { ensureCue } from '../scripts/cue.mjs'
import { RefusedError } from '../scripts/errors.mjs'
import { publish } from '../scripts/publish.mjs'
import { vet } from '../scripts/schema.mjs'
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
    publisher: 'octomation/changelog-action@v0.1.0',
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

const DIR = '2026-12-03-reminders-v0.1.1'

test('publishes the record and its picture in one commit', async () => {
  const w = world()
  const { result, warnings } = run(w)
  const out = await result
  assert.equal(out.decision, 'publish')
  assert.equal(out.changed, true)
  assert.equal(out.path, `changelog/${DIR}/index.json`)
  assert.deepEqual(warnings, [])
  assert.equal(w.commits.length, 1)
  const c = w.commits[0]
  assert.equal(c.message.headline, 'chore(changelog): announce reminders v0.1.1')
  assert.match(c.message.body, /^Deadline windows for you and your agents\n\nSource: tact-app\/reminders@0123/)
  assert.deepEqual(c.fileChanges.additions.map((a) => a.path), [`changelog/${DIR}/index.json`, `changelog/${DIR}/thumb.png`])
  const record = JSON.parse(Buffer.from(c.fileChanges.additions[0].contents, 'base64').toString('utf8'))
  assert.deepEqual(record, {
    schema: 1,
    type: 'release',
    project: { name: 'reminders', emoji: '📅', about: 'AI-native reminders in an Obsidian vault.', kind: 'service', url: 'https://reminders.octolab.org/' },
    repository: CALLER,
    repository_id: CALLER_ID,
    tag: TAG,
    sha: SHA,
    published_at: '2026-12-03T09:12:44Z',
    slogan: 'Deadline windows for you and your agents',
    description: 'Track active deadlines in a local Markdown vault.',
    links: { release: `https://github.com/${CALLER}/releases/tag/${TAG}`, notes: 'https://reminders.octolab.org/changelog/v0.1.1/' },
    thumb: 'thumb.png',
    publisher: 'octomation/changelog-action@v0.1.0',
  })
})

test('the written bytes are canonical and pass the schema', async () => {
  const w = world()
  await run(w).result
  const text = Buffer.from(w.commits[0].fileChanges.additions[0].contents, 'base64').toString('utf8')
  assert.match(text, /\\ud83d\\udcc5/)
  assert.ok(text.endsWith('}\n'))
  assert.deepEqual(vet(cue, text, '#Release'), [])
})

test('a second run of the same release is unchanged and writes nothing', async () => {
  const w = world()
  await run(w).result
  const bytes = Buffer.from(w.commits[0].fileChanges.additions[0].contents, 'base64')
  w.records[DIR] = { 'index.json': bytes }
  const { result, warnings } = run(w)
  const out = await result
  assert.equal(out.decision, 'unchanged')
  assert.equal(w.commits.length, 1)
  assert.deepEqual(warnings, [])
})

test('a record of the release on another day still counts, and a hand edit stays', async () => {
  const w = world()
  await run(w).result
  const record = JSON.parse(Buffer.from(w.commits[0].fileChanges.additions[0].contents, 'base64').toString('utf8'))
  record.slogan = 'Edited by the owner'
  w.records['2026-12-04-reminders-v0.1.1'] = { 'index.json': Buffer.from(JSON.stringify(record)) }
  const { result, warnings } = run(w)
  assert.equal((await result).decision, 'unchanged')
  assert.match(warnings[0], /differs from this run's record; it stays/)
})

test('a record of the tag from another commit is frozen', async () => {
  const w = world({ records: { [DIR]: { 'index.json': Buffer.from(JSON.stringify({ repository_id: CALLER_ID, sha: 'f'.repeat(40) })) } } })
  await assert.rejects(run(w).result, /already announces reminders v0.1.1 .* frozen/)
})

test('another project whose name ends the same is not a match', async () => {
  const w = world({ records: { '2026-12-03-old-reminders-v0.1.1': { 'index.json': Buffer.from('{}') } } })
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
  await assert.rejects(run(w).result, (err) => err instanceof RefusedError && /does not admit reminders .*gh variable get PUB_CHANGELOG --org octopot/.test(err.message))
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

test('two records of one release, or a record without its index.json, are left to the owner', async () => {
  const bytes = Buffer.from(JSON.stringify({ repository_id: CALLER_ID, sha: SHA }))
  await assert.rejects(run(world({ records: { [DIR]: { 'index.json': bytes }, '2026-12-04-reminders-v0.1.1': { 'index.json': bytes } } })).result, /holds 2 records/)
  await assert.rejects(run(world({ records: { [DIR]: {} } })).result, /has no readable index.json/)
  await assert.rejects(run(world({ records: { [DIR]: { 'index.json': Buffer.from('not json') } } })).result, /has no readable index.json/)
  await assert.rejects(run(world({ records: { [DIR]: { 'index.json': Buffer.from('{}') } } })).result, /has no readable index.json/)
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
  assert.deepEqual(record.project, { name: 'reminders', emoji: null, about: 'Plain words.', kind: null, url: null })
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

test('schema/changelog.cue is the file the action vets with', () => {
  assert.match(readFileSync(new URL('../schema/changelog.cue', import.meta.url), 'utf8'), /^package changelog$/m)
})

const recordOf = (fields) => Buffer.from(JSON.stringify({ schema: 1, publisher: 'manual', ...fields }))

test('a name held by another repository in the changelog is refused before any write', async () => {
  // a hand-written milestone is enough: a name belongs to one repository for good
  const held = { '2026-10-04-reminders-started': { 'index.json': recordOf({ type: 'milestone', project: { name: 'reminders' }, repository_id: 7 }) } }
  const w = world({ records: held })
  await assert.rejects(run(w).result, (err) => err instanceof RefusedError && /holds records of reminders from another repository, not tact-app\/reminders; .*for good: set the project input/.test(err.message) && !/\b7\b/.test(err.message))
  assert.equal(w.commits.length, 0)
  await assert.rejects(run(world({ records: held }), { dryRun: true }).result, /holds records of reminders from another repository/)
})

test('the records of a longer name, or of the same repository, are no conflict', async () => {
  const records = {
    '2026-10-04-reminders-web-v1.0.0': { 'index.json': recordOf({ type: 'release', project: { name: 'reminders-web' }, repository_id: 7 }) },
    '2026-10-05-reminders-broken': { 'index.json': Buffer.from('not json') },
    '2026-11-30-reminders-v0.1.0': { 'index.json': recordOf({ type: 'release', project: { name: 'reminders' }, repository_id: CALLER_ID }) },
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
    onStale: (x) => (x.records['2026-12-03-reminders-started'] = { 'index.json': recordOf({ type: 'milestone', project: { name: 'reminders' }, repository_id: 7 }) }),
  })
  await assert.rejects(run(v).result, /holds records of reminders from another repository/)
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

test('a failed read of another name\'s record refuses without its path', async () => {
  const dir = '2026-10-04-reminders-private-roadmap-v1.0.0'
  for (const status of [403, 500, 0]) {
    const w = world({
      records: { [dir]: { 'index.json': recordOf({ type: 'release', project: { name: 'reminders-private-roadmap' }, repository_id: 7 }) } },
      recordError: { [dir]: Object.assign(new Error(`GET /repos/${CATALOG}/contents/changelog/${dir}/index.json?ref=head0: ${status}`), { status }) },
    })
    await assert.rejects(run(w).result, (err) => err instanceof RefusedError && !err.message.includes('roadmap') && /the records of the name reminders could not be read/.test(err.message))
    assert.equal(w.commits.length, 0)
  }
})
