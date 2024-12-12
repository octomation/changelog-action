import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { main } from '../scripts/action.mjs'
import { ensureCue, vet } from '../scripts/cue.mjs'
import { decide, registration, registryOf, sharing } from '../scripts/gate.mjs'
import { cardOf, checkPicture, frontMatter, heading, readNote, sloganOf } from '../scripts/note.mjs'
import { canonical, matchesKey, releaseRecord, toSecond } from '../scripts/record.mjs'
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

test('matchesKey is anchored on the project', () => {
  assert.ok(matchesKey('2026-12-03-action-v0.1.0', 'action', 'v0.1.0'))
  assert.ok(!matchesKey('2026-12-03-vanity-action-v0.1.0', 'action', 'v0.1.0'))
  assert.ok(matchesKey('2026-12-03-vanity-action-v0.1.0', 'vanity-action', 'v0.1.0'))
  assert.ok(!matchesKey('2026-12-03-vanity-action-v0.1.10', 'vanity-action', 'v0.1.0'))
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

test('the schema: a release, a milestone and a revival; the wrong ones fail', async () => {
  const cue = await ensureCue()
  const release = releaseRecord({
    project: 'reminders', emoji: '📅', about: 'About.', kind: 'service', url: null, repository: 'tact-app/reminders', repositoryId: 1,
    tag: 'v0.1.1', sha: 'a'.repeat(40), publishedAt: '2026-12-03T09:12:44Z', slogan: 'Hi', description: null, notesUrl: null, thumb: false,
    publisher: 'octomation/changelog-action@v0.1.0',
  })
  assert.deepEqual(vet(cue, canonical(release), '#Release'), [])
  const common = { schema: 1, project: { name: 'me', emoji: '👨‍🚀', about: null, kind: 'site', url: 'https://kamil.samigullin.info/' }, repository: 'octopot/kamil.samigullin.info', repository_id: 324823911, published_at: '2026-12-02T12:00:00Z', slogan: 'Back as a flight log', description: null, thumb: null, publisher: 'manual' }
  assert.deepEqual(vet(cue, JSON.stringify({ ...common, type: 'milestone', milestone: 'redesign', links: { page: null } }), '#Milestone'), [])
  assert.deepEqual(vet(cue, JSON.stringify({ ...common, type: 'revival', links: { page: null } }), '#Revival'), [])
  assert.notDeepEqual(vet(cue, JSON.stringify({ ...common, type: 'milestone', milestone: 'revived', links: { page: null } }), '#Milestone'), [])
  for (const broken of [
    { ...release, slogan: 'Ends with a period.' },
    { ...release, published_at: '2026-12-03T09:12:44.5Z' },
    { ...release, links: { ...release.links, release: 'https://example.com/x' } },
    { ...release, publisher: 'someone' },
    { ...release, extra: 1 },
    { ...release, project: { ...release.project, emoji: 'abc' } },
  ]) assert.notDeepEqual(vet(cue, JSON.stringify(broken), '#Release'), [], JSON.stringify(broken).slice(0, 80))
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
      if (ok) assert.match(readFileSync(out, 'utf8'), /^decision=publish\nchanged=false\ncommit=\npath=changelog\/2026-12-03-reminders-v0.1.1\/index.json\nproject=reminders\n$/)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the kinds of the action are the kinds of the schema', async () => {
  const { KINDS } = await import('../scripts/publish.mjs')
  const schema = readFileSync(new URL('../schema/changelog.cue', import.meta.url), 'utf8')
  const kinds = [.../^#Kind: (.+)$/m.exec(schema)[1].matchAll(/"([a-z]+)"/g)].map((m) => m[1])
  assert.deepEqual(KINDS, kinds)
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
