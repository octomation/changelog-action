import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { main } from '../scripts/action.mjs'
import { ensureCue } from '@octolab/hugs/cue'
import { decide, MERGE, registration, registryOf, sharing } from '../scripts/gate.mjs'
import { checkPicture, frontMatter, heading, readNote, sloganOf } from '../scripts/note.mjs'
import { canonical, matchesKey, releaseRecord, repositoryKind, toSecond, validateChangelogVersion } from '../scripts/record.mjs'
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

test('gate: the form {"<repository id>": "owner/repo"}, fail closed', () => {
  assert.deepEqual(registryOf('{"1480960522":"octomation/changelog-action"}'), { registry: { 1480960522: 'octomation/changelog-action' } })
  assert.deepEqual(registryOf('{}'), { registry: {} })
  assert.equal(registryOf('secret=1').error, 'PUB_CHANGELOG is not valid JSON')
  for (const value of ['[1]', 'null', '1', '"x"']) assert.equal(registryOf(value).error, 'PUB_CHANGELOG is not a JSON object; the gate is {"<repository id>": "owner/repo"}', value)
  // the earlier form, project name to id, gets a fixed message
  const key = 'PUB_CHANGELOG: a key is not a repository id; the gate is {"<repository id>": "owner/repo"}'
  assert.equal(registryOf('{"reminders":1477481831}').error, key)
  for (const k of ['0', '01', '-1', '1.5', ' 1', '9007199254740993', 'x/y']) assert.equal(registryOf(JSON.stringify({ [k]: 'o/r' })).error, key, k)
  const value = 'PUB_CHANGELOG: a value is not an owner/repo string; the gate is {"<repository id>": "owner/repo"}'
  for (const v of [1477481831, null, true, ['o/r'], { o: 'r' }, '', 'o', 'o/r/x', 'o/ r', 'https://github.com/o/r']) {
    assert.equal(registryOf(JSON.stringify({ 1: v })).error, value, JSON.stringify(v))
  }
  // no key or value of the registry reaches a message
  for (const v of ['{"secret":1}', '{"1":"secret"}', '{"1":7,"secret":"x"}']) assert.ok(!registryOf(v).error.includes('secret'), v)
})

test('gate: admitted by the id alone; the value only brings a notice', () => {
  const registry = { 1477481831: 'tact-app/reminders' }
  assert.deepEqual(decide(registry, { repositoryId: 1477481831, repository: 'tact-app/reminders' }), { admitted: true, stale: false })
  assert.deepEqual(decide(registry, { repositoryId: 1477481831, repository: 'Tact-App/Reminders' }), { admitted: true, stale: false })
  assert.deepEqual(decide(registry, { repositoryId: 1477481831, repository: 'octolab/reminders' }), { admitted: true, stale: true })
  // the value names the caller, but another id is not admitted
  assert.deepEqual(decide(registry, { repositoryId: 7, repository: 'tact-app/reminders' }), { admitted: false })
  assert.deepEqual(decide({}, { repositoryId: 1477481831, repository: 'tact-app/reminders' }), { admitted: false })
})

test('gate: the commands that admit a repository and share the variable', () => {
  // the value goes back with PATCH, which never narrows the sharing
  assert.equal(
    registration({ catalog: 'o/r', repository: 'x/p' }),
    `id="$(gh api repos/x/p -q .id)" && v="$(gh variable get PUB_CHANGELOG --org o)" ` +
      `&& v="$(printf '%s' "$v" | jq -ce --arg id "$id" --arg r x/p '${MERGE}')" ` +
      `&& gh api -X PATCH orgs/o/actions/variables/PUB_CHANGELOG -f value="$v" ` +
      `&& gh variable get PUB_CHANGELOG --org o | jq -e --arg id "$id" '.[$id] != null'`,
  )
  // the first one creates the variable, which POST refuses when it exists
  assert.equal(
    registration({ catalog: 'o/r', repository: 'x/p', first: true }),
    `id="$(gh api repos/x/p -q .id)" && cid="$(gh api repos/o/r -q .id)" ` +
      `&& v="$(jq -cn --arg id "$id" --arg r x/p '{($id): $r}')" ` +
      `&& gh api -X POST orgs/o/actions/variables -f name=PUB_CHANGELOG -f value="$v" -f visibility=selected -F "selected_repository_ids[]=$cid" ` +
      `&& gh variable get PUB_CHANGELOG --org o | jq -e --arg id "$id" '.[$id] != null'`,
  )
  assert.equal(sharing('o/r'), 'gh api -X PUT orgs/o/actions/variables/PUB_CHANGELOG/repositories/$(gh api repos/o/r -q .id)')
})

test('gate: the command that admits a repository never writes a gate of mixed form', { skip: spawnSync('jq', ['--version']).error ? 'no jq' : false }, () => {
  const merge = (value) => spawnSync('jq', ['-ce', '--arg', 'id', '42', '--arg', 'r', 'x/p', MERGE], { input: value, encoding: 'utf8' })
  assert.deepEqual(JSON.parse(merge('{}').stdout), { 42: 'x/p' })
  assert.deepEqual(JSON.parse(merge('{"7":"a/b","42":"x/old"}').stdout), { 7: 'a/b', 42: 'x/p' })
  // a gate of the earlier form, or one with a name key among the ids, is left as it is: jq fails, so the PATCH never runs
  for (const value of ['{"reminders":1477481831}', '{"7":"a/b","reminders":7}', '[]', '"x"']) {
    const r = merge(value)
    assert.notEqual(r.status, 0, value)
    assert.equal(r.stdout, '', value)
    assert.match(r.stderr, /PUB_CHANGELOG is not of the form \{"<repository id>": "owner\/repo"\}, the earlier form perhaps; rewrite it first/, value)
  }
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
  assert.deepEqual(validateChangelogVersion(release), [])
  assert.deepEqual(vet(cue, JSON.stringify({ ...common, kind: 'milestone', milestone: 'redesign' }), '#ChangelogVersion'), [])
  assert.deepEqual(validateChangelogVersion({ ...common, kind: 'milestone', milestone: 'redesign' }), [])
  assert.deepEqual(vet(cue, JSON.stringify({ ...common, kind: 'revival', milestone: null }), '#ChangelogVersion'), [])
  assert.deepEqual(validateChangelogVersion({ ...common, kind: 'revival', milestone: null }), [])
  assert.notDeepEqual(vet(cue, JSON.stringify({ ...common, kind: 'milestone', milestone: 'revived' }), '#ChangelogVersion'), [])
  assert.notDeepEqual(validateChangelogVersion({ ...common, kind: 'milestone', milestone: 'revived' }), [])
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
  ]) {
    assert.notDeepEqual(vet(cue, JSON.stringify(broken), '#ChangelogVersion'), [], JSON.stringify(broken).slice(0, 80))
    assert.notDeepEqual(validateChangelogVersion(broken), [], `pure JS validator should reject ${JSON.stringify(broken).slice(0, 80)}`)
  }
  // a record of the previous contract
  const { written_by: w, neighbors: _, ...old } = release
  assert.notDeepEqual(vet(cue, JSON.stringify({ ...old, publisher: w }), '#ChangelogVersion'), [])
  assert.notDeepEqual(validateChangelogVersion({ ...old, publisher: w }), [])
})

test('validateChangelogVersion matches CUE #ChangelogVersion on neighbors', async () => {
  const cue = await ensureCue()
  const base = releaseRecord({
    project: 'reminders', emoji: '📅', about: 'About.', kind: 'service', url: null, repository: 'tact-app/reminders', repositoryId: 1,
    tag: 'v0.1.1', sha: 'a'.repeat(40), publishedAt: '2026-12-03T09:12:44Z', slogan: 'Hi', description: null, notesUrl: null, thumb: false,
    writtenBy: 'octomation/changelog-action@v0.2.2',
  })
  const installRef = { type: 'install', showcase: 'octolab/install', name: 'reminders', tag: 'v0.1.1', since: 'v0.1.0', platforms: ['darwin/arm64', 'linux/amd64'] }
  const brewRef = { type: 'brew', showcase: 'octolab/homebrew-tap', name: 'reminders', tag: 'v0.1.1', package: 'formula', service: true }
  const vanityRef = {
    type: 'vanity', showcase: 'octolab/vanity', name: 'kit/reminders', tag: 'v0.1.1',
    module: 'go.octolab.org/kit/reminders', main_packages: ['go.octolab.org/kit/reminders', 'go.octolab.org/kit/reminders/cmd/reminders'],
  }
  const skillsRef = { type: 'skills', showcase: 'octolab/skills', name: 'reminders', tag: 'v0.1.1', skills: ['reminders', 'reminders-extra'] }
  const changelogRef = {
    type: 'changelog', showcase: 'octolab/changelog', name: 'reminders', tag: 'v0.1.1',
    notes: 'https://reminders.octolab.org/changelog/v0.1.1/', slogan: 'Hi there...',
  }

  // valid neighbors: empty, each individual type, nullable fields, and all five together
  for (const [label, neighbors] of [
    ['empty', []],
    ['install', [installRef]],
    ['install null tag and since', [{ ...installRef, tag: null, since: null }]],
    ['brew formula', [brewRef]],
    ['brew cask', [{ ...brewRef, package: 'cask', service: false }]],
    ['vanity with mains', [vanityRef]],
    ['vanity empty mains', [{ ...vanityRef, main_packages: [] }]],
    ['skills', [skillsRef]],
    ['changelog', [changelogRef]],
    ['changelog null notes and slogan', [{ ...changelogRef, notes: null, slogan: null }]],
    ['all five', [installRef, brewRef, vanityRef, skillsRef, changelogRef]],
  ]) {
    const rec = { ...base, neighbors }
    assert.deepEqual(vet(cue, JSON.stringify(rec), '#ChangelogVersion'), [], `cue accepts ${label}`)
    assert.deepEqual(validateChangelogVersion(rec), [], `pure JS accepts ${label}`)
  }

  // invalid neighbors: empty object, unknown type, missing/wrong/extra fields, ordering, duplicates
  for (const [label, neighbors] of [
    ['empty object', [{}]],
    ['non-object', ['install']],
    ['unknown type', [{ type: 'other', showcase: 'octolab/install', name: 'reminders', tag: 'v0.1.1' }]],
    ['extra field on install', [{ ...installRef, extra: 1 }]],
    ['missing field on install', [(() => { const { since: _, ...rest } = installRef; return rest })()]],
    ['install empty platforms', [{ ...installRef, platforms: [] }]],
    ['install unsorted platforms', [{ ...installRef, platforms: ['linux/amd64', 'darwin/arm64'] }]],
    ['install duplicate platforms', [{ ...installRef, platforms: ['linux/amd64', 'linux/amd64'] }]],
    ['install bad since', [{ ...installRef, since: 'v0.1.0-rc.1' }]],
    ['install bad showcase', [{ ...installRef, showcase: 'not-a-repo' }]],
    ['install whitespace tag', [{ ...installRef, tag: 'v1.0.0 beta' }]],
    ['install empty tag', [{ ...installRef, tag: '' }]],
    ['install name over 64', [{ ...installRef, name: 'a'.repeat(65) }]],
    ['brew bad package', [{ ...brewRef, package: 'bottle' }]],
    ['brew non-bool service', [{ ...brewRef, service: 'yes' }]],
    ['brew extra field', [{ ...brewRef, url: 'https://example.com' }]],
    ['vanity bad module', [{ ...vanityRef, module: 'notamodule' }]],
    ['vanity main_packages outside module', [{ ...vanityRef, main_packages: ['go.octolab.org/other/cmd/x'] }]],
    ['vanity main_packages non-cmd subpath', [{ ...vanityRef, main_packages: ['go.octolab.org/kit/reminders/pkg'] }]],
    ['vanity main_packages testdata', [{ ...vanityRef, main_packages: ['go.octolab.org/kit/reminders/cmd/testdata'] }]],
    ['vanity main_packages vendor', [{ ...vanityRef, main_packages: ['go.octolab.org/kit/reminders/cmd/vendor'] }]],
    ['vanity main_packages unsorted', [{ ...vanityRef, main_packages: ['go.octolab.org/kit/reminders/cmd/reminders', 'go.octolab.org/kit/reminders'] }]],
    ['vanity extra field', [{ ...vanityRef, packages: [] }]],
    ['skills empty list', [{ ...skillsRef, skills: [] }]],
    ['skills bad skill name', [{ ...skillsRef, skills: ['Bad_Name'] }]],
    ['skills extra field', [{ ...skillsRef, digest: 'sha256:' + '0'.repeat(64) }]],
    ['changelog bad notes', [{ ...changelogRef, notes: 'http://insecure.example.com/' }]],
    ['changelog slogan lone period', [{ ...changelogRef, slogan: '.' }]],
    ['changelog slogan trailing period', [{ ...changelogRef, slogan: 'Hi.' }]],
    ['changelog slogan nbsp', [{ ...changelogRef, slogan: 'Hi\u00A0there' }]],
    ['changelog extra field', [{ ...changelogRef, extra: true }]],
    ['duplicate (type, showcase)', [installRef, { ...installRef, name: 'other' }]],
  ]) {
    const rec = { ...base, neighbors }
    assert.notDeepEqual(vet(cue, JSON.stringify(rec), '#ChangelogVersion'), [], `cue rejects ${label}`)
    assert.notDeepEqual(validateChangelogVersion(rec), [], `pure JS rejects ${label}`)
  }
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
  const { ensureCue: cueOf } = await import('@octolab/hugs/cue')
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

test('a warning is an annotation with its topic and a bullet of Needs attention, first in the summary; a notice is not', async () => {
  const { clients, world, CALLER, CALLER_ID, CATALOG } = await import('./fake.mjs')
  const { ensureCue: cueOf } = await import('@octolab/hugs/cue')
  const cue = await cueOf()
  const dir = mkdtempSync(join(tmpdir(), 'changelog-main-'))
  try {
    const step = async (w, tag) => {
      const files = { GITHUB_OUTPUT: join(dir, 'out'), GITHUB_STEP_SUMMARY: join(dir, 'summary') }
      for (const f of Object.values(files)) writeFileSync(f, '')
      const env = { ...files, GITHUB_REPOSITORY: CALLER, INPUT_TOKEN: 't', 'INPUT_CATALOG-REPOSITORY': CATALOG, 'INPUT_SOURCE-TAG': tag, 'INPUT_DRY-RUN': 'true' }
      const logs = []
      const code = await main(env, { ...clients(w), cue, log: (m) => logs.push(m) })
      return { code, logs, summary: readFileSync(files.GITHUB_STEP_SUMMARY, 'utf8') }
    }
    // the gate names the repository by an older name: the owner may update it
    const r = await step(world({ variables: [{ name: 'PUB_CHANGELOG', value: JSON.stringify({ [CALLER_ID]: 'octolab/reminders-old' }) }] }), 'v0.1.1')
    assert.equal(r.code, 0, r.logs.join('\n'))
    const command = registration({ catalog: CATALOG, repository: CALLER })
    const message = `${CATALOG} admits ${CALLER} by its id, but the value of its key in PUB_CHANGELOG does not name ${CALLER}; the owner may bring it up to date: ${command}`
    assert.ok(r.logs.includes(`::warning title=PUB_CHANGELOG::${message.replace(/%/g, '%25')}`), r.logs.join('\n'))
    assert.ok(r.summary.startsWith(`### Needs attention\n\n- **PUB_CHANGELOG**: ${CATALOG} admits ${CALLER} by its id, `), r.summary)
    assert.ok(r.summary.includes(`may bring it up to date: \`${command}\`\n\n### Changelog\n\n| Project |`), 'the command as a code span, the table after the block')
    // a prerelease is skipped: a notice, out of the block
    const pre = await step(world(), 'v0.1.2-rc.1')
    assert.equal(pre.code, 0)
    assert.ok(pre.logs.includes('::notice::v0.1.2-rc.1 is a prerelease: only stable releases are announced'), pre.logs.join('\n'))
    assert.doesNotMatch(pre.summary, /Needs attention/)
    assert.match(pre.summary, /^### Changelog\n/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('annotations escape their data and the title; the block keeps a command whole', async () => {
  const { annotation, attentionBlock } = await import('../scripts/attention.mjs')
  assert.equal(annotation('warning', 'a%b\r\nc: d, e', 'PUB:X,Y%'), '::warning title=PUB%3AX%2CY%25::a%25b%0D%0Ac: d, e')
  assert.equal(annotation('notice', 'nothing to do'), '::notice::nothing to do')
  assert.equal(
    attentionBlock([{ title: 'changelog-action', message: 'run <it> *now*: echo `x`', command: 'echo `x`' }, { title: 'T', message: 'set the input', command: 'gh x' }]),
    '### Needs attention\n\n- **changelog-action**: run \\<it\\> \\*now\\*: `` echo `x` ``\n- **T**: set the input `gh x`\n\n',
  )
  assert.equal(attentionBlock([]), '')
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
  for (const [what, record] of Object.entries(broken)) {
    assert.notDeepEqual(vet(cue, JSON.stringify(record), '#ChangelogVersion'), [], what)
    assert.notDeepEqual(validateChangelogVersion(record), [], `pure JS validator: ${what}`)
  }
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

// the cases of the shared specification of the hubs: the kind, and the pair
// field + class of its diagnostic, which is what the specification compares
test('the kind of a repository follows the shared cases of the topics', () => {
  const spec = JSON.parse(readFileSync(new URL(import.meta.resolve('@octolab/hugs/fixtures/topics.json')), 'utf8'))
  assert.ok(spec.cases.length > 30)
  for (const c of spec.cases) {
    const r = repositoryKind(c.input.topics, c.input.is_template)
    assert.equal(r.kind, c.expected.kind, c.name)
    const want = c.expected.diagnostics.filter((d) => d.field === 'project.kind').map((d) => d.class)
    assert.deepEqual(r.problem ? [r.problem.class] : [], want, c.name)
  }
})
