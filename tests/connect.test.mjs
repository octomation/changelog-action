// changelog-action connect: the region of the changelog in cd.hub.yml, by
// the rules of the hub skills (delta Д14.2): its place in the alphabet, an
// empty second run, a replaced older region, refusals that change nothing.

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { cli } from '../scripts/cli.mjs'
import { connect, region, scalar, SKELETON, stepInputs } from '../scripts/connect.mjs'

const NOTES = 'https://maintainer.octolab.org/changelog/{tag}/'
const SHA = 'a'.repeat(40)

const channel = (name) => `      # hub:link:${name} v1
      - name: Link ${name}
        continue-on-error: true
        uses: octomation/${name}-action@v0.2.0 # pin: sha after release
        with:
          command: link
          tag: \${{ needs.tag.outputs.tag }}
          link-file: .hub-links/${name}.json
      # /hub:link:${name}
`

const hub = (...channels) => `# hub:cd.hub v1 — the hub actions' skills manage the hub: blocks; edit outside them freely
name: Hubs
jobs:
  links:
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      # hub:links begin
${channels.map(channel).join('')}      # hub:links end
      - id: merge
  # hub:publish begin
  # hub:publish end
`

const CD = `jobs:
  release:
    steps:
      - name: Announce
        uses: octomation/changelog-action@0123456789abcdef0123456789abcdef01234567 # v0.1.2
        with:
          token: \${{ steps.app.outputs.token }}
          catalog-repository: octopot/kamil.samigullin.info
          notes-url: "${NOTES}"
      - name: Next
        run: echo
`

function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'changelog-connect-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

const read = (root) => readFileSync(join(root, '.github/workflows/cd.hub.yml'), 'utf8')
const ours = (over = {}) => region({ uses: 'octomation/changelog-action@v0.2.0 # pin: sha after release', notesUrl: NOTES, ...over }).join('\n') + '\n'

test('the region goes after the channel before it in the alphabet, else right after the begin marker', () => {
  for (const [channels, want] of [
    [[], hub().replace('# hub:links begin\n', `# hub:links begin\n${ours()}`)],
    [['brew'], hub('brew').replace('# /hub:link:brew\n', `# /hub:link:brew\n${ours()}`)],
    [['install', 'skills'], hub('install', 'skills').replace('# hub:links begin\n', `# hub:links begin\n${ours()}`)],
    [['brew', 'install', 'skills', 'vanity'], hub('brew', 'install', 'skills', 'vanity').replace('# /hub:link:brew\n', `# /hub:link:brew\n${ours()}`)],
  ]) {
    const root = repo({ '.github/workflows/cd.hub.yml': hub(...channels) })
    try {
      const r = connect({ root, notesUrl: NOTES, version: '0.2.0' })
      assert.equal(r.status, 'added')
      assert.equal(read(root), want, channels.join(' '))
      assert.equal(connect({ root, notesUrl: NOTES, version: '0.2.0' }).status, 'unchanged')
      assert.equal(read(root), want)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
})

test('notes-url comes from the announcement step of the release workflow, and stays in the region', () => {
  const root = repo({ '.github/workflows/cd.hub.yml': hub('brew'), '.github/workflows/cd.yml': CD })
  try {
    assert.equal(connect({ root, version: '0.2.0' }).status, 'added')
    assert.ok(read(root).includes(`          notes-url: ${NOTES}\n`))
    rmSync(join(root, '.github/workflows/cd.yml'))
    assert.equal(connect({ root, version: '0.2.0' }).status, 'unchanged')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a changed region is replaced whole, a pinned commit is kept, a newer region is left', () => {
  const pinned = ours({ uses: `octomation/changelog-action@${SHA} # v0.2.0` })
  const root = repo({ '.github/workflows/cd.hub.yml': hub('brew').replace('# /hub:link:brew\n', `# /hub:link:brew\n${pinned.replace(NOTES, 'https://old.example/{tag}/')}`) })
  try {
    const r = connect({ root, notesUrl: NOTES, version: '0.2.0' })
    assert.equal(r.status, 'updated')
    assert.match(r.diff, /^- .*old\.example/m)
    assert.equal(read(root), hub('brew').replace('# /hub:link:brew\n', `# /hub:link:brew\n${pinned}`))
    assert.equal(connect({ root, pin: 'b'.repeat(40), version: '0.2.0' }).status, 'updated')
    assert.ok(read(root).includes(`uses: octomation/changelog-action@${'b'.repeat(40)} # v0.2.0\n`))
    const newer = read(root).replace('# hub:link:changelog v1', '# hub:link:changelog v2')
    writeFileSync(join(root, '.github/workflows/cd.hub.yml'), newer)
    assert.equal(connect({ root, notesUrl: 'https://x.example/{tag}/', version: '0.2.0' }).status, 'newer')
    assert.equal(read(root), newer)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('the action itself uses ./ and a note other than the default', () => {
  const root = repo({ '.github/workflows/cd.hub.yml': hub(), 'action.yml': 'name: Changelog announcement\n', 'scripts/link.mjs': '' })
  try {
    connect({ root, notesUrl: 'https://changelog-action.octolab.org/changelog/{tag}/', note: 'docs/notes/{tag}.md', version: '0.2.0' })
    assert.ok(read(root).includes('        uses: ./\n'))
    assert.ok(read(root).includes('          note: docs/notes/{tag}.md\n'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('without cd.hub.yml the skeleton of delta Д14.1 comes with the region', () => {
  const root = repo({})
  try {
    assert.equal(connect({ root, notesUrl: NOTES, version: '0.2.0' }).status, 'created')
    assert.equal(read(root), SKELETON.replace('      # hub:links begin\n', `      # hub:links begin\n${ours()}`))
    assert.ok(SKELETON.startsWith('# hub:cd.hub v1 — '))
    assert.equal(connect({ root, notesUrl: NOTES, version: '0.2.0' }).status, 'unchanged')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('values YAML would read otherwise are quoted', () => {
  assert.equal(scalar(NOTES), NOTES)
  assert.equal(scalar('docs/notes/{tag}.md'), 'docs/notes/{tag}.md')
  assert.equal(scalar('{tag}.md'), "'{tag}.md'")
  assert.equal(scalar("it's"), "'it''s'")
  assert.equal(scalar("-x'"), "'-x'''")
  for (const typed of ['null', 'True', '001', '1.5', '2026-12-06', '~']) assert.equal(scalar(typed), `'${typed}'`, typed)
  const root = repo({ '.github/workflows/cd.hub.yml': hub() })
  try {
    connect({ root, notesUrl: NOTES, note: '{tag}.md', version: '0.2.0' })
    assert.ok(read(root).includes("          note: '{tag}.md'\n"))
    assert.equal(connect({ root, version: '0.2.0' }).status, 'unchanged')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('broken markers, two regions or no notes-url change nothing', async () => {
  for (const [name, text, opts, message] of [
    ['no markers', hub().replace('      # hub:links end\n', ''), {}, /not one pair/],
    ['unclosed', hub('brew').replace('      # /hub:link:brew\n', ''), {}, /hub:link:brew is not closed/],
    ['twice', hub().replace('# hub:links begin\n', `# hub:links begin\n${ours()}${ours()}`), {}, /there twice/],
    ['no notes-url', hub(), { notesUrl: '' }, /no notes-url/],
    ['http', hub(), { notesUrl: 'http://x.example/{tag}/' }, /not a plain https URL/],
    ['a bad pin', hub(), { pin: 'v0.2.0' }, /not a commit id/],
  ]) {
    const root = repo({ '.github/workflows/cd.hub.yml': text })
    try {
      assert.throws(() => connect({ root, notesUrl: NOTES, version: '0.2.0', ...opts }), message, name)
      assert.equal(read(root), text, name)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
  const two = repo({ '.github/workflows/cd.hub.yml': hub(), '.github/workflows/cd.yml': CD, '.github/workflows/other.yml': CD.replace(NOTES, 'https://y.example/{tag}/') })
  try {
    assert.throws(() => connect({ root: two, version: '0.2.0' }), /2 different notes-url values/)
  } finally {
    rmSync(two, { recursive: true, force: true })
  }
})

test('stepInputs reads the keys of the step only', () => {
  const lines = CD.split('\n')
  assert.deepEqual(stepInputs(lines, (ref) => ref.startsWith('octomation/changelog-action@')), [{ 'notes-url': NOTES }])
})

test('changelog-action connect: flags, output and exit codes', async () => {
  const root = repo({ '.github/workflows/cd.hub.yml': hub() })
  try {
    const out = []
    const err = []
    assert.equal(await cli(['connect', '--root', root, '--notes-url', NOTES], { out: (m) => out.push(m), err: (m) => err.push(m) }), 0, err.join('\n'))
    assert.match(out[0], /hub:link:changelog v1 added/)
    assert.equal(await cli(['connect', `--root=${root}`, '--pin', 'nope'], { out: (m) => out.push(m), err: (m) => err.push(m) }), 2)
    assert.equal(await cli(['connect', '--gate', 'required'], { out: () => {}, err: () => {} }), 2)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
