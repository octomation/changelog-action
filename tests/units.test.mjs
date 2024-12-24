import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { main } from '../scripts/action.mjs'
import { ensureCue } from '../scripts/cue.mjs'
import { decide, registration, registryOf, sharing } from '../scripts/gate.mjs'
import { cardOf, checkPicture, frontMatter, heading, readNote, sloganOf } from '../scripts/note.mjs'
import { canonical, matchesKey, releaseRecord, toSecond } from '../scripts/record.mjs'
import { vet } from '../scripts/schema.mjs'
import { png } from './fake.mjs'

test('front matter: flat lines, quoted values, no front matter at all', () => {
  assert.deepEqual(frontMatter('---\ntitle: "a: b"\ndescription: \'it\'\'s\'\n---\n# x').fields, { title: 'a: b', description: "it's" })
  assert.deepEqual(frontMatter('# v1.0.0 — Hi.\n').fields, {})
})

test('heading skips fenced code', () => {
  assert.equal(heading('```\n# not this\n```\n# v1.0.0 — This.\n'), 'v1.0.0 — This.')
})

test('slogan: the tag, a dash, no closing period; an ellipsis stays', () => {
  assert.equal(sloganOf('v1.0.0 — Hi there.', 'v1.0.0'), 'Hi there')
  assert.equal(sloganOf('v1.0.0 - Hi', 'v1.0.0'), 'Hi')
  assert.equal(sloganOf('v1.0.0 — Wait...', 'v1.0.0'), 'Wait...')
  assert.equal(sloganOf('v1.0.1 — Hi.', 'v1.0.0'), null)
})

test('readNote enforces the limits and the title', () => {
  const at = 'x'
  assert.throws(() => readNote(`# v1.0.0 — ${'a'.repeat(49)}\n`, { tag: 'v1.0.0', at }), /49 characters, the limit is 48/)
  assert.throws(() => readNote('---\ntitle: v1.0.0 — A.\n---\n# v1.0.0 — B.\n', { tag: 'v1.0.0', at }), /differs from the heading/)
  assert.throws(() => readNote(`---\ndescription: ${'d'.repeat(401)}\n---\n# v1.0.0 — A.\n`, { tag: 'v1.0.0', at }), /401 characters/)
  assert.deepEqual(readNote('# v1.0.0 — A.\n\nBody.\n', { tag: 'v1.0.0', at }), { title: 'v1.0.0 — A.', slogan: 'A', description: null, body: 'Body.\n' })
  assert.throws(() => readNote('---\ndescription: >-\n  folded\n---\n# v1.0.0 — A.\n', { tag: 'v1.0.0', at }), /front matter line|plain one-line/)
  assert.throws(() => readNote('---\ndescription: null\n---\n# v1.0.0 — A.\n', { tag: 'v1.0.0', at }), /plain one-line value/)
  assert.throws(() => readNote('---\ndescription: "a" and "b"\n---\n# v1.0.0 — A.\n', { tag: 'v1.0.0', at }), /not a valid double-quoted/)
  assert.equal(readNote('# v1.0.0 — Support for C#\n', { tag: 'v1.0.0', at }).slogan, 'Support for C#')
  assert.equal(readNote('# v1.0.0 — A - B  c.\n', { tag: 'v1.0.0', at }).slogan, 'A - B c')
})

test('picture: a PNG of 2400x1260 or 1200x630, at most 2 MiB', () => {
  assert.deepEqual(checkPicture(png(2400, 1260)), [])
  assert.deepEqual(checkPicture(png(1200, 630)), [])
  assert.match(checkPicture(png(1733, 908))[0], /is not 2400x1260 or 1200x630/)
  assert.match(checkPicture(png(2400, 1260, 2 * 1024 * 1024 + 1))[0], /larger than 2 MiB/)
  assert.deepEqual(checkPicture(Buffer.from('GIF89a')), ['not a PNG'])
})

test('card: the first grapheme when it is an emoji', () => {
  assert.deepEqual(cardOf('📣 Publishes the announcement of a release.'), { emoji: '📣', about: 'Publishes the announcement of a release.' })
  assert.deepEqual(cardOf('👨‍🚀 Kamil'), { emoji: '👨‍🚀', about: 'Kamil' })
  assert.deepEqual(cardOf('🗃️ Exports'), { emoji: '🗃️', about: 'Exports' })
  assert.deepEqual(cardOf('Plain'), { emoji: null, about: 'Plain' })
  assert.deepEqual(cardOf(null), { emoji: null, about: null })
})

test('matchesKey takes the key of any day, and the whole key only', () => {
  assert.ok(matchesKey('2026-12-03-v0.1.0.json', 'v0.1.0'))
  assert.ok(matchesKey('2026-12-04-v0.1.0.json', 'v0.1.0'))
  assert.ok(!matchesKey('2026-12-03-v0.1.10.json', 'v0.1.0'))
  assert.ok(!matchesKey('2026-12-03-v0.1.0.png', 'v0.1.0'))
  assert.ok(!matchesKey('v0.1.0.json', 'v0.1.0'))
})

test('toSecond drops fractions and keeps UTC', () => {
  assert.equal(toSecond('2026-12-03T09:12:44.123Z'), '2026-12-03T09:12:44Z')
  assert.equal(toSecond('2026-12-03T12:12:44+03:00'), '2026-12-03T09:12:44Z')
})

test('gate: registry parsing and decisions', () => {
  assert.deepEqual(registryOf('{"a":1}'), { registry: { a: 1 } })
  assert.match(registryOf('[1]').error, /not a JSON object/)
  assert.match(registryOf('{"a":"1"}').error, /not a repository id/)
  assert.deepEqual(decide({ a: 1 }, { project: 'a', repositoryId: 1 }), { admitted: true })
  assert.deepEqual(decide({ a: 1 }, { project: 'a', repositoryId: 2 }), { admitted: false, why: 'taken' })
  assert.deepEqual(decide({}, { project: 'a', repositoryId: 1 }), { admitted: false, why: 'unknown' })
  // the value goes back with PATCH, which never narrows the sharing
  assert.equal(
    registration({ catalog: 'o/r', project: 'p', repository: 'x/p' }),
    `id="$(gh api repos/x/p -q .id)" && v="$(gh variable get PUB_CHANGELOG --org o)" ` +
      `&& v="$(printf '%s' "$v" | jq -ce --arg p p --argjson id "$id" '. + {($p): $id}')" ` +
      `&& gh api -X PATCH orgs/o/actions/variables/PUB_CHANGELOG -f value="$v" ` +
      `&& gh variable get PUB_CHANGELOG --org o | jq -e --arg p p --argjson id "$id" '.[$p] == $id'`,
  )
  // the first one creates the variable, which POST refuses when it exists
  assert.equal(
    registration({ catalog: 'o/r', project: 'p', repository: 'x/p', first: true }),
    `id="$(gh api repos/x/p -q .id)" && cid="$(gh api repos/o/r -q .id)" ` +
      `&& v="$(jq -cn --arg p p --argjson id "$id" '{($p): $id}')" ` +
      `&& gh api -X POST orgs/o/actions/variables -f name=PUB_CHANGELOG -f value="$v" -f visibility=selected -F "selected_repository_ids[]=$cid" ` +
      `&& gh variable get PUB_CHANGELOG --org o | jq -e --arg p p --argjson id "$id" '.[$p] == $id'`,
  )
  assert.equal(sharing('o/r'), 'gh api -X PUT orgs/o/actions/variables/PUB_CHANGELOG/repositories/$(gh api repos/o/r -q .id)')
  assert.match(registryOf('secret=1').error, /^PUB_CHANGELOG is not valid JSON$/)
  assert.ok(!registryOf('{"secret":"x"}').error.includes('secret'))
})

// common is a hand-written announcement without a release, the kind aside.
const common = {
  schema: 1, type: 'changelog', project: { name: 'me', emoji: '👨‍🚀', about: null, url: 'https://kamil.samigullin.info/', kind: 'site' }, repository: 'octopot/kamil.samigullin.info',
  repository_id: 324823911, tag: null, sha: null, published_at: '2026-12-02T12:00:00Z', slogan: 'Back as a flight log', description: null,
  links: { release: null, notes: null, page: null }, thumb: null, written_by: 'manual', neighbors: [],
}

test('the package: a release, a milestone and a revival; the wrong ones fail', async () => {
  const cue = await ensureCue()
  const release = releaseRecord({
    project: 'reminders', emoji: '📅', about: 'About.', kind: 'service', url: null, repository: 'tact-app/reminders', repositoryId: 1,
    tag: 'v0.1.1', sha: 'a'.repeat(40), publishedAt: '2026-12-03T09:12:44Z', slogan: 'Hi', description: null, notesUrl: null, thumb: false,
    writtenBy: 'octomation/changelog-action@v0.2.2',
  })
  assert.deepEqual(vet(cue, canonical(release), '#ChangelogVersion'), [])
  assert.deepEqual(vet(cue, JSON.stringify({ ...common, kind: 'milestone', milestone: 'redesign' }), '#ChangelogVersion'), [])
  assert.deepEqual(vet(cue, JSON.stringify({ ...common, kind: 'revival', milestone: null }), '#ChangelogVersion'), [])
  assert.notDeepEqual(vet(cue, JSON.stringify({ ...common, kind: 'milestone', milestone: 'revived' }), '#ChangelogVersion'), [])
  for (const broken of [
    { ...release, slogan: 'Ends with a period.' },
    { ...release, published_at: '2026-12-03T09:12:44.5Z' },
    { ...release, links: { ...release.links, release: 'https://example.com/x' } },
    { ...release, written_by: 'someone' },
    { ...release, extra: 1 },
    { ...release, project: { ...release.project, emoji: 'abc' } },
    { ...release, type: 'release' },
    { ...release, thumb: 'thumb.png' },
    { ...release, milestone: 'started' },
    { ...release, link: { url: 'https://changelog.example.org/' } },
  ]) assert.notDeepEqual(vet(cue, JSON.stringify(broken), '#ChangelogVersion'), [], JSON.stringify(broken).slice(0, 80))
  // a record of the previous contract
  const { written_by: w, neighbors: _, ...old } = release
  assert.notDeepEqual(vet(cue, JSON.stringify({ ...old, publisher: w }), '#ChangelogVersion'), [])
})

test('the entry point: usage errors exit 2 and write no outputs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'changelog-main-'))
  try {
    const out = join(dir, 'out')
    writeFileSync(out, '')
    const code = await main({ GITHUB_OUTPUT: out, INPUT_TOKEN: 't', 'INPUT_SOURCE-TAG': 'v1.0.0' })
    assert.equal(code, 2)
    assert.equal(readFileSync(out, 'utf8'), '')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the opaque client keeps response bodies out of its errors', async () => {
  const { client } = await import('../scripts/github.mjs')
  const saved = globalThis.fetch
  globalThis.fetch = async () => new Response('{"message":"secret rule of a private repository"}', { status: 422 })
  try {
    const opaque = client('t', { opaque: true, env: { GITHUB_API_URL: 'http://api.test' } })
    await assert.rejects(opaque.rest('POST', '/repos/o/r/x', {}), (err) => err.message === 'POST /repos/o/r/x: 422')
    globalThis.fetch = async () => new Response(JSON.stringify({ errors: [{ type: 'FORBIDDEN', message: 'secret' }] }), { status: 200 })
    await assert.rejects(opaque.graphql('q', {}), (err) => err.message === 'graphql: 200 FORBIDDEN' && err.graphql[0].type === 'FORBIDDEN')
  } finally {
    globalThis.fetch = saved
  }
})

test('the entry point passes the released commit only on a tag, and writes the outputs', async () => {
  const { clients, world, CALLER, CATALOG } = await import('./fake.mjs')
  const { ensureCue: cueOf } = await import('../scripts/cue.mjs')
  const cue = await cueOf()
  const dir = mkdtempSync(join(tmpdir(), 'changelog-main-'))
  try {
    for (const [ref, sha, ok] of [['refs/tags/v0.1.1', 'f'.repeat(40), false], ['refs/heads/main', 'f'.repeat(40), true]]) {
      const out = join(dir, 'out')
      writeFileSync(out, '')
      const env = {
        GITHUB_OUTPUT: out, GITHUB_REPOSITORY: CALLER, GITHUB_REF: ref, GITHUB_SHA: sha,
        INPUT_TOKEN: 't', 'INPUT_CATALOG-REPOSITORY': CATALOG, 'INPUT_SOURCE-TAG': 'v0.1.1', 'INPUT_DRY-RUN': 'true',
      }
      const code = await main(env, { ...clients(world()), cue, log: () => {}, warn: () => {}, notice: () => {} })
      assert.equal(code, ok ? 0 : 1, ref)
      if (ok) assert.match(readFileSync(out, 'utf8'), /^decision=publish\nchanged=false\ncommit=\npath=history\/reminders\/2026-12-03-v0.1.1.json\nproject=reminders\n$/)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the kinds of the action pass #ChangelogProject of the package', async () => {
  const { KINDS } = await import('../scripts/publish.mjs')
  const cue = await ensureCue()
  for (const kind of KINDS) assert.deepEqual(vet(cue, JSON.stringify({ ...common, kind: 'revival', milestone: null, project: { ...common.project, kind } }), '#ChangelogVersion'), [], kind)
})

test('front matter: keys the action does not read are skipped, its own are strict', () => {
  const at = 'x'
  const text = '---\ntags:\n  - a\nimage: null\ndate:2026-01-01\ntitle: v1.0.0 — A.\n---\n# v1.0.0 — A.\n'
  assert.equal(readNote(text, { tag: 'v1.0.0', at }).slogan, 'A')
  assert.throws(() => readNote('---\ndescription: "bell \\u0007"\n---\n# v1.0.0 — A.\n', { tag: 'v1.0.0', at }), /control character/)
})

test('a fence closes only with its own character and length; odd scalars are refused', () => {
  const at = 'x'
  assert.equal(heading('~~~~\n~~~\n# v0.0.1 — Example.\n~~~~\n# v1.0.0 — Real.\n'), 'v1.0.0 — Real.')
  assert.equal(heading('```js\n# not\n```\n# v1.0.0 — Real.\n'), 'v1.0.0 — Real.')
  for (const value of ['Null', 'NULL', '[a, b]', '{a: 1}', "'unterminated"]) {
    assert.throws(() => readNote(`---\ndescription: ${value}\n---\n# v1.0.0 — A.\n`, { tag: 'v1.0.0', at }), /plain one-line value/, value)
  }
})

test('the schema requires every key, a host in a URL and a plain emoji', async () => {
  const cue = await ensureCue()
  const release = releaseRecord({
    project: 'harness', emoji: '🪢', about: 'Dead simple harness for Claude Code and Codex.', kind: 'cli', url: 'https://harness.octolab.org/',
    repository: 'lifeosm/harness', repositoryId: 1475521890, tag: 'v0.2.3', sha: 'a'.repeat(40), publishedAt: '2026-12-03T09:12:44Z',
    slogan: 'Hi', description: null, notesUrl: 'https://harness.octolab.org/changelog/v0.2.3/', thumb: true, writtenBy: 'octomation/changelog-action@v0.2.2',
  })
  assert.deepEqual(vet(cue, canonical(release), '#ChangelogVersion'), [])
  const without = (path) => {
    const r = structuredClone(release)
    const keys = path.split('.')
    delete keys.slice(0, -1).reduce((o, k) => o[k], r)[keys.at(-1)]
    return r
  }
  const broken = {
    'no schema': without('schema'),
    'no type': without('type'),
    'no kind': without('kind'),
    'no milestone': without('milestone'),
    'no links.page': without('links.page'),
    'no written_by': without('written_by'),
    'no neighbors': without('neighbors'),
    'no links.release': without('links.release'),
    'no links.notes': without('links.notes'),
    'no thumb': without('thumb'),
    'no project.url': without('project.url'),
    'https:///': { ...release, project: { ...release.project, url: 'https:///' } },
    'a URL with a quote': { ...release, links: { ...release.links, notes: 'https://x/"><b>' } },
    'a URL with user info': { ...release, project: { ...release.project, url: 'https://user@example.com/' } },
    'the emoji !': { ...release, project: { ...release.project, emoji: '!' } },
    'a keycap emoji': { ...release, project: { ...release.project, emoji: '#️⃣' } },
  }
  for (const [what, record] of Object.entries(broken)) assert.notDeepEqual(vet(cue, JSON.stringify(record), '#ChangelogVersion'), [], what)
  assert.notDeepEqual(vet(cue, JSON.stringify({ ...common, kind: 'milestone', milestone: 'redesign', links: {} }), '#ChangelogVersion'), [])
  const { links: _l, ...noLinks } = common
  assert.notDeepEqual(vet(cue, JSON.stringify({ ...noLinks, kind: 'revival', milestone: null }), '#ChangelogVersion'), [])
  const { kind: _, ...noKind } = common.project
  assert.notDeepEqual(vet(cue, JSON.stringify({ ...common, project: noKind, kind: 'revival', milestone: null }), '#ChangelogVersion'), [])
})

test('plainURL is #URL of the schema, read by the URL parser', async () => {
  const { plainURL } = await import('../scripts/record.mjs')
  const cue = await ensureCue()
  const ok = ['https://reminders.octolab.org/', 'https://a.b', 'https://a.b:8080/x?y=1&z=(2)#w', 'https://github.com/o/r/releases/tag/v1.0.0']
  const bad = ['https:///', 'https://x/"><b>', 'http://a.b/', 'https://-a.b/', 'https://user@a.b/', 'https://a b/', 'https://a.b/\\', 'https://a.b/<', 'https://[::1]/', '']
  for (const u of ok) assert.equal(plainURL(u), true, u)
  for (const u of bad) assert.equal(plainURL(u), false, u)
  // the parser refuses what the form takes: the writer is the stricter one
  assert.equal(plainURL('https://999.1.1.1/'), false)
  const record = (url) => JSON.stringify({ ...common, kind: 'revival', milestone: null, project: { ...common.project, url } })
  for (const u of ok) assert.deepEqual(vet(cue, record(u), '#ChangelogVersion'), [], u)
  for (const u of bad.filter(Boolean)) assert.notDeepEqual(vet(cue, record(u), '#ChangelogVersion'), [], u)
})

test('card: a keycap is text, not an emoji; a control character drops the text', async () => {
  const { emojiFits } = await import('../scripts/note.mjs')
  assert.deepEqual(cardOf('#️⃣ Numbers.'), { emoji: null, about: '#️⃣ Numbers.' })
  assert.equal(emojiFits('#️⃣'), false)
  assert.equal(emojiFits('!'), false)
  assert.deepEqual(cardOf('📣 Bell \u0007 here.'), { emoji: null, about: null, unreadable: true })
})

test('the cards the writers have on GitHub today give records that pass', async () => {
  const { cardFrom } = await import('../scripts/publish.mjs')
  const cue = await ensureCue()
  // read from GitHub on 2026-12-04: the projects that announce with the action
  const writers = [
    { full_name: 'lifeosm/harness', id: 1475521890, description: '🪢 Dead simple harness for Claude Code and Codex.', homepage: 'https://harness.octolab.org/', kind: 'cli' },
    { full_name: 'octomation/changelog-action', id: 1480960522, description: '📣 Publishes the announcement of a release.', homepage: 'https://changelog-action.octolab.org/', kind: 'action' },
    { full_name: 'octomation/install-action', id: 1474013747, description: '📦 Publishes the curl installer of a release.', homepage: 'https://install-action.octolab.org/', kind: 'action' },
  ]
  for (const repo of writers) {
    const warnings = []
    const card = cardFrom(repo, repo.full_name, (m) => warnings.push(m))
    assert.deepEqual(warnings, [], repo.full_name)
    assert.ok(card.emoji && card.about && card.url, repo.full_name)
    const name = repo.full_name.split('/')[1]
    const record = releaseRecord({
      project: name, ...card, kind: repo.kind, repository: repo.full_name, repositoryId: repo.id, tag: 'v0.1.2', sha: 'a'.repeat(40),
      publishedAt: '2026-12-04T12:00:00Z', slogan: 'A slogan', description: 'A description.', notesUrl: `${repo.homepage}changelog/v0.1.2/`, thumb: true,
      writtenBy: 'octomation/changelog-action@v0.1.2',
    })
    assert.deepEqual(vet(cue, canonical(record), '#ChangelogVersion'), [], repo.full_name)
  }
})
