import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

import { ensureCue } from '@octolab/hugs/cue'
import { RefusedError } from '../scripts/errors.mjs'
import { MERGE, registration } from '../scripts/gate.mjs'
import { kindFrom, publish } from '../scripts/publish.mjs'
import { SCHEMA, vet } from '../scripts/schema.mjs'
import { CALLER, CALLER_ID, CATALOG, clients, forbidden, GATE, png, SHA, TAG, world } from './fake.mjs'

const cue = await ensureCue()

function run(w, over = {}) {
  const logs = []
  const warnings = []
  const topics = []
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
    warn: (m, o) => (warnings.push(m), o && topics.push(o)),
    wait: async () => {},
  }
  return { result: publish(opts, deps), logs, warnings, topics }
}

const FILE = '2026-12-03-v0.1.1.json'
const PATH = `history/reminders/${FILE}`

// recordOf is an announcement in the changelog repository, hand-written unless fields say otherwise.
const recordOf = (fields) => Buffer.from(JSON.stringify({ schema: 1, type: 'changelog', written_by: 'manual', ...fields }))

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
  const w = world({ records: { reminders: { [FILE]: Buffer.from(JSON.stringify({ project: { name: 'reminders' }, repository_id: CALLER_ID, sha: 'f'.repeat(40) })) } } })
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

const gate = (value) => [{ name: 'PUB_CHANGELOG', value: typeof value === 'string' ? value : JSON.stringify(value) }]

test('the gate refuses an unknown repository with the command that admits it', async () => {
  for (const value of [{}, { 7: CALLER }]) {
    const w = world({ variables: gate(value) })
    await assert.rejects(
      run(w).result,
      (err) =>
        err instanceof RefusedError &&
        err.message.startsWith('octolab/changelog does not admit tact-app/reminders (repository 1477481831). The owner admits it: ') &&
        err.message.includes(`jq -ce --arg id "$id" --arg r tact-app/reminders '${MERGE}'`) &&
        err.message.includes(`gh variable get PUB_CHANGELOG --org octolab | jq -e --arg id "$id" '.[$id] != null'`) &&
        err.message.endsWith('Then run the job again.'),
    )
    assert.equal(w.commits.length, 0)
  }
})

test('the gate admits by the id: a value that no longer names the repository brings a warning with the command', async () => {
  const w = world({ variables: gate({ [CALLER_ID]: 'octolab/reminders-old' }) })
  const { result, logs, warnings, topics } = run(w)
  assert.equal((await result).decision, 'publish')
  assert.equal(w.commits.length, 1)
  assert.ok(!logs.some((l) => l.startsWith('notice: ')), 'not a notice')
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /^octolab\/changelog admits tact-app\/reminders by its id, but the value of its key in PUB_CHANGELOG does not name tact-app\/reminders; the owner may bring it up to date: id="\$\(gh api repos\/tact-app\/reminders -q \.id\)" /)
  assert.deepEqual(topics, [{ title: 'PUB_CHANGELOG', command: registration({ catalog: CATALOG, repository: CALLER }) }])
  assert.ok(warnings[0].endsWith(`: ${topics[0].command}`))
  // the value itself never reaches the log
  assert.ok(![...logs, ...warnings].some((l) => l.includes('reminders-old')))
  // the value that names it brings none
  const v = world()
  const quiet = run(v)
  await quiet.result
  assert.deepEqual(quiet.warnings, [])
  assert.ok(quiet.logs.includes('octolab/changelog admits tact-app/reminders'))
})

test('one key admits a repository whatever project it announces', async () => {
  const w = world()
  assert.equal((await run(w, { project: 'reminders-cli' }).result).decision, 'publish')
  assert.equal(w.commits[0].fileChanges.additions[0].path, 'history/reminders-cli/2026-12-03-v0.1.1.json')
})

test('a gate of the earlier form is refused with a fixed message', async () => {
  const w = world({ variables: gate({ reminders: CALLER_ID }) })
  await assert.rejects(run(w).result, (err) => err.message === 'octolab/changelog: PUB_CHANGELOG: a key is not a repository id; the gate is {"<repository id>": "owner/repo"}; the owner fixes the variable')
  assert.equal(w.commits.length, 0)
})

test('a key that is not an id, or a value that is not owner/repo, refuses', async () => {
  for (const value of [{ ...GATE, secretproject: CALLER }, { ...GATE, '0123': CALLER }]) {
    await assert.rejects(run(world({ variables: gate(value) })).result, (err) => !err.message.includes('secretproject') && /PUB_CHANGELOG: a key is not a repository id/.test(err.message))
  }
  for (const value of [{ [CALLER_ID]: CALLER_ID }, { [CALLER_ID]: null }, { [CALLER_ID]: 'reminders' }, { ...GATE, 7: 'secret org/x' }]) {
    await assert.rejects(run(world({ variables: gate(value) })).result, (err) => !err.message.includes('secret') && /PUB_CHANGELOG: a value is not an owner\/repo string/.test(err.message))
  }
  for (const value of ['[]', '"x"', 'null']) await assert.rejects(run(world({ variables: gate(value) })).result, /PUB_CHANGELOG is not a JSON object; the gate is/)
})

test('the gate refuses without the variable, and fails on a token that cannot read it', async () => {
  await assert.rejects(
    run(world({ variables: [] })).result,
    /has no PUB_CHANGELOG.*admits no repository.*shares it with the changelog repository: gh api -X PUT .*\. If it has none, the owner creates it with the first repository: .*--arg r tact-app\/reminders '\{\(\$id\): \$r\}'.*gh api -X POST .*\. Then run the job again\.$/s,
  )
  await assert.rejects(run(world({ variablesError: forbidden() })).result, /cannot read the organization variables shared with it \(403\)/)
  await assert.rejects(run(world({ variablesError: Object.assign(new Error('401'), { status: 401 }) })).result, /cannot read the organization variables shared with it \(401\)/)
  await assert.rejects(run(world({ variables: null })).result, /organization variables are not readable \(404\)/)
})

test('a failure to read the gate refuses: nothing unchecked is written', async () => {
  const w = world({ variablesError: Object.assign(new Error('socket hang up'), { status: 0 }) })
  await assert.rejects(run(w).result, /could not be read \(no response\); run the job again/)
  assert.equal(w.commits.length, 0)
})

test('a malformed registry never reaches the log', async () => {
  for (const value of ['secretproject=5', '{"secretproject":"x","1477481831":"tact-app/reminders"}']) {
    const w = world({ variables: gate(value) })
    await assert.rejects(run(w).result, (err) => !err.message.includes('secretproject') && /PUB_CHANGELOG(: a key| is not valid JSON)/.test(err.message))
  }
})

test('PUB_CHANGELOG is found on a later page of the variables', async () => {
  const filler = Array.from({ length: 40 }, (_, i) => ({ name: `PUB_X${i}`, value: 'x' }))
  const w = world({ variables: [...filler, ...gate(GATE)] })
  assert.equal((await run(w).result).decision, 'publish')
})

test('a tag ref pointing at the signed object of another tag is refused', async () => {
  const w = world({ tagObj: { tag: 'v9.9.9', object: { type: 'commit', sha: SHA }, verification: { verified: true } } })
  await assert.rejects(run(w).result, /points at the tag object of v9.9.9/)
})

test('two announcements of one release, or one that is not readable, are left to the owner', async () => {
  const bytes = Buffer.from(JSON.stringify({ repository_id: CALLER_ID, sha: SHA }))
  // the name is held by this repository: the announcement of the tag decides
  const holder = { '2026-11-30-started.json': recordOf({ kind: 'milestone', project: { name: 'reminders' }, repository_id: CALLER_ID }) }
  await assert.rejects(run(world({ records: { reminders: { ...holder, [FILE]: bytes, '2026-12-04-v0.1.1.json': bytes } } })).result, /holds 2 announcements/)
  await assert.rejects(run(world({ records: { reminders: { ...holder, [FILE]: Buffer.from('not json') } } })).result, /history\/reminders\/2026-12-03-v0.1.1.json is not a readable announcement/)
  await assert.rejects(run(world({ records: { reminders: { ...holder, [FILE]: Buffer.from('{}') } } })).result, /is not a readable announcement/)
})

test('a name with no line and announcements that are not readable is a broken showcase, not a free name', async () => {
  const cases = [
    [{ [FILE]: Buffer.from('not json') }, `octolab/changelog: history/reminders/${FILE} is not a readable announcement, and reminders has no line in ownership.yml; the showcase is broken, and the owner fixes it first`],
    [{ '2026-10-05-secret.json': Buffer.from('{}') }, 'octolab/changelog: history/reminders/2026-10-05-secret.json is not a readable announcement, and reminders has no line in ownership.yml; the showcase is broken, and the owner fixes it first'],
    [{ '2026-10-05-a.json': recordOf({ kind: 'milestone', project: { name: 'reminders' }, repository_id: '7' }) }, /2026-10-05-a.json is not a readable announcement, and reminders has no line/],
  ]
  for (const [files, expected] of cases) {
    const w = world({ records: { reminders: files }, ownership: '' })
    await assert.rejects(run(w).result, (err) => err instanceof RefusedError && (typeof expected === 'string' ? err.message === expected : expected.test(err.message)))
    assert.equal(w.commits.length, 0)
  }
  // a picture alone is no announcement: the name is free, and claimed
  assert.equal((await run(world({ records: { reminders: { '2026-10-05-a.png': png(1200, 630) } }, ownership: '' })).result).decision, 'publish')
})

test('a tree too large to list is refused', async () => {
  await assert.rejects(run(world({ records: { x: {} }, truncated: true })).result, /too large to list/)
})

const forbiddenWrite = () => Object.assign(new Error('graphql: 200 FORBIDDEN'), { graphql: [{ type: 'FORBIDDEN' }] })

test('retries run out after five attempts', async () => {
  for (const staleError of [undefined, forbiddenWrite()]) {
    const w = world({ stale: 10, staleError })
    await assert.rejects(run(w).result, /kept moving; 5 attempts failed/)
    assert.equal(w.stale, 5)
    assert.equal(w.commits.length, 0)
  }
})

test('FORBIDDEN is retried when main moved', async () => {
  const w = world({ stale: 1, staleError: forbiddenWrite() })
  assert.equal((await run(w).result).decision, 'publish')
  assert.equal(w.commits.length, 1)
  assert.match(w.commits[0].expectedHeadOid, /\+$/)
})

test('FORBIDDEN leaves a competing announcement of the same release intact', async () => {
  const first = world()
  await run(first).result
  const announcement = first.commits[0].fileChanges.additions[0]
  const bytes = Buffer.from(announcement.contents, 'base64')
  const filename = announcement.path.split('/').at(-1)
  const w = world({
    stale: 1, staleError: forbiddenWrite(),
    onStale: (state) => { state.records.reminders = { [filename]: bytes } },
  })
  const result = await run(w).result
  assert.deepEqual([result.decision, result.changed], ['unchanged', false])
  assert.equal(w.commits.length, 0)
  assert.deepEqual(w.records.reminders[filename], bytes)
})

test('FORBIDDEN with an unchanged or unreadable head preserves the original error', async () => {
  const error = forbiddenWrite()
  const unchanged = world({ graphqlError: error })
  const unreadable = world({
    stale: 1, staleError: error,
    onStale: (w) => { w.headError = new Error('head probe failed') },
  })
  for (const w of [unchanged, unreadable]) {
    await assert.rejects(run(w).result, (err) => err === error)
    assert.equal(w.commits.length, 0)
  }
})

test('unrelated GraphQL failures are propagated even when main moved', async () => {
  const error = Object.assign(new Error('graphql: 200 UNPROCESSABLE'), { graphql: [{ type: 'UNPROCESSABLE' }] })
  const w = world({ stale: 1, staleError: error })
  await assert.rejects(run(w).result, (err) => err === error)
  assert.equal(w.commits.length, 0)
})

test('shared fields keep a non-emoji prefix as text and collapse spaces', async () => {
  const w = world({ repo: { id: CALLER_ID, full_name: CALLER, description: 'ℹ️ Two  spaces here.', homepage: 'http://insecure.example/' } })
  const { result, warnings } = run(w)
  await result
  const record = JSON.parse(Buffer.from(w.commits[0].fileChanges.additions[0].contents, 'base64').toString('utf8'))
  assert.equal(record.project.emoji, null)
  assert.equal(record.project.about, 'ℹ️ Two spaces here.')
  assert.equal(record.project.url, null)
  assert.match(warnings[0], /does not start with an emoji the schema takes/)
})

test('an unknown kind is a usage error', async () => {
  await assert.rejects(run(world(), { kind: 'plugin' }).result, (err) => err.constructor.name === 'UsageError')
})

test('the gate never logs the registry', async () => {
  const w = world({ variables: gate({ 5: 'secretorg/secretproject', ...GATE }) })
  const { result, logs, warnings } = run(w)
  await result
  assert.ok(![...logs, ...warnings].some((l) => l.includes('secret')))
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

test('the kind comes from the input, else the repository, else the name', async () => {
  const kindOf = async (repo, kind = '') => {
    const w = world({ repo: { id: CALLER_ID, full_name: CALLER, description: '📅 AI-native reminders in an Obsidian vault.', homepage: '', ...repo } })
    const { result, warnings } = run(w, { kind })
    await result
    const record = JSON.parse(Buffer.from(w.commits[0].fileChanges.additions[0].contents, 'base64').toString('utf8'))
    assert.deepEqual(vet(cue, JSON.stringify(record), '#ChangelogVersion'), [])
    return { kind: record.project.kind, warnings: warnings.filter((m) => /project\.kind/.test(m)) }
  }
  assert.deepEqual(await kindOf({ topics: ['obsidian'], is_template: true }), { kind: 'template', warnings: [] }, 'the Template flag')
  assert.deepEqual(await kindOf({ topics: ['obsidian', 'kind--service'] }), { kind: 'service', warnings: [] }, 'one topic')
  assert.deepEqual(await kindOf({ topics: ['kind--tool'] }), { kind: 'tool', warnings: [] }, 'a kind outside the dictionary is carried as it is')
  assert.deepEqual(await kindOf({ topics: ['kind--service'] }, 'cli'), { kind: 'cli', warnings: [] }, 'the input wins')
  assert.deepEqual(await kindOf({}), { kind: null, warnings: [] }, 'nothing declared, and no -action name')
  for (const [repo, warning] of [
    [{ topics: ['kind--cli', 'kind--service'] }, 'tact-app/reminders: project.kind: form error multiple-values (cli, service): the topics declare more than one kind (cli, service): keep one topic kind--<kind>; the announcement goes without a kind'],
    [{ topics: ['kind--Cli'] }, 'tact-app/reminders: project.kind: form error invalid-value (Cli): the topic kind--Cli is not lowercase words joined by single hyphens; the announcement goes without a kind'],
    [{ topics: ['kind--template'] }, 'tact-app/reminders: project.kind: form error template-without-flag (template): the topic kind--template needs the Template flag of the repository, which alone says it; the announcement goes without a kind'],
    [{ topics: ['kind--service'], is_template: true }, 'tact-app/reminders: project.kind: form error kind-against-template-flag (service): the repository is a template, and the topic kind--service says otherwise: a template needs no kind topic; the announcement goes without a kind'],
  ]) assert.deepEqual(await kindOf(repo), { kind: null, warnings: [warning] }, repo.topics.join(' '))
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
  const files = readdirSync(new URL('../dist/schema/hugs/', import.meta.url)).sort()
  assert.deepEqual(files, ['brew.cue', 'changelog.cue', 'core.cue', 'install.cue', 'schema.cue', 'skills.cue', 'vanity.cue'])
  assert.equal(SCHEMA.length, files.length)
  for (const file of files) {
    const shipped = readFileSync(new URL(`../dist/schema/hugs/${file}`, import.meta.url))
    const source = readFileSync(new URL(import.meta.resolve(`@octolab/hugs/schema/${file}`)))
    assert.deepEqual(shipped, source, file)
  }
})

test('a second repository, admitted too, cannot announce under a name ownership.yml gives to another', async () => {
  // both are admitted: the gate holds no names, ownership.yml does
  const w = world({ ownership: 'reminders: {"7": "octolab/reminders"}\n', variables: gate({ 7: 'octolab/reminders', ...GATE }) })
  const { result, logs } = run(w)
  await assert.rejects(
    result,
    (err) => err instanceof RefusedError && err.message === 'octolab/changelog: reminders is held by octolab/reminders (repository 7) in ownership.yml; choose another name, or a maintainer moves the line',
  )
  assert.ok(logs.includes('octolab/changelog admits tact-app/reminders'))
  assert.equal(w.commits.length, 0)
  await assert.rejects(run(world({ ownership: 'reminders: {"7": "octolab/reminders"}\n' }), { dryRun: true }).result, /reminders is held by octolab\/reminders/)
})

test('announcements of another repository under a name with no line refuse the claim: the showcase is inconsistent', async () => {
  // a hand-written milestone is enough
  const held = { reminders: { '2026-10-04-started.json': recordOf({ kind: 'milestone', project: { name: 'reminders' }, repository_id: 7 }) } }
  const w = world({ records: held, ownership: '' })
  await assert.rejects(
    run(w).result,
    (err) =>
      err instanceof RefusedError &&
      err.message === 'octolab/changelog: history/reminders/ holds announcements of another repository, but reminders has no line in ownership.yml; the showcase is broken, and the owner fixes it first' &&
      !/\b7\b/.test(err.message),
  )
  assert.equal(w.commits.length, 0)
  await assert.rejects(run(world({ records: held, ownership: '' }), { dryRun: true }).result, /holds announcements of another repository/)
})

test('the first publication of a name claims it in the same commit, sorted among the other lines', async () => {
  const others = 'alpha: {"5": "acme/alpha"}\nzeta: {"6": "acme/zeta"}\n'
  const w = world({ ownership: others, records: { reminders: { '2026-11-30-v0.1.0.json': recordOf({ kind: 'release', project: { name: 'reminders' }, repository_id: CALLER_ID }) } } })
  const { result, logs, warnings } = run(w)
  assert.equal((await result).decision, 'publish')
  const c = w.commits[0]
  assert.deepEqual(c.fileChanges.additions.map((a) => a.path), [PATH, 'history/reminders/2026-12-03-v0.1.1.png', 'ownership.yml'])
  assert.equal(Buffer.from(c.fileChanges.additions[2].contents, 'base64').toString('utf8'), `alpha: {"5": "acme/alpha"}\nreminders: {"${CALLER_ID}": "${CALLER}"}\nzeta: {"6": "acme/zeta"}\n`)
  assert.match(c.message.body, /\n\nClaims reminders for tact-app\/reminders in ownership.yml.\n\nSource: /)
  assert.ok(logs.includes('notice: octolab/changelog: reminders has no line in ownership.yml; this publication claims it for tact-app/reminders'))
  assert.deepEqual(warnings, [])
  // a rerun finds its line and its announcement: nothing more to write
  w.records.reminders[FILE] = Buffer.from(c.fileChanges.additions[0].contents, 'base64')
  assert.equal((await run(w).result).decision, 'unchanged')
  assert.equal(w.commits.length, 1)
})

test('a rerun of an announced release whose name has no line claims it in a commit of its own', async () => {
  const w = world()
  await run(w).result
  const bytes = Buffer.from(w.commits[0].fileChanges.additions[0].contents, 'base64')
  const announced = { [FILE]: bytes, '2026-11-30-started.json': recordOf({ kind: 'milestone', project: { name: 'reminders' }, repository_id: CALLER_ID }) }

  // a dry run says so and writes nothing
  const dry = world({ ownership: 'alpha: {"5": "acme/alpha"}\n', records: { reminders: { ...announced } } })
  const d = run(dry, { dryRun: true })
  assert.equal((await d.result).decision, 'unchanged')
  assert.equal(dry.commits.length, 0)
  assert.ok(d.logs.includes('notice: octolab/changelog: reminders has no line in ownership.yml; this run claims it for tact-app/reminders in a commit of its own'))

  const v = world({ ownership: 'alpha: {"5": "acme/alpha"}\n', records: { reminders: { ...announced } } })
  const out = await run(v).result
  assert.deepEqual([out.decision, out.changed, out.path, out.commit], ['unchanged', true, PATH, 'commit1'])
  const c = v.commits[0]
  assert.equal(c.message.headline, 'chore(changelog): claim reminders in ownership.yml')
  assert.match(c.message.body, /^Claims reminders for tact-app\/reminders in ownership.yml. history\/reminders\/ holds its announcements, and the name had no line.\n\nWritten-by: /)
  assert.deepEqual(c.fileChanges.additions.map((a) => a.path), ['ownership.yml'])
  assert.equal(v.ownership, `alpha: {"5": "acme/alpha"}\nreminders: {"${CALLER_ID}": "${CALLER}"}\n`)
  // the next rerun finds the line: nothing more
  const again = await run(v).result
  assert.deepEqual([again.decision, again.changed], ['unchanged', false])
  assert.equal(v.commits.length, 1)

  // an announcement of another repository under the name refuses the claim
  const u = world({ ownership: '', records: { reminders: { ...announced, '2026-10-01-v0.0.1.json': recordOf({ kind: 'release', project: { name: 'reminders' }, repository_id: 7 }) } } })
  await assert.rejects(run(u).result, /holds announcements of another repository, but reminders has no line in ownership.yml/)
  assert.equal(u.commits.length, 0)

  // main moved: the claim is decided again and retried
  const t = world({ ownership: '', stale: 1, records: { reminders: { ...announced } } })
  const tr = run(t)
  assert.equal((await tr.result).changed, true)
  // noticed once, whatever the attempts
  assert.equal(tr.logs.filter((l) => l.includes('this run claims it')).length, 1)
  assert.equal(t.commits.length, 1)
})

test('an empty ownership.yml holds no names: the first publication writes its first line', async () => {
  const w = world({ ownership: '' })
  await run(w).result
  const own = w.commits[0].fileChanges.additions.find((a) => a.path === 'ownership.yml')
  assert.equal(Buffer.from(own.contents, 'base64').toString('utf8'), `reminders: {"${CALLER_ID}": "${CALLER}"}\n`)
})

test('a dry run that would claim a name writes nothing', async () => {
  const w = world({ ownership: '' })
  assert.equal((await run(w, { dryRun: true }).result).decision, 'publish')
  assert.equal(w.commits.length, 0)
  assert.equal(w.ownership, '')
})

test('a line of this repository with an old label is rewritten in the same commit, with a notice', async () => {
  const w = world({ ownership: `alpha: {"5": "acme/alpha"}\nreminders: {"${CALLER_ID}": "tact-app/reminders-old"}\n` })
  const { result, logs, warnings } = run(w, { thumb: '' })
  assert.equal((await result).decision, 'publish')
  const c = w.commits[0]
  assert.deepEqual(c.fileChanges.additions.map((a) => a.path), [PATH, 'ownership.yml'])
  assert.equal(Buffer.from(c.fileChanges.additions[1].contents, 'base64').toString('utf8'), `alpha: {"5": "acme/alpha"}\nreminders: {"${CALLER_ID}": "${CALLER}"}\n`)
  assert.match(c.message.body, /Rewrites the label of reminders in ownership.yml to tact-app\/reminders./)
  assert.deepEqual(logs.filter((l) => l.startsWith('notice: ')), ['notice: ownership.yml of octolab/changelog names tact-app/reminders-old for reminders; the line is rewritten to tact-app/reminders in the same commit'])
  assert.deepEqual(warnings, [])
})

test('a rerun of an announced release whose line has an old label rewrites ownership.yml in a commit of its own', async () => {
  const w = world()
  await run(w).result
  const bytes = Buffer.from(w.commits[0].fileChanges.additions[0].contents, 'base64')
  const staleOwnership = `alpha: {"5": "acme/alpha"}\nreminders: {"${CALLER_ID}": "tact-app/reminders-old"}\n`

  const dry = world({ ownership: staleOwnership, records: { reminders: { [FILE]: bytes } } })
  const d = run(dry, { dryRun: true })
  assert.equal((await d.result).decision, 'unchanged')
  assert.equal(dry.commits.length, 0)
  assert.ok(d.logs.includes('notice: ownership.yml of octolab/changelog names tact-app/reminders-old for reminders; this run rewrites the line to tact-app/reminders in a commit of its own'))

  const v = world({ ownership: staleOwnership, records: { reminders: { [FILE]: bytes } } })
  const out = await run(v).result
  assert.deepEqual([out.decision, out.changed, out.path, out.commit], ['unchanged', true, PATH, 'commit1'])
  const c = v.commits[0]
  assert.equal(c.message.headline, 'chore(changelog): relabel reminders in ownership.yml')
  assert.match(c.message.body, /^Rewrites the label of reminders in ownership\.yml to tact-app\/reminders\. history\/reminders\/ already announces v0\.1\.1\.\n\nWritten-by: /)
  assert.deepEqual(c.fileChanges.additions.map((a) => a.path), ['ownership.yml'])
  assert.equal(v.ownership, `alpha: {"5": "acme/alpha"}\nreminders: {"${CALLER_ID}": "${CALLER}"}\n`)

  const again = await run(v).result
  assert.deepEqual([again.decision, again.changed], ['unchanged', false])
  assert.equal(v.commits.length, 1)
})

test('a line of this repository with its label is left as it is', async () => {
  const w = world()
  await run(w).result
  assert.ok(!w.commits[0].fileChanges.additions.some((a) => a.path === 'ownership.yml'))
  assert.doesNotMatch(w.commits[0].message.body, /ownership/)
})

test('without ownership.yml, or with one that is not of the grammar or not readable, nothing is written', async () => {
  const cases = [
    [{ ownership: null }, 'octolab/changelog: ownership.yml is missing; every showcase holds its names in it'],
    [{ ownership: 'reminders: 1477481831\n' }, 'octolab/changelog: ownership.yml:1: expected <name>: {"<repository id>": "owner/repo"}'],
    [{ ownership: `zeta: {"6": "acme/zeta"}\nreminders: {"${CALLER_ID}": "${CALLER}"}\n` }, 'octolab/changelog: ownership.yml:2: reminders is out of order; lines are sorted by name'],
    [{ ownershipError: Object.assign(new Error('GET ownership.yml: 500'), { status: 500 }) }, 'octolab/changelog: ownership.yml could not be read (500); run the job again'],
  ]
  for (const [over, message] of cases) {
    const w = world(over)
    await assert.rejects(run(w).result, (err) => err instanceof RefusedError && err.message === message)
    assert.equal(w.commits.length, 0)
    await assert.rejects(run(world(over), { dryRun: true }).result, RefusedError)
  }
})

test('another name of the same repository, a broken file under a name with its line, or the same repository are no conflict', async () => {
  // one repository may hold several projects: reminders-web is the caller's too
  const ownership = `reminders: {"${CALLER_ID}": "${CALLER}"}\nreminders-web: {"${CALLER_ID}": "${CALLER}"}\n`
  const records = {
    'reminders-web': { '2026-10-04-v1.0.0.json': recordOf({ kind: 'release', project: { name: 'reminders-web' }, repository_id: CALLER_ID }) },
    reminders: {
      '2026-10-05-broken.json': Buffer.from('not json'),
      '2026-11-30-v0.1.0.json': recordOf({ kind: 'release', project: { name: 'reminders' }, repository_id: CALLER_ID }),
      '2026-11-30-v0.1.0.png': png(1200, 630),
    },
  }
  const w = world({ records, ownership })
  assert.equal((await run(w).result).decision, 'publish')
  assert.equal(w.commits.length, 1)
  // and a third project of it is claimed beside them
  const v = world({ records, ownership })
  await run(v, { project: 'reminders-cli' }).result
  const own = v.commits[0].fileChanges.additions.find((a) => a.path === 'ownership.yml')
  assert.equal(Buffer.from(own.contents, 'base64').toString('utf8'), ['reminders', 'reminders-cli', 'reminders-web'].map((n) => `${n}: {"${CALLER_ID}": "${CALLER}"}\n`).join(''))
})

test('the gate and ownership.yml are read again on every attempt', async () => {
  const w = world({ stale: 1, onStale: (x) => (x.variables = gate({})) })
  await assert.rejects(run(w).result, /does not admit tact-app\/reminders/)
  assert.equal(w.commits.length, 0)

  // another repository claimed the name while main moved
  const v = world({ ownership: '', stale: 1, staleError: forbiddenWrite(), onStale: (x) => (x.ownership = 'reminders: {"7": "octolab/reminders"}\n') })
  await assert.rejects(run(v).result, /reminders is held by octolab\/reminders \(repository 7\)/)
  assert.equal(v.commits.length, 0)

  // the file went away
  const u = world({ stale: 1, onStale: (x) => (x.ownership = null) })
  await assert.rejects(run(u).result, /ownership.yml is missing/)

  // another name was claimed meanwhile: the claim keeps it
  const t = world({ ownership: '', stale: 1, onStale: (x) => (x.ownership = 'alpha: {"5": "acme/alpha"}\n') })
  await run(t).result
  const own = t.commits[0].fileChanges.additions.find((a) => a.path === 'ownership.yml')
  assert.equal(Buffer.from(own.contents, 'base64').toString('utf8'), `alpha: {"5": "acme/alpha"}\nreminders: {"${CALLER_ID}": "${CALLER}"}\n`)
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

test('a failed read of an announcement of a name to claim refuses with a fixed message', async () => {
  const file = '2026-10-04-private-roadmap.json'
  for (const status of [403, 500, 0]) {
    const w = world({
      ownership: '',
      records: { reminders: { [file]: recordOf({ kind: 'milestone', project: { name: 'reminders' }, repository_id: CALLER_ID }) } },
      recordError: { reminders: Object.assign(new Error(`GET /repos/${CATALOG}/contents/history/reminders/${file}?ref=head0: ${status}`), { status }) },
    })
    await assert.rejects(run(w).result, (err) => err instanceof RefusedError && !err.message.includes('roadmap') && /the announcements of reminders could not be read/.test(err.message))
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

test('the name guesses the kind only when the repository declares none', () => {
  const warnings = []
  const warn = (m) => warnings.push(m)
  assert.equal(kindFrom({ topics: [] }, 'octomation/vanity-action', '', warn), 'action')
  assert.equal(kindFrom({ topics: ['kind--library'] }, 'octomation/vanity-action', '', warn), 'library')
  assert.equal(kindFrom({ topics: ['kind--library'] }, 'octomation/vanity-action', 'cli', warn), 'cli')
  assert.equal(kindFrom({}, 'octomation/vanity-action', '', warn), 'action', 'a repository object without topics declares nothing')
  assert.deepEqual(warnings, [])
  assert.equal(kindFrom({ topics: ['kind--a', 'kind--b'] }, 'octomation/vanity-action', '', warn), null, 'an error is not guessed over')
  assert.equal(warnings.length, 1)
})
