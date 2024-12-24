// command: check, the note and the picture of the workspace before the
// release exists: the record a release would get, through the rules and the
// schema of publish, with no changelog repository.

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
async function run(over = {}, { files, repo } = {}) {
  const ws = workspace(files)
  const temp = mkdtempSync(join(tmpdir(), 'changelog-runner-'))
  const output = join(temp, 'output')
  writeFileSync(output, '')
  const logs = []
  const w = world(repo ? { repo } : {})
  const { sourceClient } = clients(w)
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
    code = await main(env, { sourceClient, cue, log: (m) => logs.push(m) })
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
    assert.match(log, /::warning::.*the emoji ℹ️ .* is not one the schema takes/)
    assert.match(log, /::warning::.*is not a plain https URL with a host/)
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
