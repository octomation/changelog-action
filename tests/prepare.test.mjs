// command: check, the note and the picture of the workspace before the
// release exists: pure, zero-network function of explicit local JSON inputs
// (event-file or repository-file), validated in pure JS with zero network
// calls and zero cue downloads.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

import { main } from '../scripts/action.mjs'
import { CALLER, CALLER_ID, CATALOG, NOTE, png, TAG } from './fake.mjs'

const REPO = {
  id: CALLER_ID,
  full_name: CALLER,
  description: '📅 AI-native reminders in an Obsidian vault.',
  homepage: 'https://reminders.octolab.org/',
  topics: ['kind--service', 'theme--productivity'],
  is_template: false,
  archived: false,
  fork: false,
  private: false,
  visibility: 'public',
}

// workspace makes a checkout with the note, the picture, and an event payload.
function workspace(files = { 'docs/content/changelog/v0.1.1.md': NOTE, 'docs/public/thumb.png': png(2400, 1260) }, { event, repo } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'changelog-ws-'))
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), bytes)
  }
  if (event !== undefined) writeFileSync(join(root, 'event.json'), typeof event === 'string' ? event : JSON.stringify(event))
  if (repo !== undefined) writeFileSync(join(root, 'repo.json'), typeof repo === 'string' ? repo : JSON.stringify(repo))
  return root
}

// run runs the action with command: check and zero network dependencies.
async function run(over = {}, { files, repo = REPO, event, useRepoFile = false } = {}) {
  const payload = event !== undefined ? event : { repository: repo }
  const ws = workspace(files, useRepoFile ? { repo } : { event: payload })
  const temp = mkdtempSync(join(tmpdir(), 'changelog-runner-'))
  const output = join(temp, 'output')
  writeFileSync(output, '')
  const logs = []
  const env = {
    GITHUB_WORKSPACE: ws,
    GITHUB_OUTPUT: output,
    RUNNER_TEMP: temp,
    GITHUB_REPOSITORY: CALLER,
    GITHUB_REPOSITORY_ID: String(CALLER_ID),
    GITHUB_REF: `refs/tags/${TAG}`,
    GITHUB_SHA: 'f'.repeat(40),
    INPUT_COMMAND: 'check',
    'INPUT_SOURCE-TAG': TAG,
    INPUT_NOTE: 'docs/content/changelog/{tag}.md',
    INPUT_THUMB: 'docs/public/thumb.png',
    'INPUT_GITHUB-TOKEN': 'ignored-token',
    'INPUT_NOTES-URL': 'https://reminders.octolab.org/changelog/{tag}/',
    'INPUT_DRY-RUN': 'false',
    ...(useRepoFile ? { 'INPUT_REPOSITORY-FILE': 'repo.json' } : { 'INPUT_EVENT-FILE': 'event.json' }),
    ...over,
  }
  const saved = console.log
  console.log = (m) => logs.push(m)
  let code
  try {
    code = await main(env, { log: (m) => logs.push(m) })
  } finally {
    console.log = saved
  }
  const out = readFileSync(output, 'utf8')
  const cleanup = () => [ws, temp].forEach((d) => rmSync(d, { recursive: true, force: true }))
  return { code, out, logs, cleanup }
}

test('check gives the title and the body file from event-file with zero network calls', async () => {
  const r = await run()
  try {
    assert.equal(r.code, 0, r.logs.join('\n'))
    const m = /^decision=pass\nchanged=false\nproject=reminders\ntitle=v0\.1\.1 — Deadline windows for you and your agents\.\nbody-file=(.+)\n$/.exec(r.out)
    assert.ok(m, r.out)
    assert.equal(readFileSync(m[1], 'utf8'), 'The body is not announced.\n')
    assert.match(r.logs.join('\n'), /"sha": "f{40}"/)
    assert.match(r.logs.join('\n'), /"written_by": "octomation\/changelog-action@v\d+\.\d+\.\d+"/)
    assert.match(r.logs.join('\n'), /"type": "changelog",\n {2}"kind": "release"/)
    assert.match(r.logs.join('\n'), /"thumb": "\d{4}-\d{2}-\d{2}-v0\.1\.1\.png"/)
    assert.match(r.logs.join('\n'), /"neighbors": \[\]/)
  } finally {
    r.cleanup()
  }
})

test('check accepts repository-file as a bare GitHub repository JSON object', async () => {
  const r = await run({}, { useRepoFile: true })
  try {
    assert.equal(r.code, 0, r.logs.join('\n'))
    assert.match(r.out, /^decision=pass\nchanged=false\nproject=reminders\n/)
    assert.match(r.logs.join('\n'), /"repository": "tact-app\/reminders"/)
  } finally {
    r.cleanup()
  }
})

test('check takes the kind from the repository as the release would, and warns where the release would', async () => {
  for (const [topics, isTemplate, kind, warning] of [
    [['kind--cli'], false, 'cli', null],
    [[], true, 'template', null],
    [['kind--service'], true, null, /tact-app\/reminders: project\.kind: form error kind-against-template-flag \(service\)/],
  ]) {
    const r = await run({}, { repo: { ...REPO, topics, is_template: isTemplate } })
    try {
      assert.equal(r.code, 0, r.logs.join('\n'))
      const logs = r.logs.join('\n')
      assert.match(logs, new RegExp(`"url": "https://reminders\\.octolab\\.org/",\n {4}"kind": ${kind === null ? 'null' : `"${kind}"`}\n {2}\\}`))
      if (warning) assert.match(logs, warning)
      else assert.doesNotMatch(logs, /project\.kind/)
    } finally {
      r.cleanup()
    }
  }
})

test('check refuses what the release would be refused for, or announce without', async () => {
  const cases = [
    [{}, { files: { 'docs/content/changelog/v0.1.1.md': NOTE } }, 1, /docs\/public\/thumb.png: no picture/],
    [{}, { files: { 'docs/content/changelog/v0.1.1.md': NOTE, 'docs/public/thumb.png': png(1733, 908) } }, 1, /thumb.png: 1733x908 is not/],
    [{}, { files: { 'docs/public/thumb.png': png(2400, 1260) } }, 1, /no release note for v0.1.1/],
    [{}, { files: { 'docs/content/changelog/v0.1.1.md': '# v0.1.1 — Ends with two periods.. And this slogan is far too long to be one.\n' } }, 1, /the limit is 48/],
    [{ 'INPUT_NOTES-URL': 'https:///{tag}' }, {}, 2, /notes-url https:\/\/\/v0.1.1 is not a plain https URL/],
    [{ 'INPUT_SOURCE-TAG': 'v0.2.0-rc.1' }, {}, 2, /check takes a stable release tag/],
    [{ INPUT_KIND: 'plugin' }, {}, 2, /kind plugin is not one of/],
    [{ GITHUB_REPOSITORY_ID: '42' }, {}, 1, /but the workflow runs in repository 42/],
    [{ GITHUB_REPOSITORY: 'other/repo' }, {}, 1, /tact-app\/reminders does not match repository other\/repo/],
    [{ INPUT_COMMAND: 'announce' }, {}, 2, /command must be publish or check/],
  ]
  for (const [env, opts, wantCode, expected] of cases) {
    const r = await run(env, opts)
    try {
      assert.equal(r.code, wantCode, `${String(expected)}\n${r.logs.join('\n')}`)
      assert.match(r.logs.join('\n'), expected)
      assert.equal(r.out, wantCode === 1 ? 'decision=refuse\nchanged=false\n' : '', String(expected))
    } finally {
      r.cleanup()
    }
  }
})

test('check requires exactly one of event-file or repository-file, with no fallback to GITHUB_EVENT_PATH', async () => {
  // missing both, even when GITHUB_EVENT_PATH is set
  const none = await run({ 'INPUT_EVENT-FILE': '', 'INPUT_REPOSITORY-FILE': '', GITHUB_EVENT_PATH: 'event.json' })
  try {
    assert.equal(none.code, 2, none.logs.join('\n'))
    assert.match(none.logs.join('\n'), /one of event-file or repository-file is required/)
    assert.equal(none.out, '')
  } finally {
    none.cleanup()
  }

  // both set
  const both = await run({ 'INPUT_EVENT-FILE': 'event.json', 'INPUT_REPOSITORY-FILE': 'event.json' })
  try {
    assert.equal(both.code, 2, both.logs.join('\n'))
    assert.match(both.logs.join('\n'), /event-file and repository-file exclude each other/)
    assert.equal(both.out, '')
  } finally {
    both.cleanup()
  }

  // schedule event without .repository
  const sched = await run({}, { event: { schedule: '0 7 1 * *' } })
  try {
    assert.equal(sched.code, 2, sched.logs.join('\n'))
    assert.match(sched.logs.join('\n'), /event payload has no repository object.*pass repository-file instead/)
  } finally {
    sched.cleanup()
  }

  // missing required fields on repository object
  const { topics: _t, ...noTopics } = REPO
  const badRepo = await run({}, { repo: noTopics })
  try {
    assert.equal(badRepo.code, 2, badRepo.logs.join('\n'))
    assert.match(badRepo.logs.join('\n'), /topics is required/)
  } finally {
    badRepo.cleanup()
  }
})

test('check rejects foreign inputs as UsageError (exit 2) and ignores github-token and dry-run=false', async () => {
  for (const [env, expected] of [
    [{ 'INPUT_CATALOG-REPOSITORY': CATALOG }, /check does not take the input\(s\): catalog-repository/],
    [{ INPUT_TOKEN: 'secret' }, /check does not take the input\(s\): token/],
    [{ 'INPUT_DRY-RUN': 'true' }, /check does not take the input\(s\): dry-run/],
    [{ INPUT_LINKS: '[]' }, /check does not take the input\(s\): links/],
    [{ 'INPUT_LINK-FILE': '.hub-links/changelog.json' }, /check does not take the input\(s\): link-file/],
  ]) {
    const r = await run(env)
    try {
      assert.equal(r.code, 2, `${String(expected)}\n${r.logs.join('\n')}`)
      assert.match(r.logs.join('\n'), expected)
      assert.equal(r.out, '')
    } finally {
      r.cleanup()
    }
  }
})

test('publish and link reject event-file and repository-file as UsageError (exit 2)', async () => {
  for (const command of ['publish', 'link']) {
    for (const key of ['INPUT_EVENT-FILE', 'INPUT_REPOSITORY-FILE']) {
      const logs = []
      const code = await main(
        {
          INPUT_COMMAND: command,
          'INPUT_CATALOG-REPOSITORY': CATALOG,
          INPUT_TOKEN: 't',
          'INPUT_SOURCE-TAG': TAG,
          [key]: 'event.json',
        },
        { log: (m) => logs.push(m) },
      )
      assert.equal(code, 2, `${command} ${key}`)
    }
  }
})

test('check drops from the card what the schema would refuse, with a warning, as publish does', async () => {
  const r = await run({}, { repo: { ...REPO, description: 'ℹ️ Info.', homepage: 'https:///' } })
  try {
    assert.equal(r.code, 0)
    const log = r.logs.join('\n')
    assert.match(log, /^::warning title=changelog-action::.*does not start with an emoji the schema takes/m)
    assert.match(log, /^::warning title=changelog-action::.*is not a plain https URL with a host/m)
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

test('bundled action and CLI run zero-network offline without cue on PATH and block every outbound request', (t) => {
  const root = workspace(
    { 'docs/content/changelog/v0.1.1.md': NOTE, 'docs/public/thumb.png': png(2400, 1260) },
    { event: { repository: REPO }, repo: REPO },
  )
  const emptyTemp = mkdtempSync(join(tmpdir(), 'changelog-offline-temp-'))
  t.after(() => {
    rmSync(root, { recursive: true, force: true })
    rmSync(emptyTemp, { recursive: true, force: true })
  })
  cpSync(new URL('../dist/', import.meta.url), join(root, 'dist'), { recursive: true })
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: pkg.name, version: pkg.version, type: 'module' }))

  // Preload script that fails immediately on ANY network attempt
  const blocker = join(root, 'block-network.mjs')
  writeFileSync(
    blocker,
    `import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'
import dns from 'node:dns'
const fail = (what) => () => { throw new Error('FORBIDDEN_NETWORK_CALL: ' + what) }
globalThis.fetch = fail('fetch')
http.request = fail('http.request')
http.get = fail('http.get')
https.request = fail('https.request')
https.get = fail('https.get')
net.connect = fail('net.connect')
net.createConnection = fail('net.createConnection')
tls.connect = fail('tls.connect')
dns.lookup = fail('dns.lookup')
`,
  )

  const output = join(emptyTemp, 'github_output')
  const baseEnv = {
    // Only node binary dir on PATH so cue is guaranteed absent
    PATH: dirname(process.execPath),
    HTTP_PROXY: 'http://127.0.0.1:1',
    HTTPS_PROXY: 'http://127.0.0.1:1',
    ALL_PROXY: 'http://127.0.0.1:1',
    NO_PROXY: '',
    GITHUB_TOKEN: '',
    GH_TOKEN: '',
    RUNNER_TEMP: emptyTemp,
    GITHUB_WORKSPACE: root,
    GITHUB_OUTPUT: output,
    GITHUB_REPOSITORY: CALLER,
    GITHUB_REPOSITORY_ID: String(CALLER_ID),
    GITHUB_REF: `refs/tags/${TAG}`,
    GITHUB_SHA: 'a'.repeat(40),
  }

  // 1. Valid bundled action check with event-file
  writeFileSync(output, '')
  const validAction = spawnSync(process.execPath, ['--import', blocker, join(root, 'dist/scripts/action.mjs')], {
    cwd: tmpdir(),
    encoding: 'utf8',
    env: {
      ...baseEnv,
      INPUT_COMMAND: 'check',
      'INPUT_EVENT-FILE': 'event.json',
      'INPUT_SOURCE-TAG': TAG,
      INPUT_THUMB: 'docs/public/thumb.png',
      'INPUT_NOTES-URL': 'https://reminders.octolab.org/changelog/{tag}/',
    },
  })
  assert.equal(validAction.status, 0, validAction.stdout + validAction.stderr)
  assert.doesNotMatch(validAction.stdout + validAction.stderr, /FORBIDDEN_NETWORK_CALL/)
  assert.match(validAction.stdout, /"type": "changelog"/)
  const outText = readFileSync(output, 'utf8')
  assert.match(outText, /^decision=pass\nchanged=false\nproject=reminders\ntitle=v0\.1\.1 — Deadline windows for you and your agents\.\nbody-file=.+\n$/)

  // 2. Malformed / foreign inputs on bundled action check make zero network calls and exit 2
  const foreignAction = spawnSync(process.execPath, ['--import', blocker, join(root, 'dist/scripts/action.mjs')], {
    cwd: tmpdir(),
    encoding: 'utf8',
    env: {
      ...baseEnv,
      INPUT_COMMAND: 'check',
      'INPUT_EVENT-FILE': 'event.json',
      'INPUT_CATALOG-REPOSITORY': CATALOG,
      'INPUT_SOURCE-TAG': TAG,
    },
  })
  assert.equal(foreignAction.status, 2, foreignAction.stdout + foreignAction.stderr)
  assert.doesNotMatch(foreignAction.stdout + foreignAction.stderr, /FORBIDDEN_NETWORK_CALL/)
  assert.match(foreignAction.stdout, /check does not take the input\(s\): catalog-repository/)

  // 3. Valid bundled CLI preview via stdin (--repository-file -)
  const validCli = spawnSync(
    process.execPath,
    ['--import', blocker, join(root, 'dist/bin/changelog-action.mjs'), 'preview', '--root', root, '--repository-file', '-', '--notes-url', 'https://reminders.octolab.org/changelog/{tag}/'],
    {
      cwd: tmpdir(),
      encoding: 'utf8',
      input: JSON.stringify(REPO),
      env: baseEnv,
    },
  )
  assert.equal(validCli.status, 0, validCli.stdout + validCli.stderr)
  assert.doesNotMatch(validCli.stdout + validCli.stderr, /FORBIDDEN_NETWORK_CALL/)
  assert.match(validCli.stdout, /preview: history\/reminders\/\d{4}-\d{2}-\d{2}-v0\.1\.1\.json would be announced for tact-app\/reminders v0\.1\.1/)

  // 4. Malformed JSON on bundled CLI preview via stdin exits 2 with zero network calls
  const badCli = spawnSync(
    process.execPath,
    ['--import', blocker, join(root, 'dist/bin/changelog-action.mjs'), 'preview', '--root', root, '--repository-file', '-'],
    {
      cwd: tmpdir(),
      encoding: 'utf8',
      input: '{not json',
      env: baseEnv,
    },
  )
  assert.equal(badCli.status, 2, badCli.stdout + badCli.stderr)
  assert.doesNotMatch(badCli.stdout + badCli.stderr, /FORBIDDEN_NETWORK_CALL/)
  assert.match(badCli.stderr, /not valid JSON/)
})
