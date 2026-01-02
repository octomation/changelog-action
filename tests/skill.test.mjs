// The skill skills/changelog-action: its frontmatter by the contract of the
// skills hub, the common block of the hub skills word for word, and
// connect.mjs on made-up repositories: what it writes, a second run that
// changes nothing, a dry run, the pin of the region taken everywhere, a
// project's own announcement left alone, the order of the blocks, and a
// refusal that writes nothing. connect.mjs runs the action from a copy of
// this repository; no test reads the network.

import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { insert, OURS } from '../skills/changelog-action/scripts/blocks.mjs'
import { SKELETON } from '../scripts/connect.mjs'
import { linkRegion, pinned, version } from '../skills/changelog-action/scripts/connect.mjs'
import { fresh as freshLint, linter } from '../skills/changelog-action/scripts/lint.mjs'
import { actionSteps, dispatchTag, HUB, jobsOf, pathFilter, plan, pullTrigger, readTemplates } from '../skills/changelog-action/scripts/workflows.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SKILL = join(ROOT, 'skills/changelog-action')
const CONNECT = join(SKILL, 'scripts/connect.mjs')
const V = version(SKILL)
const SHA = 'c'.repeat(40)
const temps = []
const temp = (name) => {
  const dir = mkdtempSync(join(tmpdir(), `changelog-skill-${name}-`))
  temps.push(dir)
  return dir
}
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })))

// action is a checkout of the action at the skill's version: this
// repository's code, with package.json of that version
const action = (() => {
  const dir = temp('action')
  cpSync(join(ROOT, 'dist'), join(dir, 'dist'), { recursive: true })
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ ...pkg, version: V }, null, 2))
  return dir
})()

// remote is a repository with the annotated tag of the skill's version at a
// commit; OFFLINE names none
const remote = (() => {
  const dir = temp('remote')
  // the developer's signing configuration stays out of the fixture
  const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.org', '-c', 'commit.gpgSign=false', '-c', 'tag.gpgSign=false', ...a], { encoding: 'utf8' }).trim()
  git('init', '-q')
  git('commit', '-q', '--allow-empty', '-m', 'release')
  git('tag', '-a', `v${V}`, '-m', `v${V}`)
  return { dir, sha: git('rev-parse', 'HEAD') }
})()
const OFFLINE = join(tmpdir(), 'changelog-skill-no-such-remote')

// project makes a repository with origin on github.com and the files given.
function project(files = {}, origin = 'https://github.com/example/tool.git') {
  const root = temp('project')
  execFileSync('git', ['init', '-q', root])
  execFileSync('git', ['-C', root, 'remote', 'add', 'origin', origin])
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

// env: variables over the test's own; a value undefined drops the variable
function connect(root, args = [], { pinRemote = OFFLINE, env = {} } = {}) {
  const vars = { ...process.env, CHANGELOG_ACTION_PIN_REMOTE: pinRemote, ...env }
  for (const [k, v] of Object.entries(vars)) if (v === undefined) delete vars[k]
  const r = spawnSync(process.execPath, [CONNECT, '--action', action, ...args], { cwd: root, encoding: 'utf8', env: vars })
  return { code: r.status, out: r.stdout, err: r.stderr }
}

// tree reads every file under root but .git: path → text.
function tree(root) {
  const out = {}
  const walk = (dir, rel) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '.git') continue
      const r = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) walk(join(dir, e.name), r)
      else out[r] = readFileSync(join(dir, e.name), 'utf8')
    }
  }
  walk(root, '')
  return out
}

const CATALOG = ['--catalog-repository', 'octolab/changelog']
// rows lists the changelogs of the matrix of the job changelog of a text
const rows = (text) => [...text.matchAll(/^ +- \{ owner: '?([^,']+)'?, repo: '?([^ ']+)'? \}$/gm)].map((m) => `${m[1]}/${m[2]}`)
const NOTES = 'https://tool.example.org/changelog/{tag}/'

// agy 1.6.5 trims surrounding whitespace after the front matter, then loads
// at most 24,000 bytes. Keep internal line endings and count UTF-8 bytes.
function checkSkillBody(text) {
  const front = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(text)
  assert.ok(front, 'SKILL.md needs front matter')
  const body = text.slice(front[0].length).replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
  const bytes = Buffer.byteLength(body, 'utf8')
  assert.ok(bytes <= 24_000, `SKILL.md body is ${bytes} UTF-8 bytes, Antigravity loads only 24000`)
}

test('SKILL.md: Antigravity loads the whole published skill', () => {
  checkSkillBody(readFileSync(join(SKILL, 'SKILL.md'), 'utf8'))
})

test('SKILL.md: the Antigravity limit includes byte 24000 and excludes byte 24001', () => {
  const header = '---\r\nname: example\r\n---\r\n\r\n'
  const body = '📣'.repeat(5999) + '\r\né'
  checkSkillBody(header + body + ' \n')
  assert.throws(() => checkSkillBody(header + body + 'x\n'), /24001 UTF-8 bytes/)
})

test('SKILL.md: the frontmatter of the skills hub, and links that stay in the skill', () => {
  const text = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')
  const front = /^---\n([\s\S]*?)\n---\n/.exec(text)[1]
  assert.match(front, /^name: changelog-action$/m)
  assert.match(front, /^license: MIT$/m)
  assert.match(front, /^description: >-$/m)
  assert.match(front, /^compatibility: >-$/m)
  const meta = Object.fromEntries([...front.matchAll(/^ {2}([a-z-]+): (.+)$/gm)].map(([, k, v]) => [k, v.replace(/^"(.*)"$/, '$1')]))
  assert.deepEqual(Object.keys(meta), ['author', 'version', 'tool', 'tool-version-range', 'summary', 'platforms'])
  assert.equal(meta.author, 'octomation')
  assert.equal(meta.tool, 'changelog-action')
  assert.match(meta.version, /^\d+\.\d+\.\d+$/)
  const [major, minor] = meta.version.split('.')
  assert.equal(meta['tool-version-range'], `>=${meta.version} <${major}.${Number(minor) + 1}.0`)
  assert.ok([...meta.summary].length <= 160, 'summary: one line of at most 160 characters')
  const description = /^description: >-\n((?: {2}.+\n)+)/m.exec(front)[1].split('\n').map((l) => l.trim()).filter(Boolean).join(' ')
  assert.ok(description.length <= 1024)
  assert.match(description, /^Connects /, 'third person')
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^[a-z]+:/.test(target)) continue
    assert.ok(existsSync(join(SKILL, posix.normalize(target))), `SKILL.md links ${target}`)
  }
})

test('the common block is the canonical text, word for word', () => {
  const canonical = new URL(import.meta.resolve('@octolab/hugs/presentation.md'))
  const copy = new URL('../skills/changelog-action/blocks/presentation.md', import.meta.url)
  assert.deepEqual(readFileSync(copy), readFileSync(canonical))
})

test('connect writes the layout of the hubs into an empty project, and a second run changes nothing', () => {
  const root = project({ 'AGENTS.md': '# Tool\n\n## Releasing\n\n1. Tag it.\n' })
  const dry = connect(root, [...CATALOG, '--notes-url', NOTES, '--dry-run'])
  assert.equal(dry.code, 0, dry.err)
  assert.match(dry.out, /dry run: not written/)
  assert.deepEqual(Object.keys(tree(root)), ['AGENTS.md'], 'a dry run writes nothing')
  assert.equal(tree(root)['AGENTS.md'], '# Tool\n\n## Releasing\n\n1. Tag it.\n')

  const r = connect(root, [...CATALOG, '--notes-url', NOTES])
  assert.equal(r.code, 0, r.err)
  const files = tree(root)
  assert.deepEqual(Object.keys(files).sort(), ['.github/workflows/cd.hub.yml', '.github/workflows/cd.yml', '.github/workflows/ci.hub.yml', 'AGENTS.md'])
  const hub = files['.github/workflows/cd.hub.yml']
  assert.match(hub, /^# hub:cd\.hub v1/)
  assert.match(hub, /# hub:link:changelog v1\n {6}- name: Link changelog\n[\s\S]*catalog-repository: octolab\/changelog\n[\s\S]*notes-url: https:\/\/tool\.example\.org\/changelog\/\{tag\}\/\n {6}# \/hub:link:changelog/)
  const cd = files['.github/workflows/cd.yml']
  assert.match(cd, /^ {2}release:$/m)
  assert.match(cd, /^ {2}hub:\n {4}needs: \[ release \]$/m)
  assert.match(cd, /^ {2}# hub:announce:changelog v1$[\s\S]*^ {2}changelog:\n {4}name: Changelog \(\$\{\{ matrix\.owner \}\}\/\$\{\{ matrix\.repo \}\}\)\n {4}needs: \[ release \]$[\s\S]*^ {2}# \/hub:announce:changelog\n$/m)
  assert.match(cd, /^ {4}strategy:\n {6}fail-fast: false\n {6}matrix:\n {8}include:\n {10}- \{ owner: octolab, repo: changelog \}\n {4}steps:\n/m)
  assert.match(cd, /catalog-repository: \$\{\{ matrix\.owner \}\}\/\$\{\{ matrix\.repo \}\}\n {10}source-tag: \$\{\{ github\.ref_name \}\}\n {10}notes-url: https:\/\/tool\.example\.org\/changelog\/\{tag\}\/\n/)
  assert.equal((cd.match(/uses: octomation\/changelog-action@/g) || []).length, 2, 'the check of the note and one announcement')
  assert.match(cd, /owner: \$\{\{ matrix\.owner \}\}\n {10}repositories: \$\{\{ matrix\.repo \}\}\n[\s\S]*token: \$\{\{ steps\.token\.outputs\.token \}\}\n {10}catalog-repository: \$\{\{ matrix\.owner \}\}\/\$\{\{ matrix\.repo \}\}\n/)
  assert.doesNotMatch(cd, /<[a-z-]+>/, 'no placeholder is left')
  const ci = files['.github/workflows/ci.hub.yml']
  assert.match(ci, /# hub:check begin\n {6}# hub:check:changelog v1\n[\s\S]*NOTE: 'docs\/content\/changelog\/\{tag\}\.md'\n[\s\S]*command: check\n {10}event-file: \$\{\{ github\.event_path \}\}\n {10}tag: \$\{\{ steps\.changelog-note\.outputs\.tag \}\}\n {10}notes-url: https:\/\/tool\.example\.org\/changelog\/\{tag\}\/\n {6}# \/hub:check:changelog\n {6}# hub:check end\n$/)
  assert.doesNotMatch(ci, /catalog-repository:/)
  // offline: the tag, marked, everywhere the action is used
  for (const text of [hub, cd, ci]) {
    for (const l of text.split('\n').filter((l) => /uses: octomation\/changelog-action/.test(l))) assert.match(l, new RegExp(`@v${V.replaceAll('.', '\\.')} # pin: sha after release$`))
  }
  assert.match(r.out, /pinned by its tag, marked # pin: sha after release/)
  assert.match(r.out, /admission of this repository, by its id, in PUB_CHANGELOG of the octolab organization, \{"<repository id>": "owner\/repo"\}/)
  assert.match(r.out, /the name of the project in ownership\.yml of each changelog/)
  assert.match(r.out, /preview --tag vX\.Y\.Z --repository-file - --notes-url 'https:\/\/tool\.example\.org\/changelog\/\{tag\}\/'/)
  const agents = files['AGENTS.md']
  assert.match(agents, /## Releasing\n\n<!-- hub:presentation v1 -->\n[\s\S]*<!-- \/hub:presentation -->\n\n<!-- hub:changelog v1 -->\n[\s\S]*in the changelog `octolab\/changelog` with[\s\S]*in `octolab\/changelog`, the changelog they link to[\s\S]*every row of its list[\s\S]*makes sure it holds `octolab\/changelog`[\s\S]*<!-- \/hub:changelog -->\n\n1\. Tag it\.\n$/)

  // a second run, without the inputs: the region keeps them
  const again = connect(root, CATALOG)
  assert.equal(again.code, 0, again.err)
  assert.deepEqual(tree(root), files)
  assert.match(again.out, /AGENTS\.md: up to date/)
  assert.match(again.out, /workflows: up to date/)
})

test('the pin of the region is the pin of the job, the check and the block', () => {
  const root = project()
  const r = connect(root, CATALOG, { pinRemote: remote.dir })
  assert.equal(r.code, 0, r.err)
  const files = tree(root)
  const uses = Object.values(files).join('\n').split('\n').filter((l) => /uses: octomation\/changelog-action/.test(l))
  assert.equal(uses.length, 4, 'the link, the check of cd, the announcement and the check of CI')
  for (const l of uses) assert.match(l, new RegExp(`octomation/changelog-action@${remote.sha} # v${V.replaceAll('.', '\\.')}$`))
  assert.ok(files['AGENTS.md'].includes(`gh api repos/<owner>/<name> | npx --yes github:octomation/changelog-action#${remote.sha} preview --tag vX.Y.Z --repository-file - # v${V}\``))
  // offline later, the commit stays
  assert.equal(connect(root, CATALOG).code, 0)
  assert.deepEqual(tree(root), files)
})

const PUBLISHER = `name: cd
on:
  push:
    tags: [ 'v*' ]
  workflow_dispatch:
    inputs:
      tag:
        description: The tag.
        type: string
        required: true
permissions:
  contents: read
jobs:
  release:
    runs-on: ubuntu-24.04
    steps:
      - run: gh release create "$TAG" --verify-tag
`

test('a release workflow that takes a tag by hand announces it on a dispatch from main', () => {
  const root = project({ '.github/workflows/cd.yml': PUBLISHER })
  const r = connect(root, CATALOG)
  assert.equal(r.code, 0, r.err)
  const cd = tree(root)['.github/workflows/cd.yml']
  assert.ok(cd.startsWith(PUBLISHER), 'text outside the jobs added stays')
  // the release job succeeded on both paths: a tag, or a dispatch from main
  assert.ok(cd.includes("if: ${{ !cancelled() && needs.release.result == 'success' && (startsWith(github.ref, 'refs/tags/v') || (github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main')) }}"))
  assert.match(cd, /source-tag: \$\{\{ inputs\.tag \|\| github\.ref_name \}\}/)
  assert.ok(dispatchTag(PUBLISHER.split('\n')))
  assert.ok(!dispatchTag(PUBLISHER.replace('      tag:', '      reason:').split('\n')))
})

test("a project's own announcement is named and left, and an edited job is replaced", () => {
  const own = `${PUBLISHER}
  changelog:
    needs: [ release ]
    runs-on: ubuntu-24.04
    steps:
      - uses: octomation/changelog-action@${SHA} # v0.2.2
        with:
          catalog-repository: octolab/changelog
          notes-url: ${NOTES}
`
  const root = project({ '.github/workflows/cd.yml': own })
  const r = connect(root, CATALOG)
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /cd\.yml:\d+: the job changelog announces the release with octomation\/changelog-action already/)
  const cd = tree(root)['.github/workflows/cd.yml']
  assert.ok(cd.startsWith(own))
  assert.doesNotMatch(cd, /hub:announce:changelog/)
  // connect took notes-url from the announcement step
  assert.match(tree(root)['.github/workflows/cd.hub.yml'], /notes-url: https:\/\/tool\.example\.org/)
  const line = own.split('\n').findIndex((l) => l.includes(SHA))
  assert.deepEqual(actionSteps(own.split('\n')).steps.map((s) => [s.line, s.job, s.command, s.catalogs]), [[line, 'changelog', 'publish', ['octolab/changelog']]])
  assert.deepEqual(actionSteps(own.replace('        with:\n', '        with:\n          command: check\n').split('\n')).steps.map((s) => s.command), ['check'])

  // a job of the skill edited by hand is replaced whole, and told
  const fresh = project({ '.github/workflows/cd.yml': PUBLISHER })
  assert.equal(connect(fresh, CATALOG).code, 0)
  const file = join(fresh, '.github/workflows/cd.yml')
  const written = readFileSync(file, 'utf8')
  writeFileSync(file, written.replace('name: Changelog (', 'name: Announce ('))
  const again = connect(fresh, CATALOG)
  assert.equal(again.code, 0, again.err)
  assert.match(again.out, /hub:announce:changelog v1 differs from this skill's text[\s\S]*- {5}name: Announce \(.*\n\+ {5}name: Changelog \(/)
  assert.equal(readFileSync(file, 'utf8'), written)
})

test('hub:changelog goes after the blocks of the other channels, which keep their order', () => {
  const block = (name) => `<!-- hub:${name} v1 -->\n### ${name}\n\ntext\n<!-- /hub:${name} -->`
  const [presentation] = OURS
  const text = `# Tool\n\n## Releasing\n\n${presentation.lines.join('\n')}\n\n${block('install')}\n\n${block('vanity')}\n\n1. Tag it.\n`
  const r = insert(text)
  const order = [...r.text.matchAll(/^<!-- hub:([a-z]+) v[0-9]+ -->$/gm)].map((m) => m[1])
  assert.deepEqual(order, ['presentation', 'install', 'vanity', 'changelog'])
  assert.equal(insert(r.text).changed, false)
  // without the common block: it goes before the first channel block
  const bare = insert(`# Tool\n\n## Releasing\n\n${block('skills')}\n`)
  assert.deepEqual([...bare.text.matchAll(/^<!-- hub:([a-z]+) v[0-9]+ -->$/gm)].map((m) => m[1]), ['presentation', 'skills', 'changelog'])
  // og.png outside the blocks becomes thumb.png, told
  const og = insert('# Tool\n\n## Releasing\n\nRender docs/public/og.png at 1200x630.\n')
  assert.match(og.text, /Render docs\/public\/thumb\.png at 1200x630\./)
  assert.match(og.report.join('\n'), /og\.png is thumb\.png now[\s\S]*may contradict docs\/public\/thumb\.png/)
})

test('a refusal writes nothing at all', () => {
  const files = { 'AGENTS.md': '# Tool\n\n<!-- hub:changelog v1 -->\nopen\n', '.github/workflows/cd.yml': PUBLISHER }
  const root = project(files)
  const r = connect(root, CATALOG)
  assert.equal(r.code, 1)
  assert.match(r.err, /has no closing marker/)
  assert.deepEqual(tree(root), files)

  const hub = project({ '.github/workflows/cd.hub.yml': '# hub:cd.hub v1\nname: Hubs\njobs:\n  links:\n    steps:\n      # hub:links begin\n' })
  const h = connect(hub, CATALOG)
  assert.equal(h.code, 1)
  assert.match(h.err, /^refused, nothing is written: changelog-action connect: /)
  assert.deepEqual(Object.keys(tree(hub)), ['.github/workflows/cd.hub.yml'])

  assert.equal(connect(project(), []).code, 2, 'no --catalog-repository')
  // the flags of a second changelog are gone: the rows of the job hold the changelogs
  for (const gone of [['--maker-repository', 'maker/site'], ['--no-maker-repository']]) {
    const root = project({ '.github/workflows/cd.yml': PUBLISHER })
    const g = connect(root, [...CATALOG, ...gone])
    assert.equal(g.code, 2, gone[0])
    assert.match(g.err, new RegExp(`^unexpected ${gone[0]}\\nusage: node connect\\.mjs --catalog-repository OWNER/NAME \\[--notes-url URL\\]`))
    assert.deepEqual(Object.keys(tree(root)), ['.github/workflows/cd.yml'], 'nothing is written')
  }
  // an unclosed marker is named with its line
  const open = project({ '.github/workflows/cd.yml': `${PUBLISHER}  # hub:announce:changelog v1\n` })
  const o = connect(open, CATALOG)
  assert.equal(o.code, 1)
  assert.match(o.err, /cd\.yml:\d+: the markers # hub:announce:changelog vN/)
  assert.equal(connect(project(), [...CATALOG, '--project', 'Not Kebab']).code, 2)
})

test('linkRegion and pinned read and carry the pin of the region', () => {
  const hub = `      # hub:link:changelog v1
      - name: Link changelog
        uses: octomation/changelog-action@${SHA} # v${V}
        with:
          command: link
          project: tool
          notes-url: '${NOTES}'
      # /hub:link:changelog
`
  const link = linkRegion(hub)
  assert.equal(link.uses, `octomation/changelog-action@${SHA} # v${V}`)
  assert.deepEqual(link.inputs, ['          project: tool', `          notes-url: '${NOTES}'`])
  assert.equal(link.notesUrl, NOTES)
  assert.equal(pinned(`uses: octomation/changelog-action@v${V}\n`, link.uses, V), `uses: octomation/changelog-action@${SHA} # v${V}\n`)
  assert.equal(pinned(`uses: octomation/changelog-action@v${V}\n`, './', V), 'uses: ./\n')
  assert.equal(pinned(`run \`npx --yes github:octomation/changelog-action#v${V} preview --tag vX.Y.Z\`.`, link.uses, V), `run \`npx --yes github:octomation/changelog-action#${SHA} preview --tag vX.Y.Z # v${V}\`.`)
})

test('the check of CI finds the newest stable note with bash', () => {
  const region = readFileSync(join(SKILL, 'templates/check.changelog.yml'), 'utf8')
  const script = /run: \|\n((?: {10}.*\n)+)/.exec(region)[1].replace(/^ {10}/gm, '')
  const root = project({ 'docs/content/changelog/v0.9.1.md': 'x', 'docs/content/changelog/v0.10.0.md': 'x', 'docs/content/changelog/v1.0.0-rc.1.md': 'x', 'docs/content/changelog/index.mdx': 'x' })
  const run = (note) => {
    const output = join(root, 'output')
    writeFileSync(output, '')
    const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], { cwd: root, encoding: 'utf8', env: { ...process.env, NOTE: note, GITHUB_OUTPUT: output } })
    assert.equal(r.status, 0, r.stderr)
    return { tag: readFileSync(output, 'utf8'), out: r.stdout }
  }
  assert.equal(run('docs/content/changelog/{tag}.md').tag, 'tag=v0.10.0\n')
  writeFileSync(join(root, 'v2.0.0.md'), 'x')
  assert.equal(run('{tag}.md').tag, 'tag=v2.0.0\n', 'a note at the root')
  const none = run('notes/{tag}.md')
  assert.equal(none.tag, 'tag=\n')
  assert.match(none.out, /::notice title=Changelog::no release note notes\/\{tag\}\.md/)
})

// the job changelog as the skill of v0.3.1 wrote it, a pair of steps per
// changelog: octopot/kamil.samigullin.info first, octolab/changelog second
const V1 = readFileSync(join(ROOT, 'tests/fixtures/skill/announce.v1.yml'), 'utf8')
const RELEASED = `${PUBLISHER}\n${V1}`

test('a changelog repository named cd.hub.yml is a row like any other, and a call of cd.hub.yml elsewhere still goes to a person', () => {
  const root = project({ '.github/workflows/cd.yml': RELEASED })
  assert.equal(connect(root, CATALOG).code, 0)
  const files = tree(root)
  const cd = files['.github/workflows/cd.yml']
  const row = /^( +)- \{ owner: octolab, repo: changelog \}\n/m.exec(cd)
  const named = project({ ...files, '.github/workflows/cd.yml': cd.replace(row[0], `${row[0]}${row[1]}- { owner: acme, repo: cd.hub.yml }\n`) })
  const r = connect(named, CATALOG)
  assert.equal(r.code, 0, r.err + r.out)
  assert.doesNotMatch(r.out, /Needs a person|names cd\.hub\.yml/)
  assert.deepEqual(rows(tree(named)['.github/workflows/cd.yml']), ['octopot/kamil.samigullin.info', 'octolab/changelog', 'acme/cd.hub.yml'])
  assert.match(tree(named)['AGENTS.md'], /`acme\/cd\.hub\.yml`/)
  const again = connect(named, CATALOG)
  assert.equal(again.code, 0, again.err + again.out)
  assert.match(again.out, /workflows: up to date/)
  // a quoted key of the row is the same row
  const quoted = project({ ...files, '.github/workflows/cd.yml': cd.replace(row[0], `${row[0]}${row[1]}- { owner: acme, 'repo': "cd.hub.yml" }\n`) })
  assert.equal(connect(quoted, CATALOG).code, 0)
  // the keys of a row in another order: the same row, and a second run changes nothing
  const turned = project({ ...files, '.github/workflows/cd.yml': cd.replace(row[0], `${row[0]}${row[1]}- { repo: cd.hub.yml, owner: acme }\n`) })
  const t1 = connect(turned, CATALOG)
  assert.equal(t1.code, 0, t1.err + t1.out)
  const turnedFiles = tree(turned)
  assert.equal(connect(turned, CATALOG).code, 0)
  assert.deepEqual(tree(turned), turnedFiles, 'a second run changes nothing')
  // a value of an environment variable may be the workflow a script runs
  const env = project({ ...files, '.github/workflows/other.yml': "on: workflow_dispatch\njobs:\n  x:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: gh workflow run \"$REPO\"\n        env: { REPO: cd.hub.yml, repositories: cd.hub.yml }\n" })
  const e = connect(env, CATALOG)
  assert.match(e.out + e.err, /other\.yml:\d+: it names cd\.hub\.yml outside the call of the release workflow/)
  // the name of a workflow as a value of repo is no name of a repository
  const path = project({ ...files, '.github/workflows/other.yml': "on: workflow_dispatch\njobs:\n  x:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: 'true'\n        env: { repo: ./.github/workflows/cd.hub.yml }\n" })
  const o = connect(path, CATALOG)
  assert.match(o.out + o.err, /other\.yml:\d+: it names cd\.hub\.yml outside the call of the release workflow/)
})

test('without the workflows the block names the inputs the link region holds, and a flag that says otherwise is told', () => {
  const root = project({ '.github/workflows/cd.yml': RELEASED })
  assert.equal(connect(root, CATALOG).code, 0)
  const files = tree(root)
  const r = connect(root, ['--catalog-repository', 'octolab/changelog', '--no-workflow', '--project', 'other-name', '--notes-url', 'https://other.example.org/{tag}/'])
  assert.equal(r.code, 0, r.err + r.out)
  assert.match(r.out, /cd\.hub\.yml: --project other-name is not taken with --no-workflow: the region hub:link:changelog holds none, and the block names what it holds/)
  assert.match(r.out, /cd\.hub\.yml: --notes-url https:\/\/other\.example\.org\/\{tag\}\/ is not taken with --no-workflow: the region hub:link:changelog holds https:\/\/tool\.example\.org\/changelog\/\{tag\}\//)
  assert.deepEqual(tree(root), files, 'nothing changes: the block names what the workflows hold')
  // the same value as the region holds is no news, and so is the default note
  const dflt = connect(root, ['--catalog-repository', 'octolab/changelog', '--no-workflow', '--note', 'docs/content/changelog/{tag}.md'])
  assert.doesNotMatch(dflt.out, /is not taken with --no-workflow/)
  const same = connect(root, ['--catalog-repository', 'octolab/changelog', '--no-workflow', '--notes-url', 'https://tool.example.org/changelog/{tag}/'])
  assert.doesNotMatch(same.out, /is not taken with --no-workflow/)
})

test('a region of pairs of steps becomes the matrix with every changelog of its pairs, in their order, and a second run changes nothing', () => {
  const root = project({ '.github/workflows/cd.yml': RELEASED, 'AGENTS.md': '# Tool\n\n## Releasing\n\n<!-- hub:changelog v1 -->\n### Changelog\n\nold\n<!-- /hub:changelog -->\n' })
  const r = connect(root, CATALOG)
  assert.equal(r.code, 0, r.err + r.out)
  assert.match(r.out, /hub:announce:changelog v1 differs from this skill's text/)
  const files = tree(root)
  const cd = files['.github/workflows/cd.yml']
  assert.ok(cd.startsWith(PUBLISHER), 'the text outside the region stays')
  assert.deepEqual(rows(cd), ['octopot/kamil.samigullin.info', 'octolab/changelog'])
  assert.doesNotMatch(cd, /token-2/)
  assert.match(cd, /^ {2}# hub:announce:changelog v1$/m)
  // the inputs and the dispatch of the region as it was
  assert.match(cd, /source-tag: \$\{\{ inputs\.tag \|\| github\.ref_name \}\}\n {10}notes-url: https:\/\/tool\.example\.org\/changelog\/\{tag\}\/\n {2}# \/hub:announce:changelog/)
  assert.match(r.out, /hub:changelog v1 differs from this skill's text/)
  assert.match(files['AGENTS.md'], /<!-- hub:changelog v1 -->\n/)
  assert.match(files['AGENTS.md'], /in the changelogs `octopot\/kamil\.samigullin\.info` and `octolab\/changelog` with/)
  assert.match(files['.github/workflows/ci.hub.yml'], /event-file: \$\{\{ github\.event_path \}\}\n/)
  assert.doesNotMatch(files['.github/workflows/ci.hub.yml'], /catalog-repository:/)
  const again = connect(root, CATALOG)
  assert.equal(again.code, 0, again.err + again.out)
  assert.deepEqual(tree(root), files, 'a second run changes nothing')
  assert.match(again.out, /workflows: up to date/)
  // the block a project got from v0.4.0 carries v2: it goes back to v1, and nothing else changes
  const v2 = project({ ...files, 'AGENTS.md': files['AGENTS.md'].replace('<!-- hub:changelog v1 -->', '<!-- hub:changelog v2 -->') })
  const back = connect(v2, CATALOG)
  assert.equal(back.code, 0, back.err + back.out)
  assert.match(back.out, /replaced hub:changelog v2 with hub:changelog v1/)
  assert.deepEqual(tree(v2), files, 'only the marker of the block goes back')
  // without the workflows, the block of a v1 job stays until it is a matrix
  const old = '# Tool\n\n## Releasing\n\n<!-- hub:changelog v1 -->\n### Changelog\n\nold\n<!-- /hub:changelog -->\n'
  const nw = project({ '.github/workflows/cd.yml': RELEASED, 'AGENTS.md': old })
  const n = connect(nw, [...CATALOG, '--no-workflow'])
  assert.equal(n.code, 0, n.err + n.out)
  assert.match(n.out, /cd\.yml: the job changelog is a pair of steps per changelog: connect without --no-workflow to make it the matrix/)
  assert.match(tree(nw)['AGENTS.md'], /<!-- hub:changelog v1 -->\n### Changelog\n\nold\n<!-- \/hub:changelog -->/)
  // the people it names are those of the changelogs the job announces in
  const other = connect(nw, ['--catalog-repository', 'new/log', '--no-workflow'])
  assert.match(other.out, /the GitHub App installed on octopot\/kamil\.samigullin\.info and octolab\/changelog with/)
  assert.doesNotMatch(other.out, /installed on [^\n]*new\/log|PUB_CHANGELOG of the [^\n]*\bnew\b/)
  // a reference to a step of v1 outside the region, in its own job, holds
  // the upgrade back
  const outside = `${RELEASED}    outputs:\n      state: \${{ steps[github.event_name == 'push' && 'token-2' || 'token'].outcome }}\n`
  const ref = project({ '.github/workflows/cd.yml': outside })
  const f = connect(ref, CATALOG)
  assert.equal(f.code, 3, f.err + f.out)
  assert.equal(tree(ref)['.github/workflows/cd.yml'], outside)
  // a step id of v1 in a job of its own is no reference to the region's
  const audit = project({ '.github/workflows/cd.yml': `${RELEASED}  audit:\n    runs-on: ubuntu-24.04\n    steps:\n      - id: token-2\n        run: echo hello\n` })
  const u = connect(audit, CATALOG)
  assert.equal(u.code, 0, u.err + u.out)
  assert.deepEqual(rows(tree(audit)['.github/workflows/cd.yml']), ['octopot/kamil.samigullin.info', 'octolab/changelog'])
})

test('the rows are the changelogs: a person adds, deletes and orders them, and connect keeps them with the linked one', () => {
  const root = project({ '.github/workflows/cd.yml': PUBLISHER })
  assert.equal(connect(root, CATALOG).code, 0)
  const file = join(root, '.github/workflows/cd.yml')
  const edit = (from, to) => writeFileSync(file, readFileSync(file, 'utf8').replace(from, to))
  const one = '          - { owner: octolab, repo: changelog }\n'
  const settled = (args = CATALOG) => {
    const r = connect(root, args)
    assert.equal(r.code, 0, r.err + r.out)
    const files = tree(root)
    assert.deepEqual(connect(root, args).code, 0)
    assert.deepEqual(tree(root), files, 'a second run changes nothing')
    return { r, cd: files['.github/workflows/cd.yml'] }
  }
  assert.deepEqual(rows(readFileSync(file, 'utf8')), ['octolab/changelog'], 'one row, a list all the same')
  // two more, one of the same owner, one before the linked changelog
  edit(one, `          - { owner: maker, repo: site }\n${one}          - { owner: octolab, repo: news }\n`)
  const added = readFileSync(file, 'utf8')
  let { cd } = settled()
  assert.equal(cd, added, 'rows a person added are the text of the skill')
  assert.deepEqual(rows(cd), ['maker/site', 'octolab/changelog', 'octolab/news'])
  // reordered, and a duplicate of another case
  edit('          - { owner: octolab, repo: news }\n', '')
  edit('          - { owner: maker, repo: site }\n', '')
  edit(one, `${one}          - { owner: octolab, repo: news }\n          - { owner: Maker, repo: Site }\n          - { owner: maker, repo: site }\n`)
  ;({ cd } = settled())
  assert.deepEqual(rows(cd), ['octolab/changelog', 'octolab/news', 'Maker/Site'], 'the first spelling, in the order of the rows')
  // the last row deleted, as a null or an empty list: no matrix GitHub
  // runs, so connect says what to do, run after run
  {
    const kept = readFileSync(file, 'utf8')
    for (const empty of [kept.replace(/( {8}include:\n)(?: {10}- .*\n)+/, '$1'), kept.replace(/ {8}include:\n(?: {10}- .*\n)+/, '        include: []\n')]) {
      assert.notEqual(empty, kept)
      writeFileSync(file, empty)
      for (let run = 0; run < 2; run++) {
        const e = connect(root, CATALOG)
        assert.equal(e.code, 3, e.err + e.out)
        assert.equal(readFileSync(file, 'utf8'), empty)
        assert.match(e.out, /include has no rows, and a matrix needs one: put back the row of the changelog the other hubs link to/)
      }
    }
    writeFileSync(file, kept)
  }
  // a row deleted stays deleted
  edit('          - { owner: octolab, repo: news }\n', '')
  ;({ cd } = settled())
  assert.deepEqual(rows(cd), ['octolab/changelog', 'Maker/Site'])
  // the linked changelog deleted comes back, at the end
  edit(one, '')
  ;({ cd } = settled())
  assert.deepEqual(rows(cd), ['Maker/Site', 'octolab/changelog'])
  // another linked changelog joins, the one linked before stays
  let r
  ;({ r, cd } = settled(['--catalog-repository', 'other/log']))
  assert.deepEqual(rows(cd), ['Maker/Site', 'octolab/changelog', 'other/log'])
  assert.match(tree(root)['.github/workflows/ci.hub.yml'], /event-file: \$\{\{ github\.event_path \}\}\n/)
  assert.doesNotMatch(tree(root)['.github/workflows/ci.hub.yml'], /catalog-repository:/)
  assert.match(tree(root)['AGENTS.md'], /in `other\/log`, the changelog they link to/)
  assert.match(r.out, /PUB_CHANGELOG of the Maker and octolab and other organizations/)
  // a name that spells the action's is a row like any other, and one that
  // starts with a dash stays quoted
  ;({ cd } = settled(['--catalog-repository', 'acme/changelog-action-news']))
  assert.deepEqual(rows(cd), ['Maker/Site', 'octolab/changelog', 'other/log', 'acme/changelog-action-news'])
  edit('          - { owner: acme, repo: changelog-action-news }\n', "          - { owner: acme, repo: changelog-action-news }\n          - { owner: acme, repo: '-' }\n")
  ;({ cd } = settled(['--catalog-repository', 'acme/changelog-action-news']))
  assert.match(cd, /^ {10}- \{ owner: acme, repo: '-' \}$/m)
})

test('a matrix of the job changelog the skill cannot read is left to a person, and so is the block', () => {
  const root = project({ '.github/workflows/cd.yml': PUBLISHER })
  assert.equal(connect(root, CATALOG).code, 0)
  const file = join(root, '.github/workflows/cd.yml')
  const agents = tree(root)['AGENTS.md']
  for (const [from, to] of [
    ['        include:\n', '        os: [ ubuntu-24.04 ]\n        include:\n'],
    ['          - { owner: octolab, repo: changelog }\n', '          - { owner: octolab, repo: changelog, os: linux }\n'],
    ['      matrix:\n        include:\n          - { owner: octolab, repo: changelog }\n', '      matrix: ${{ fromJSON(vars.CHANGELOGS) }}\n'],
  ]) {
    const written = readFileSync(file, 'utf8')
    const edited = written.replace(from, to)
    assert.notEqual(edited, written, from)
    writeFileSync(file, edited)
    const r = connect(root, CATALOG)
    assert.equal(r.code, 3, r.err + r.out)
    assert.equal(readFileSync(file, 'utf8'), edited, `${to}: left as it is`)
    assert.match(r.out, /Needs a person:[\s\S]*cd\.yml:\d+: a step of the action whose catalog-repository is the row of a matrix the skill cannot read/)
    assert.equal(tree(root)['AGENTS.md'], agents, 'the block stays as it was')
    // without the workflows too
    const n = connect(root, [...CATALOG, '--no-workflow'])
    assert.equal(n.code, 3, n.err + n.out)
    assert.equal(tree(root)['AGENTS.md'], agents, 'the block stays as it was, without the workflows')
    writeFileSync(file, written)
  }
  // a workflow the reader cannot read at all: no job is told, with the
  // workflows or without them
  for (const to of ['          - { owner: octolab,\n              repo: changelog }\n', '          - { owner: octolab, repo: changelog, __proto__: extra }\n']) {
    const written = readFileSync(file, 'utf8')
    const edited = written.replace('          - { owner: octolab, repo: changelog }\n', to)
    writeFileSync(file, edited)
    for (const flags of [[], ['--no-workflow']]) {
      const r = connect(root, [...CATALOG, ...flags])
      assert.equal(r.code, 3, `${to} ${flags}: ${r.err}${r.out}`)
      assert.equal(readFileSync(file, 'utf8'), edited)
      assert.equal(tree(root)['AGENTS.md'], agents, `${to} ${flags}: the block stays as it was`)
      assert.match(r.out, /Needs a person:[\s\S]*cd\.yml:\d+: [^\n]*cannot be read for certain/)
    }
    writeFileSync(file, written)
  }
  // without the workflows, the block tells the workflows as they are: the
  // rows of the job, and the changelog the link region names, whether the
  // one given is a row or not
  for (const listed of [false, true]) {
    const base = readFileSync(file, 'utf8')
    if (listed) writeFileSync(file, base.replace('          - { owner: octolab, repo: changelog }\n', '          - { owner: octolab, repo: changelog }\n          - { owner: other, repo: log }\n'))
    const workflowsBefore = Object.fromEntries(Object.entries(tree(root)).filter(([f]) => f.startsWith('.github/')))
    const n = connect(root, ['--catalog-repository', 'other/log', '--no-workflow'])
    assert.equal(n.code, 0, n.err + n.out)
    assert.match(n.out, /\.github\/workflows\/cd\.hub\.yml: the other hubs link to octolab\/changelog, not other\/log: connect without --no-workflow to link them to other\/log; until then the block names octolab\/changelog, as \.github\/workflows\/cd\.hub\.yml does/)
    assert.doesNotMatch(n.out, /does not announce in/)
    const files = tree(root)
    assert.deepEqual(Object.fromEntries(Object.entries(files).filter(([f]) => f.startsWith('.github/'))), workflowsBefore, 'the workflows stay')
    const told = listed ? 'the changelogs `octolab/changelog` and `other/log`' : 'the changelog `octolab/changelog`'
    assert.ok(files['AGENTS.md'].includes(`announces itself in ${told} with`), files['AGENTS.md'])
    assert.match(files['AGENTS.md'], /in `octolab\/changelog`, the changelog they link to/)
    assert.match(files['AGENTS.md'], /preview --tag vX\.Y\.Z --repository-file -/)
    assert.doesNotMatch(files['AGENTS.md'], /preview[^\n]*--catalog-repository/)
    assert.match(n.out, /preview --tag vX\.Y\.Z --repository-file -/)
    assert.doesNotMatch(n.out, /--catalog-repository other\/log/)
    writeFileSync(file, base)
    // the block back as the workflows with octolab/changelog tell it
    assert.equal(connect(root, CATALOG).code, 0)
  }
  // the link region read whatever the form of its value
  {
    const hubFile = join(root, '.github/workflows/cd.hub.yml')
    const hubText = readFileSync(hubFile, 'utf8')
    for (const form of ['"octolab/changelog"', "'octolab/changelog'", 'octolab/changelog # linked']) {
      const edited = hubText.replace(/(catalog-repository: )octolab\/changelog\n/, `$1${form}\n`)
      assert.notEqual(edited, hubText, form)
      writeFileSync(hubFile, edited)
      const q = connect(root, ['--catalog-repository', 'other/log', '--no-workflow'])
      assert.equal(q.code, 0, q.err + q.out)
      assert.match(q.out, /the other hubs link to octolab\/changelog, not other\/log/, form)
      assert.match(tree(root)['AGENTS.md'], /in `octolab\/changelog`, the changelog they link to/, form)
    }
    writeFileSync(hubFile, hubText)
    assert.equal(connect(root, CATALOG).code, 0)
  }
  assert.equal(tree(root)['AGENTS.md'], agents)
  assert.deepEqual(rows(readFileSync(file, 'utf8')), ['octolab/changelog'])
  // a workflow that no longer releases still holds the job it tells
  {
    const told = tree(root)['AGENTS.md']
    const kept = readFileSync(file, 'utf8')
    const untagged = kept.replace("  push:\n    tags: [ 'v*' ]\n", '').replace(/ {6}matrix:\n {8}include:\n(?: {10}- .*\n)+/, '      matrix: ${{ fromJSON(vars.CHANGELOGS) }}\n')
    assert.notEqual(untagged, kept)
    writeFileSync(file, untagged)
    const u = connect(root, ['--catalog-repository', 'other/log', '--no-workflow'])
    assert.equal(u.code, 3, u.err + u.out)
    assert.equal(tree(root)['AGENTS.md'], told, 'the block stays as it was')
    assert.match(u.out, /cd\.yml:\d+: the job changelog of the region hub:announce:changelog has a matrix the skill cannot read/)
    writeFileSync(file, kept)
  }
  // a step of the region that names a changelog of its own, in the rows or
  // not, is not guessed at
  const written = readFileSync(file, 'utf8')
  for (const literal of ['octolab/changelog', 'retired/archive']) {
    const step = written.replace('catalog-repository: ${{ matrix.owner }}/${{ matrix.repo }}', `catalog-repository: ${literal}`)
    writeFileSync(file, step)
    const k = connect(root, CATALOG)
    assert.equal(k.code, 3, k.err + k.out)
    assert.equal(readFileSync(file, 'utf8'), step)
    assert.match(k.out, new RegExp(`cd\\.yml:\\d+: a step of the region hub:announce:changelog v1 announces in ${literal} instead of the row of its matrix`))
  }
  // a job of the region other than changelog adds no changelog
  const audit = written.replace('  # /hub:announce:changelog\n', `  audit:\n    runs-on: ubuntu-24.04\n    strategy:\n      matrix:\n        include:\n          - { owner: internal, repo: audit }\n    steps:\n      - run: echo ok\n  # /hub:announce:changelog\n`)
  writeFileSync(file, audit)
  const a = connect(root, CATALOG)
  assert.equal(a.code, 0, a.err + a.out)
  assert.deepEqual(rows(readFileSync(file, 'utf8')), ['octolab/changelog'])
  // nor announces: only the job changelog does there
  const announce = /( {6}- name: Announce the release\n[\s\S]*?)(?= {2}# \/hub:announce:changelog\n)/.exec(written)[1]
  const second = written.replace('  # /hub:announce:changelog\n', `  audit:\n    runs-on: ubuntu-24.04\n    strategy:\n      matrix:\n        include:\n          - { owner: internal, repo: audit }\n    steps:\n${announce}          dry-run: true\n  # /hub:announce:changelog\n`)
  writeFileSync(file, second)
  const s2 = connect(root, CATALOG)
  assert.equal(s2.code, 3, s2.err + s2.out)
  assert.equal(readFileSync(file, 'utf8'), second)
  assert.match(s2.out, /cd\.yml:\d+: the job audit of the region hub:announce:changelog announces with the action, and only the job changelog does there/)
  writeFileSync(file, written)
  const dynamic = readFileSync(file, 'utf8').replace(/ {6}matrix:\n {8}include:\n(?: {10}- .*\n)+/, '      matrix: ${{ fromJSON(vars.CHANGELOGS) }}\n').replace('catalog-repository: ${{ matrix.owner }}/${{ matrix.repo }}', 'catalog-repository: octolab/changelog')
  writeFileSync(file, dynamic)
  const d = connect(root, CATALOG)
  assert.equal(d.code, 3, d.err + d.out)
  assert.equal(readFileSync(file, 'utf8'), dynamic)
  assert.match(d.out, /cd\.yml:\d+: the job changelog of the region hub:announce:changelog has a matrix the skill cannot read: strategy\.matrix is not a mapping/)
  // no more rows than a matrix takes
  writeFileSync(file, written.replace('          - { owner: octolab, repo: changelog }\n', Array.from({ length: 256 }, (_, i) => `          - { owner: team, repo: r${i} }\n`).join('')))
  const full = readFileSync(file, 'utf8')
  const over = connect(root, CATALOG)
  assert.equal(over.code, 3, over.err + over.out)
  assert.equal(readFileSync(file, 'utf8'), full)
  assert.match(over.out, /cd\.yml:\d+: the job changelog would list 257 changelogs, and a matrix makes at most 256 jobs/)
})

test('the post-condition reads back the job changelog the plan writes: one step, in the changelogs planned', () => {
  const templates = readTemplates(join(SKILL, 'templates'))
  const CD = '.github/workflows/cd.yml'
  const run = (t) => plan(project({ [CD]: PUBLISHER }), { templates: { ...templates, 'announce.changelog.yml': t }, catalogs: ['octolab/changelog', 'maker/site'], inputs: [], self: false })
  const good = run(templates['announce.changelog.yml'])
  assert.ok(good.writes.has(CD), good.manual.join('\n'))
  const step = /( {6}- name: Announce the release\n[\s\S]*?<source-tag>\n)/.exec(templates['announce.changelog.yml'])[1]
  for (const [name, t] of [
    ['a literal changelog', templates['announce.changelog.yml'].replace('catalog-repository: ${{ matrix.owner }}/${{ matrix.repo }}', 'catalog-repository: octolab/changelog')],
    ['two announcements', templates['announce.changelog.yml'].replace(step, `${step}${step.replace('Announce the release', 'Announce it again')}`)],
    ['a row twice', templates['announce.changelog.yml'].replace('<rows>', '<rows>\n          - { owner: octolab, repo: changelog }')],
  ]) {
    const p = run(t)
    assert.ok(!p.writes.has(CD), name)
    assert.ok(p.manual.some((m) => /^\.github\/workflows\/cd\.yml:1: the job changelog would not (?:announce in octolab\/changelog, maker\/site by one step that reads the row of its matrix, as planned|be the one announcement)/.test(m)), `${name}: ${p.manual.join('\n')}`)
  }
})

test('two workflows that release, one with the job changelog: without the workflows the block stays', () => {
  const root = project({ '.github/workflows/cd.yml': PUBLISHER })
  assert.equal(connect(root, CATALOG).code, 0)
  const agents = tree(root)['AGENTS.md']
  writeFileSync(join(root, '.github/workflows/release.yml'), releasing(TAGS))
  const r = connect(root, ['--catalog-repository', 'new/log', '--no-workflow'])
  assert.equal(r.code, 3, r.err + r.out)
  assert.equal(tree(root)['AGENTS.md'], agents)
  assert.match(r.out, /\.github\/workflows\/cd\.yml: the region hub:announce:changelog is held, and the workflow that releases cannot be told \(2 push tags\)/)
})

test('a row is owner/name data: a name that spells secrets.<name> asks for no secret', () => {
  const called = "on:\n  workflow_call:\n    secrets:\n      OCTOLAB_RELEASER_CLIENT_ID:\n        required: false\n      OCTOLAB_RELEASER_KEY:\n        required: false\n  push:\n    tags: [ 'v*' ]\njobs:\n  release:\n    runs-on: ubuntu-24.04\n    permissions:\n      contents: write\n    steps:\n      - uses: softprops/action-gh-release@v2\n"
  const root = project({ '.github/workflows/cd.yml': called })
  const first = connect(root, CATALOG)
  assert.equal(first.code, 0, first.err + first.out)
  const file = join(root, '.github/workflows/cd.yml')
  writeFileSync(file, readFileSync(file, 'utf8').replace('          - { owner: octolab, repo: changelog }\n', '          - { owner: octolab, repo: changelog }\n          - { owner: acme, repo: secrets.release }\n'))
  const r = connect(root, CATALOG)
  assert.equal(r.code, 0, r.err + r.out)
  assert.doesNotMatch(r.out, /\bRELEASE\b/)
  assert.deepEqual(rows(readFileSync(file, 'utf8')), ['octolab/changelog', 'acme/secrets.release'])
})

test('a job that needs the job changelog stays, and the job of the action itself checks out its code', () => {
  const root = project({ '.github/workflows/cd.yml': PUBLISHER })
  assert.equal(connect(root, CATALOG).code, 0)
  const file = join(root, '.github/workflows/cd.yml')
  const notify = `${readFileSync(file, 'utf8')}\n  notify:\n    needs: [ changelog ]\n    if: \${{ always() && needs.changelog.result == 'failure' }}\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo "an announcement failed" >> "$GITHUB_STEP_SUMMARY"\n`
  writeFileSync(file, notify)
  const r = connect(root, [...CATALOG, '--notes-url', NOTES])
  assert.equal(r.code, 0, r.err + r.out)
  assert.match(readFileSync(file, 'utf8'), /\n {2}notify:\n {4}needs: \[ changelog \]\n/)

  const self = project({ 'action.yml': readFileSync(join(ROOT, 'action.yml'), 'utf8'), 'dist/scripts/action.mjs': '', 'scripts/link.mjs': '', '.github/workflows/cd.yml': PUBLISHER }, 'https://github.com/octomation/changelog-action.git')
  const s = connect(self, CATALOG)
  assert.equal(s.code, 0, s.err + s.out)
  const cd = tree(self)['.github/workflows/cd.yml']
  assert.match(cd, /- name: Checkout the action\n {8}if: steps\.secrets\.outputs\.ready == 'true'\n {8}uses: actions\/checkout@[0-9a-f]{40} # v[0-9.]+\n {8}with: \{ ref: '\$\{\{ github\.sha \}\}', persist-credentials: false \}\n/)
  assert.match(cd, /- name: Announce the release\n {8}if: steps\.secrets\.outputs\.ready == 'true'\n {8}uses: \.\/\n/)
  assert.match(cd, /# hub:announce:changelog v1\n[\s\S]*- name: Checkout the action\n[\s\S]*- name: Mint the token\n[\s\S]*- name: Announce the release\n[\s\S]*# \/hub:announce:changelog/)
  assert.equal((cd.match(/- name: Announce the release\n/g) || []).length, 1)
  assert.deepEqual(rows(cd), ['octolab/changelog'])
})

test("a project's own job of another name is what the block names, with its changelogs", () => {
  const own = `${PUBLISHER}
  announce: # the project's own
    needs: [ release ]
    runs-on: ubuntu-24.04
    steps:
      - uses: octomation/changelog-action@${SHA} # v0.2.2
        with:
          catalog-repository: maker/site
`
  const root = project({ '.github/workflows/cd.yml': own })
  const r = connect(root, CATALOG)
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /the job announce is the project's own and announces in maker\/site: the skill does not change it; the block names that job and those changelogs/)
  const agents = tree(root)['AGENTS.md']
  assert.match(agents, /announces itself in the changelog `maker\/site` with/)
  assert.match(agents, /the job `announce` of the release workflow/)
  assert.doesNotMatch(agents, /changelog `octolab\/changelog`|changelogs `/)
  assert.match(agents, /The job `announce` is the project's own/)
  assert.match(agents, /in `octolab\/changelog`, the changelog they link to/)
  assert.ok(jobsOf(own.split('\n')).some((j) => j.name === 'announce'), 'a job key may carry a comment')
})

test('the block and the command of preview carry the inputs of the connection', () => {
  const root = project()
  assert.equal(connect(root, [...CATALOG, '--notes-url', NOTES, '--project', 'tool-x', '--note', 'notes/{tag}.md']).code, 0)
  const agents = tree(root)['AGENTS.md']
  assert.ok(agents.includes(`preview --tag vX.Y.Z --repository-file - --notes-url 'https://tool.example.org/changelog/{tag}/' --project tool-x --note 'notes/{tag}.md'\``))
})

test('a kept pin older than preview is not used for preview, one older than the gate of today is named, and --no-workflow keeps the pin of the region', () => {
  const root = project({ '.github/workflows/cd.hub.yml': `# hub:cd.hub v1 — the hub actions' skills manage the hub: blocks; edit outside them freely
name: Hubs
on:
  workflow_call:
    inputs:
      tag: { type: string, required: true }
jobs:
  links:
    runs-on: ubuntu-24.04
    steps:
      # hub:links begin
      # hub:link:changelog v1
      - name: Link changelog
        continue-on-error: true
        uses: octomation/changelog-action@${SHA} # v0.2.2
        with:
          command: link
          tag: \${{ needs.tag.outputs.tag }}
          catalog-repository: octolab/changelog
          link-file: .hub-links/changelog.json
      # /hub:link:changelog
      # hub:links end
      - name: Merge the links
        id: merge
        run: |
          shopt -s nullglob
          files=(.hub-links/*.json)
          links='[]'
          if ((\${#files[@]})); then links="$(jq -c -s '.' "\${files[@]}")"; fi
          echo "links=\${links}" >> "\${GITHUB_OUTPUT}"
` })
  const r = connect(root, CATALOG)
  assert.equal(r.code, 0, r.err + r.out)
  assert.match(r.out, /v0\.2\.2 has no zero-network preview with --repository-file/)
  assert.match(r.out, /v0\.2\.2 reads only the earlier form of PUB_CHANGELOG, project name to id, and is refused by a gate of the form/)
  assert.ok(tree(root)['AGENTS.md'].includes(`gh api repos/<owner>/<name> | npx --yes github:octomation/changelog-action#v${V} preview --tag vX.Y.Z --repository-file -\``))
  assert.doesNotMatch(tree(root)['AGENTS.md'], new RegExp(`#${SHA}`))

  // pinned by a commit that has preview, then --no-workflow
  const pinnedRoot = project()
  assert.equal(connect(pinnedRoot, CATALOG, { pinRemote: remote.dir }).code, 0)
  const before = tree(pinnedRoot)
  rmSync(join(pinnedRoot, 'AGENTS.md'))
  const nw = connect(pinnedRoot, [...CATALOG, '--no-workflow'])
  assert.equal(nw.code, 0, nw.err)
  assert.deepEqual(tree(pinnedRoot), before, 'offline, without the workflows, the block is written as before')
  assert.ok(tree(pinnedRoot)['AGENTS.md'].includes(`#${remote.sha} preview`))
})

test('flow-style triggers and paths filters', () => {
  const unclear = project({ '.github/workflows/build.yml': 'name: build\non: push\njobs:\n  release:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: gh release create "$TAG"\n' })
  const r = connect(unclear, CATALOG)
  assert.equal(r.code, 3, r.err)
  assert.match(r.out, /Needs a person:[\s\S]*build\.yml:2: it can run on a push not limited to branches and names no tags that take vX\.Y\.Z/)
  assert.ok(!existsSync(join(unclear, '.github/workflows/cd.yml')), 'no second releasing workflow')
  const flow = project({ '.github/workflows/cd.yml': "name: cd\non: { push: { tags: [ 'v*' ] } }\njobs:\n  release:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: gh release create \"$TAG\"\n" })
  assert.equal(connect(flow, CATALOG).code, 0)
  assert.match(tree(flow)['.github/workflows/cd.yml'], /^ {2}changelog:$/m)
  const ci = 'name: ci\non:\n  pull_request:\n    paths:\n      - src/**\njobs:\n  test:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: true\n'
  assert.equal(pathFilter(ci.split('\n')), 'pull_request paths: src/**')
  const filtered = project({ '.github/workflows/ci.yml': ci })
  const f = connect(filtered, CATALOG)
  assert.match(f.out, /ci\.yml runs only when its paths filter matches \(pull_request paths: src\/\*\*\): the check of the note runs only then/)
})

test('a comment after on: is no flow value, and a CI that can run on a tag stops the minimal cd.yml', () => {
  const commented = "name: cd\non: # triggers\n  push:\n    tags: [ 'v*' ]\njobs:\n  release:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: gh release create \"$TAG\"\n"
  const root = project({ '.github/workflows/release.yml': commented })
  assert.equal(connect(root, CATALOG).code, 0)
  assert.ok(!existsSync(join(root, '.github/workflows/cd.yml')), 'the release workflow is found, no second one')
  assert.match(tree(root)['.github/workflows/release.yml'], /^ {2}changelog:$/m)

  for (const on of ['on: [push, pull_request]', 'on: push']) {
    const ci = project({ '.github/workflows/ci.yml': `name: ci\n${on}\njobs:\n  test:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: npm test\n` })
    const r = connect(ci, CATALOG)
    assert.equal(r.code, 3, r.err)
    assert.match(r.out, /ci\.yml:2: it can run on a push not limited to branches/)
    assert.ok(!existsSync(join(ci, '.github/workflows/cd.yml')), on)
  }
  // a CI limited to branches certainly runs on no tag
  const branches = project({ '.github/workflows/ci.yml': 'name: ci\non:\n  push:\n    branches: [ main ]\n  pull_request:\njobs:\n  test:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: npm test\n' })
  assert.equal(connect(branches, CATALOG).code, 0)
  assert.match(tree(branches)['.github/workflows/cd.yml'], /^ {2}changelog:$/m)
})

test('--no-workflow on a fresh project names no network it never needed', () => {
  const r = connect(project(), [...CATALOG, '--no-workflow'])
  assert.equal(r.code, 0, r.err)
  assert.doesNotMatch(r.out, /with the network/)
  assert.match(r.out, /no region hub:link:changelog yet: the block names preview by the tag v/)
})

test('a reconnect brings the check of the note of the minimal cd.yml to the pin and the note of the connection', () => {
  const root = project()
  assert.equal(connect(root, CATALOG).code, 0)
  const region = (text) => /# hub:release:changelog v1\n[\s\S]*?# \/hub:release:changelog\n/.exec(text)?.[0]
  const offline = region(tree(root)['.github/workflows/cd.yml'])
  assert.match(offline, new RegExp(`uses: octomation/changelog-action@v${V.replaceAll('.', '\\.')} # pin: sha after release\n`))
  // online: the commit of the tag, in the check of the release too
  const online = connect(root, CATALOG, { pinRemote: remote.dir })
  assert.equal(online.code, 0, online.err)
  assert.match(online.out, /hub:release:changelog v1 differs/)
  const cd = tree(root)['.github/workflows/cd.yml']
  assert.match(region(cd), new RegExp(`uses: octomation/changelog-action@${remote.sha} # v${V.replaceAll('.', '\\.')}\n`))
  assert.doesNotMatch(cd, /# pin: sha after release/)
  // another note: the check of the release reads it
  assert.equal(connect(root, [...CATALOG, '--note', 'notes/{tag}.md'], { pinRemote: remote.dir }).code, 0)
  assert.match(region(tree(root)['.github/workflows/cd.yml']), /note: .*notes\/\{tag\}\.md/)
  assert.match(tree(root)['.github/workflows/ci.hub.yml'], /NOTE: 'notes\/\{tag\}\.md'/)
  // a workflow of the project without the region is left as it is
  const own = project({ '.github/workflows/cd.yml': PUBLISHER })
  assert.equal(connect(own, CATALOG).code, 0)
  assert.ok(tree(own)['.github/workflows/cd.yml'].startsWith(PUBLISHER))
})

test('a note at the root is quoted in the check of CI', () => {
  const root = project()
  const r = connect(root, [...CATALOG, '--note', '{tag}.md'])
  assert.equal(r.code, 0, r.err)
  const ci = tree(root)['.github/workflows/ci.hub.yml']
  assert.match(ci, /^ {10}NOTE: '\{tag\}\.md'$/m)
  assert.match(tree(root)['AGENTS.md'], /--note '\{tag\}\.md'/)
})

test('an existing ci.hub.yml that runs on no pull request is never overwritten', () => {
  const mine = 'name: Hubs check\non:\n  push:\n    branches: [ main ]\njobs:\n  nightly:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo mine\n'
  const root = project({ '.github/workflows/ci.hub.yml': mine })
  const r = connect(root, CATALOG)
  assert.equal(r.code, 3, r.err)
  assert.equal(tree(root)['.github/workflows/ci.hub.yml'], mine)
  assert.match(r.out, /ci\.hub\.yml:2: it runs on no pull request: it is left as it is/)
})

test('a block-style on: with a push of every ref is as unclear as flow style', () => {
  const release = (on) => `name: release\n${on}jobs:\n  release:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: gh release create "$TAG"\n`
  for (const on of ['on:\n  push:\n', 'on:\n  push:\n    paths: [ src/** ]\n', 'on:\n  - push\n', 'on:\n  push: {}\n  pull_request:\n']) {
    const root = project({ '.github/workflows/release.yml': release(on) })
    const r = connect(root, CATALOG)
    assert.equal(r.code, 3, r.err)
    assert.ok(!existsSync(join(root, '.github/workflows/cd.yml')), `no second release workflow: ${on}`)
    assert.match(r.out, /release\.yml:2: it can run on a push not limited to branches/)
  }
})

test('the command of a step is read as the action reads it: from with:, trimmed, empty or none being publish', () => {
  const step = (command) => ['jobs:', '  changelog:', '    runs-on: ubuntu-24.04', '    steps:', '      - name: Announce', '        uses: octomation/changelog-action@v1.0.0', '        with:', ...(command === undefined ? [] : [`          ${command}`]), '          catalog-repository: octolab/changelog # the line']
  const read = (command) => actionSteps(step(command))
  assert.deepEqual(read(undefined).steps.map((s) => [s.line, s.command, s.catalogs]), [[5, 'publish', ['octolab/changelog']]], 'no command is publish')
  for (const c of ['command: publish # the default', 'command: "publish"', "command: 'publish '", "command: ''", 'command:']) assert.equal(read(c).steps[0]?.command, 'publish', c)
  for (const c of ['command: check # validate the note', "'command': check", '"command": check']) assert.equal(read(c).steps[0]?.command, 'check', c)
  for (const c of ['command: ${{ inputs.command }}', 'Command: check', 'command: "che\\x63k"', 'command: [ check ]']) assert.equal(read(c).other.length, 1, `${c}: neither check nor publish for certain`)
  // a mention outside a step, or in a step of another action
  assert.equal(actionSteps(['jobs:', '  a:', '    runs-on: x', '    steps:', '      - run: npx changelog-action check']).other.length, 1)
  assert.equal(actionSteps(['# announced by octomation/changelog-action', 'jobs:', '  a:', '    runs-on: x', '    steps:', '      - run: true']).other[0].line, 0)
})

// --- reading for certain: what the planner cannot read, it never writes next to

const RELEASE_STEP = '      - run: gh release create "$TAG" --verify-tag\n'
const releasing = (on, jobs = `jobs:\n  release:\n    runs-on: ubuntu-24.04\n    steps:\n${RELEASE_STEP}`) => `name: release\n${on}${jobs}`
const announceStep = (uses, extra = '') => `  changelog:\n    needs: [ release ]\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: ${uses}\n${extra}        with:\n          catalog-repository: octolab/changelog\n`

// a job that announces in every row of its matrix: rows, the lines under
// include:; strategy, the lines of strategy: up to include:
const MATRIX_JOB = (rows, strategy = '    strategy:\n      fail-fast: false\n      matrix:\n        include:\n') => `  changelog:\n    needs: [ release ]\n    runs-on: ubuntu-24.04\n${strategy}${rows}    steps:\n      - id: token\n        uses: actions/create-github-app-token@v3\n        with:\n          client-id: \${{ secrets.ID }}\n          private-key: \${{ secrets.KEY }}\n          owner: \${{ matrix.owner }}\n          repositories: \${{ matrix.repo }}\n      - uses: octomation/changelog-action@v0.3.1\n        with:\n          token: \${{ steps.token.outputs.token }}\n          catalog-repository: \${{ matrix.owner }}/\${{ matrix.repo }}\n`

test('the changelogs of a matrix are read from its literal rows, or not at all', () => {
  const read = (job) => actionSteps(releasing(TAGS, `jobs:\n${job}`).split('\n'))
  const rows = (job) => read(job).steps.map((s) => s.catalogs)
  assert.deepEqual(rows(MATRIX_JOB('          - { owner: octolab, repo: changelog }\n          - { owner: octopot, repo: kamil.samigullin.info }\n')), [['octolab/changelog', 'octopot/kamil.samigullin.info']])
  // a block row, a quoted value, a comment, and a number in quotes
  assert.deepEqual(rows(MATRIX_JOB("          - owner: octolab # the hub\n            repo: 'changelog'\n          - {owner: maker, repo: '2048'}\n")), [['octolab/changelog', 'maker/2048']])
  // a string YAML reads as a string, and a quoted key
  assert.deepEqual(rows(MATRIX_JOB('          - { owner: team, repo: 0bad }\n          - { owner: team, "repo": "2048" }\n')), [['team/0bad', 'team/2048']])
  // a key a JavaScript object takes for its prototype: the workflow is not read
  for (const job of [MATRIX_JOB('          - { owner: octolab, repo: changelog }\n', '    strategy:\n      matrix:\n        __proto__: [ a, b ]\n        include:\n'), MATRIX_JOB('          - { owner: octolab, repo: changelog, __proto__: extra }\n')]) {
    const r = read(job)
    assert.deepEqual(r.steps, [])
    assert.match(r.other[0].why, /cannot be read for certain \(a key __proto__\)/)
  }
  const unread = {
    'a dynamic matrix': MATRIX_JOB('', '    strategy:\n      matrix: ${{ fromJSON(vars.CHANGELOGS) }}\n'),
    'include from an expression': MATRIX_JOB('', '    strategy:\n      matrix:\n        include: ${{ fromJSON(vars.CHANGELOGS) }}\n'),
    'another axis': MATRIX_JOB('          - { owner: octolab, repo: changelog }\n', '    strategy:\n      matrix:\n        os: [ ubuntu-24.04 ]\n        include:\n'),
    'exclude': MATRIX_JOB('          - { owner: octolab, repo: changelog }\n        exclude:\n          - { owner: octolab }\n'),
    'a row with another key': MATRIX_JOB('          - { owner: octolab, repo: changelog, os: linux }\n'),
    'a row without repo': MATRIX_JOB('          - { owner: octolab }\n'),
    'a row that is a string': MATRIX_JOB('          - octolab/changelog\n'),
    'a number unquoted': MATRIX_JOB('          - { owner: maker, repo: 2048 }\n'),
    'a binary number unquoted': MATRIX_JOB('          - { owner: maker, repo: 0b101 }\n'),
    'a boolean unquoted': MATRIX_JOB('          - { owner: maker, repo: true }\n'),
    'a repository that is no owner/name': MATRIX_JOB("          - { owner: 'mak er', repo: site }\n"),
    'a flow list of rows': MATRIX_JOB('', '    strategy:\n      matrix:\n        include: [ { owner: octolab, repo: changelog } ]\n'),
    'no strategy': MATRIX_JOB('', ''),
  }
  for (const [name, job] of Object.entries(unread)) {
    const r = read(job)
    assert.deepEqual(r.steps, [], name)
    assert.match(r.other[0]?.why ?? '', /catalog-repository is the row of a matrix the skill cannot read: /, name)
  }
  // the expression of the matrix in another form is no plain value either
  assert.match(read(MATRIX_JOB('          - { owner: octolab, repo: changelog }\n').replace('${{ matrix.owner }}/${{ matrix.repo }}', '${{ matrix.owner }}/${{matrix.repo}}')).other[0].why, /is not a plain value/)
})

test("a project's own job with a matrix is named with its rows and left; one the skill cannot read is for a person", () => {
  const own = releasing(TAGS) + MATRIX_JOB('          - { owner: octopot, repo: kamil.samigullin.info }\n          - { owner: team, repo: log }\n')
  const root = project({ '.github/workflows/cd.yml': own })
  const r = connect(root, CATALOG)
  assert.equal(r.code, 0, r.err + r.out)
  assert.ok(tree(root)['.github/workflows/cd.yml'].startsWith(own), 'the job is left as it is')
  assert.match(r.out, /the job changelog is the project's own and announces in octopot\/kamil\.samigullin\.info and team\/log: the skill does not change it/)
  assert.match(tree(root)['AGENTS.md'], /in the changelogs `octopot\/kamil\.samigullin\.info` and `team\/log` with/)
  const dynamic = releasing(TAGS) + MATRIX_JOB('', '    strategy:\n      matrix: ${{ fromJSON(vars.CHANGELOGS) }}\n')
  const d = project({ '.github/workflows/cd.yml': dynamic })
  const o = connect(d, CATALOG)
  assert.equal(o.code, 3, o.err + o.out)
  assert.doesNotMatch(tree(d)['.github/workflows/cd.yml'], /hub:announce:changelog/)
  assert.match(o.out, /cd\.yml:\d+: a step of the action whose catalog-repository is the row of a matrix the skill cannot read: strategy\.matrix is not a mapping/)
  assert.doesNotMatch(tree(d)['AGENTS.md'] ?? '', /hub:changelog/, 'no block names a job left to a person')
})

test('an inline push of tags is the release workflow; tags-ignore and an indentless - push may release', () => {
  const inline = project({ '.github/workflows/release.yml': releasing("on:\n  push: { tags: [ 'v*' ] }\n") })
  const r = connect(inline, CATALOG)
  assert.equal(r.code, 0, r.out)
  assert.ok(!existsSync(join(inline, '.github/workflows/cd.yml')))
  assert.match(tree(inline)['.github/workflows/release.yml'], /^ {2}# hub:announce:changelog v1$/m)
  for (const on of ["on:\n  push:\n    tags-ignore: [ 'test-*' ]\n", 'on:\n- push\n']) {
    const root = project({ '.github/workflows/release.yml': releasing(on) })
    const d = connect(root, CATALOG)
    assert.equal(d.code, 3, d.out)
    assert.ok(!existsSync(join(root, '.github/workflows/cd.yml')), on)
    assert.equal(tree(root)['.github/workflows/release.yml'], releasing(on), 'left as it is')
    assert.match(d.out, /Needs a person:[\s\S]*release\.yml:2: it can run on a push/)
    assert.doesNotMatch(tree(root)['AGENTS.md'], /hub:changelog/, 'no block names a job that does not announce')
  }
})

test('jobs at four spaces get the new jobs at four spaces', () => {
  const ci = 'name: CI\non: pull_request\njobs:\n    test:\n        runs-on: ubuntu-24.04\n        steps:\n            - run: npm test\n'
  const root = project({ '.github/workflows/ci.yml': ci })
  const r = connect(root, CATALOG)
  assert.equal(r.code, 0, r.out)
  const out = tree(root)['.github/workflows/ci.yml']
  assert.ok(out.startsWith(ci))
  assert.match(out, /^ {4}hub-check:\n {6}name: Hubs$/m)
  assert.match(out, /^ {8}# hub:check begin\n {8}# hub:check:changelog v1\n[\s\S]* {8}- name: Find the newest release note$/m)
  assert.deepEqual(jobsOf(out.split('\n')).map((j) => j.name), ['test', 'hub-check'])
  // and the release workflow of four spaces
  const cd = releasing("on:\n    push:\n        tags: [ 'v*' ]\n", `jobs:\n    release:\n        runs-on: ubuntu-24.04\n        steps:\n            - run: gh release create "$TAG"\n`)
  const rel = project({ '.github/workflows/cd.yml': cd })
  assert.equal(connect(rel, CATALOG).code, 0)
  const written = tree(rel)['.github/workflows/cd.yml']
  assert.deepEqual(jobsOf(written.split('\n')).map((j) => j.name), ['release', 'hub', 'changelog'])
  assert.match(written, /^ {4}# hub:announce:changelog v1\n {4}# /m)
  assert.equal(connect(rel, CATALOG).code, 0)
  assert.equal(tree(rel)['.github/workflows/cd.yml'], written, 'a second run changes nothing')
})

test('a quoted uses is the project\'s own announcement; a comment inside a step does not end it', () => {
  const tags = "on:\n  push:\n    tags: [ 'v*' ]\n"
  const quoted = releasing(tags) + announceStep(`'octomation/changelog-action@${SHA}' # v0.2.2`)
  const root = project({ '.github/workflows/cd.yml': quoted })
  const r = connect(root, CATALOG)
  assert.equal(r.code, 0, r.out)
  assert.doesNotMatch(tree(root)['.github/workflows/cd.yml'], /hub:announce:changelog/)
  assert.match(r.out, /the job changelog announces the release with octomation\/changelog-action already/)

  const check = releasing(tags) + announceStep(`octomation/changelog-action@${SHA}`, '      # the check of the note\n').replace('        with:\n', '        with:\n          command: check\n').replace('  changelog:', '  note:')
  const c = project({ '.github/workflows/cd.yml': check })
  assert.equal(connect(c, CATALOG).code, 0)
  assert.equal((tree(c)['.github/workflows/cd.yml'].match(/# hub:announce:changelog v1/g) || []).length, 1, 'the check is no announcement: the job is added')
  const commented = releasing(tags) + announceStep(`octomation/changelog-action@${SHA}`, '      # the announcement\n')
  const a = project({ '.github/workflows/cd.yml': commented })
  assert.equal(connect(a, CATALOG).code, 0)
  assert.doesNotMatch(tree(a)['.github/workflows/cd.yml'], /hub:announce:changelog/, 'a comment line before with: keeps the step whole')
})

test('a boolean dry-run of the dispatch reaches every announcement; another type is for a person', () => {
  const dispatch = (type) => `name: cd\non:\n  push:\n    tags: [ 'v*' ]\n  workflow_dispatch:\n    inputs:\n      tag:\n        type: string\n        required: true\n      dry-run:\n        type: ${type}\n        default: false\njobs:\n  release:\n    runs-on: ubuntu-24.04\n    steps:\n${RELEASE_STEP}`
  const root = project({ '.github/workflows/cd.yml': dispatch('boolean') })
  assert.equal(connect(root, CATALOG).code, 0)
  const cd = tree(root)['.github/workflows/cd.yml']
  const steps = cd.split('\n').filter((l) => /dry-run: \$\{\{ inputs\.dry-run \|\| false \}\}$/.test(l))
  assert.equal(steps.length, 1, 'one announcement, in every row of the matrix')
  // the value the action gets for each value of the input, and on a tag
  // push, where inputs is empty: the expression is `inputs.dry-run || false`
  for (const [input, want] of [[true, 'true'], [false, 'false'], [undefined, 'false']]) assert.equal(String(input || false), want)
  const odd = project({ '.github/workflows/cd.yml': dispatch('string') })
  const r = connect(odd, CATALOG)
  assert.equal(r.code, 3, r.out)
  assert.doesNotMatch(tree(odd)['.github/workflows/cd.yml'], /hub:announce:changelog/)
  assert.match(r.out, /an input dry-run that is not a boolean/)
})

// ODD is a table of valid but odd workflows, each one passing actionlint:
// the planner writes a workflow it can read back for certain, or names the
// file for a person; it never adds a second release workflow or a second
// announcement. want: the exit code, and whether the job changelog is there
// after the run.
const TAGS = "on:\n  push:\n    tags: [ 'v*' ]\n"
const withStep = (on, step) => releasing(on).replace(RELEASE_STEP, `${RELEASE_STEP}${step}`)
const CALLED = `name: publish\non: workflow_call\njobs:\n  release:\n    runs-on: ubuntu-24.04\n    permissions:\n      contents: write\n    steps:\n${RELEASE_STEP}`
const SOFTPROPS = "on: {push: {tags: ['v*']}}\njobs:\n  release:\n    runs-on: ubuntu-24.04\n    permissions: {contents: write}\n    steps:\n      - uses: softprops/action-gh-release@v2\n"
// the skeleton of cd.hub.yml with the steps of the job links two spaces deeper
const DEEPER = (() => {
  const lines = SKELETON.split('\n')
  const from = lines.indexOf('  links:')
  const to = lines.indexOf('  # hub:publish begin')
  return lines.map((l, i) => (i > from && i < to && lines.slice(from, i).includes('    steps:') && l.trim() ? `  ${l}` : l)).join('\n')
})()
const HUB_CHECK = (steps) => `name: ci\non: pull_request\njobs:\n  hub-check:\n    runs-on: ubuntu-24.04\n    steps:\n${steps}`
// a cd.hub.yml whose job tag calls the workflow ci.yml to check the tag
// given: needs.tag.outputs.tag is then what ci.yml declares in
// on.workflow_call.outputs, nothing when it declares none
const REUSED_CI = (outputs = '') => `on:\n  pull_request:\n  workflow_call:\n    inputs:\n      ref:\n        type: string\n        required: true\n${outputs}jobs:\n  test:\n    runs-on: ubuntu-24.04\n    outputs:\n      tag: \${{ inputs.ref }}\n    steps:\n      - env:\n          REF: \${{ inputs.ref }}\n        run: echo "$REF"\n`
const mentioned = (step) => REUSED_TAG().replace('      # hub:links begin\n', `${step}      # hub:links begin\n`)
const REUSED_TAG = (uses = './.github/workflows/ci.yml') => SKELETON.replace(/ {2}tag:\n {4}name: Tag\n[\s\S]*?(?= {2}links:\n)/, `  tag:\n    uses: ${uses}\n    with:\n      ref: \${{ inputs.tag }}\n`)
  .replace("        default: ''\n", '        required: true\n')
  .replaceAll('needs.tag.outputs.tag', 'inputs.tag')
  .replace('      # hub:links begin\n', '      # hub:links begin\n      # hub:link:changelog v1\n      - name: Link changelog\n        continue-on-error: true\n        uses: octomation/changelog-action@v0.3.0\n        with:\n          command: link\n          tag: ${{ inputs.tag }}\n          catalog-repository: octolab/changelog\n          link-file: .hub-links/changelog.json\n      # /hub:link:changelog\n')
// a cd.yml whose announcement region the project made a check that runs
// before the release; release: the job release up to its runs-on
const CYCLE = (release) => `on:\n  push:\n    tags: ['v*']\njobs:\n  # hub:announce:changelog v1\n  changelog:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: actions/checkout@v4\n      - uses: octomation/changelog-action@v0.3.0\n        with:\n          command: check\n  # /hub:announce:changelog\n\n${release}    runs-on: ubuntu-24.04\n    permissions: {contents: write}\n    steps:\n      - uses: softprops/action-gh-release@v2\n`
const ODD = {
  'inline push of tags': [{ 'release.yml': releasing("on:\n  push: { tags: [ 'v*' ] }\n") }, { code: 0, job: true }],
  'tags-ignore': [{ 'release.yml': releasing("on:\n  push:\n    tags-ignore: [ 'test-*' ]\n") }, { code: 3, job: false }],
  'indentless - push': [{ 'release.yml': releasing('on:\n- push\n') }, { code: 3, job: false }],
  'block push without filter': [{ 'release.yml': releasing('on:\n  push:\n') }, { code: 3, job: false }],
  'on: push': [{ 'release.yml': releasing('on: push\n') }, { code: 3, job: false }],
  'on: [push, pull_request] CI': [{ 'ci.yml': 'name: ci\non: [push, pull_request]\njobs:\n  test:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: npm test\n' }, { code: 3, job: false }],
  'four-space CI': [{ 'ci.yml': 'name: CI\non: pull_request\njobs:\n    test:\n        runs-on: ubuntu-24.04\n        steps:\n            - run: npm test\n' }, { code: 0, job: true }],
  'quoted uses': [{ 'cd.yml': releasing(TAGS) + announceStep(`"octomation/changelog-action@${SHA}"`) }, { code: 0, job: false }],
  'comment inside a step': [{ 'cd.yml': releasing(TAGS) + announceStep(`octomation/changelog-action@${SHA}`, '        # a comment\n') }, { code: 0, job: false }],
  'flow-style step': [{ 'cd.yml': releasing(TAGS) + `  changelog:\n    runs-on: ubuntu-24.04\n    steps:\n      - { uses: 'octomation/changelog-action@${SHA}', with: { catalog-repository: octolab/changelog } }\n` }, { code: 3, job: false }],
  'with: in flow style': [{ 'cd.yml': withStep(TAGS, `      - uses: octomation/changelog-action@${SHA}\n        with: { command: check }\n`) }, { code: 0, job: true }],
  'anchors and aliases': [{ 'cd.yml': releasing(TAGS, `jobs:\n  release:\n    runs-on: ubuntu-24.04\n    env: &env\n      TAG: v1\n    steps:\n${RELEASE_STEP}  again:\n    runs-on: ubuntu-24.04\n    env: *env\n    steps:\n      - run: echo again\n`) }, { code: 3, job: false }],
  'an anchor in on:': [{ 'cd.yml': releasing("on:\n  push:\n    tags: &tags [ 'v*' ]\n  pull_request:\n    branches: *tags\n") }, { code: 3, job: false }],
  'tabs in comments': [{ 'cd.yml': releasing("on:\n  push: # tags\tonly\n    tags: [ 'v*' ]\n# a comment\twith a tab\n") }, { code: 0, job: true }],
  CRLF: [{ 'cd.yml': releasing(TAGS).replace(/\n/g, '\r\n') }, { code: 0, job: true }],
  'CRLF and LF mixed': [{ 'cd.yml': releasing(TAGS).replace('jobs:\n', 'jobs:\r\n') }, { code: 3, job: false, same: ['cd.yml'] }],
  'quoted on': [{ 'cd.yml': releasing('"on":\n  push:\n    tags:\n    - v*\n') }, { code: 0, job: true }],
  'tags that take no release': [{ 'cd.yml': releasing("on:\n  push:\n    tags: [ 'nightly-*' ]\n") }, { code: 3, job: false }],
  'a block scalar in on:': [{ 'cd.yml': releasing('on: >-\n  push\n') }, { code: 3, job: false }],
  'a job in flow style': [{ 'ci.yml': 'name: ci\non: pull_request\njobs:\n  test: { runs-on: ubuntu-24.04, steps: [ { run: npm test } ] }\n' }, { code: 3, job: false }],
  'schedule items and a bare workflow_call': [{ 'ci.yml': 'name: ci\non:\n  pull_request:\n  schedule:\n    - cron: 0 7 1 * * # monthly\n  workflow_call:\njobs:\n  test:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: npm test\n' }, { code: 0, job: true }],
  'an announcement on release: published': [{ 'release.yml': releasing(TAGS), 'announce.yml': `name: announce\non:\n  release:\n    types: [ published ]\njobs:\n${announceStep(`octomation/changelog-action@${SHA}`).replace('    needs: [ release ]\n', '')}` }, { code: 3, job: false }],
  'the release workflow is CI too': [{ 'cd.yml': releasing("on:\n  pull_request:\n  push:\n    tags: [ 'v*' ]\n") }, { code: 0, job: true }],
  // a sample tag never proves that a workflow does not release
  'tags of v0 only': [{ 'release.yml': releasing("on:\n  push:\n    tags: [ 'v0.*' ]\n") }, { code: 3, job: false }],
  'tags-ignore of v1': [{ 'release.yml': releasing("on:\n  push:\n    tags-ignore: [ 'v1.*' ]\n") }, { code: 3, job: false }],
  'tags of v* but v1': [{ 'release.yml': releasing("on:\n  push:\n    tags: [ 'v*', '!v1.*' ]\n") }, { code: 3, job: false }],
  // a release in a called workflow, and one folded over lines
  'a caller on push': [{ 'release.yml': CALLED, 'entry.yml': "name: entry\non: push\njobs:\n  release:\n    if: startsWith(github.ref, 'refs/tags/v')\n    permissions:\n      contents: write\n    uses: ./.github/workflows/release.yml\n" }, { code: 3, job: false }],
  'a folded run on push': [{ 'release.yml': releasing('on: push\n', `jobs:\n  release:\n    runs-on: ubuntu-24.04\n    steps:\n      - if: startsWith(github.ref, 'refs/tags/v')\n        run: >-\n          gh release\n          create "$TAG" --verify-tag\n`) }, { code: 3, job: false }],
  'a commented release and a called one': [{ 'cd.yml': releasing(TAGS, `jobs:\n  build:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo ok\n      # - run: gh release create "$TAG"\n  release:\n    needs: [ build ]\n    permissions:\n      contents: write\n    uses: ./.github/workflows/publish.yml\n`), 'publish.yml': CALLED }, { code: 3, job: false }],
  // markers of CI proven between the steps, and job ids case aside
  'markers deeper than the steps': [{ 'ci.yml': HUB_CHECK('        # hub:check begin\n        # hub:check end\n      - run: npm test\n') }, { code: 3, job: true }],
  'markers inside a step': [{ 'ci.yml': HUB_CHECK('      - name: test\n      # hub:check begin\n      # hub:check end\n        run: npm test\n') }, { code: 3, job: true }],
  'a job Hub-check': [{ 'ci.yml': 'name: ci\non: pull_request\njobs:\n  Hub-check:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: npm test\n' }, { code: 3, job: true }],
  'jobs Hub and Changelog': [{ 'cd.yml': releasing(TAGS, `jobs:\n  release:\n    runs-on: ubuntu-24.04\n    steps:\n${RELEASE_STEP}  Hub:\n    needs: [ release ]\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo hub\n  Changelog:\n    needs: [ release ]\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo changelog\n`) }, { code: 3, job: false }],
  // the command read as the action reads it
  "a quoted key 'command': check": [{ 'cd.yml': withStep(TAGS, `      - uses: octomation/changelog-action@v0.3.0\n        with:\n          'command': check\n          catalog-repository: octolab/changelog\n`) }, { code: 0, job: true }],
  "command: 'publish '": [{ 'cd.yml': withStep(TAGS, `      - uses: octomation/changelog-action@v0.3.0\n        with:\n          command: 'publish '\n          token: \${{ secrets.TOKEN }}\n          catalog-repository: octolab/changelog\n`) }, { code: 0, job: false }],
  'an empty command': [{ 'cd.yml': withStep(TAGS, `      - uses: octomation/changelog-action@v0.3.0\n        with:\n          command: ''\n          token: \${{ secrets.TOKEN }}\n          catalog-repository: octolab/changelog\n`) }, { code: 0, job: false }],
  // escapes of double quotes are not read
  'an escaped push': [{ 'release.yml': releasing('on: "pu\\x73h"\n') }, { code: 3, job: false }],
  // cd.hub.yml in the proof, the action's name case aside, the
  // post-condition on what would be written
  'cd.hub.yml releasing on tags': [{ 'cd.hub.yml': SKELETON.replace('on:\n', "on:\n  push:\n    tags: ['v*']\n") + "  release:\n    if: github.event_name == 'push'\n    permissions: {contents: write}\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: softprops/action-gh-release@v2\n" }, { code: 3, job: false }],
  'the action named in another case': [{ 'release.yml': `${SOFTPROPS}      - uses: octomation/Changelog-Action@v0.3.0\n        with:\n          token: \${{ secrets.TOKEN }}\n          catalog-repository: octolab/changelog\n` }, { code: 0, job: false }],
  'the action named with an escape': [{ 'release.yml': SOFTPROPS, 'announce.yml': 'on: {release: {types: [published]}}\njobs:\n  post:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: "octomation/changelog\\x2daction@v0.3.0"\n        with:\n          token: ${{ secrets.TOKEN }}\n          catalog-repository: octolab/changelog\n' }, { code: 3, job: false }],
  'an inner region splitting a step': [{ 'ci.yml': HUB_CHECK('      # hub:check begin\n      - name: Test\n      # hub:check:changelog v1\n      # /hub:check:changelog\n        run: npm test\n      # hub:check end\n') }, { code: 3, job: true, same: ['ci.yml'] }],
  'an announcement region inside a job': [{ 'release.yml': "on: {push: {tags: ['v*']}}\njobs:\n  release:\n    runs-on: ubuntu-24.04\n  # hub:announce:changelog v1\n  # /hub:announce:changelog\n    steps:\n      - uses: softprops/action-gh-release@v2\n" }, { code: 3, job: false, same: ['release.yml'] }],
  'an empty region and a job changelog': [{ 'release.yml': `${SOFTPROPS}  # hub:announce:changelog v1\n  # /hub:announce:changelog\n  changelog:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo hi\n` }, { code: 3, job: false, same: ['release.yml'] }],
  'a default shell of sh': [{ 'ci.yml': 'on: pull_request\ndefaults: {run: {shell: sh}}\njobs:\n  test:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo ok\n' }, { code: 0, job: true }],
  'the links two spaces deeper': [{ 'cd.hub.yml': DEEPER }, { code: 3, job: true, same: ['cd.hub.yml'] }],
  'a release in a shell comment and one continued': [{ 'cd.yml': "on: {push: {tags: ['v*']}}\njobs:\n  build:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: |\n          # gh release create moved to publish\n          echo build\n  publish:\n    needs: build\n    runs-on: ubuntu-24.04\n    permissions: {contents: write}\n    env:\n      GH_REPO: ${{ github.repository }}\n      GH_TOKEN: ${{ github.token }}\n    steps:\n      - run: |\n          gh release \\\n            create \"$GITHUB_REF_NAME\" --verify-tag\n" }, { code: 0, job: true, needs: 'publish' }],
  'a step id the check takes': [{ 'ci.yml': HUB_CHECK('      - id: changelog-note\n        run: echo hi\n      # hub:check begin\n      # hub:check end\n') }, { code: 3, job: true, same: ['ci.yml'] }],
  'a notes URL with $&': [{ 'release.yml': SOFTPROPS }, { code: 0, job: true, args: ['--notes-url', 'https://example.org/changelog/{tag}/?v=$&ref=stable'] }],
  'the action named in a comment': [{ 'ci.yml': '# TODO: changelog-action\non: pull_request\njobs:\n  test:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo ok\n' }, { code: 3, job: false }],
  'a carriage return alone': [{ 'release.yml': releasing('on:\n  workflow_dispatch: # manual\r  push:\n') }, { code: 3, job: false }],
  // a name of another case, references that resolve, working
  // directories, the call of cd.hub.yml under another id, a release a script
  // may make, CRLF and line separators
  'CD.yml under another case': [{ 'CD.yml': 'on: workflow_dispatch\njobs:\n  deploy:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo deployment\n' }, { code: 3, job: false, same: ['CD.yml'] }],
  'CI.hub.yml under another case': [{ 'CI.hub.yml': 'on:\n  push:\n    branches: [ main ]\njobs:\n  nightly:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo mine\n' }, { code: 3, job: true, same: ['CI.hub.yml'] }],
  'the job tag of cd.hub.yml renamed': [{ 'cd.hub.yml': SKELETON.replace('  tag:\n    name: Tag', '  version:\n    name: Tag').replace('needs: tag\n', 'needs: version\n').replace('needs.tag.outputs.tag', 'needs.version.outputs.tag') }, { code: 3, job: true, same: ['cd.hub.yml'] }],
  'the output tag of cd.hub.yml renamed': [{ 'cd.hub.yml': SKELETON.replace('      tag: ${{ steps.tag.outputs.tag }}', '      version: ${{ steps.tag.outputs.tag }}').replace('needs.tag.outputs.tag', 'needs.tag.outputs.version') }, { code: 3, job: true, same: ['cd.hub.yml'] }],
  'a working directory of the workflow': [{ 'release.yml': "on: {push: {tags: ['v*']}}\ndefaults:\n  run:\n    working-directory: app\njobs:\n  release:\n    runs-on: ubuntu-24.04\n    permissions: {contents: write}\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm ci\n      - uses: softprops/action-gh-release@v2\n", 'ci.yml': 'on: pull_request\ndefaults: {run: {working-directory: docs}}\njobs:\n  test:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo ok\n' }, { code: 0, job: true }],
  'a working directory of the job': [{ 'ci.yml': 'on: pull_request\njobs:\n  hub-check:\n    runs-on: ubuntu-24.04\n    defaults: {run: {working-directory: docs}}\n    steps:\n      - run: echo ok\n      # hub:check begin\n      # hub:check end\n' }, { code: 0, job: true }],
  'cd.hub.yml called as hubs': [{ 'cd.hub.yml': SKELETON, 'release.yml': `${SOFTPROPS}  hubs:\n    needs: release\n    uses: ./.github/workflows/cd.hub.yml\n    with:\n      tag: \${{ github.ref_name }}\n    secrets: inherit\n` }, { code: 0, job: true, not: /^ {2}hub:$/m }],
  'cd.hub.yml called otherwise': [{ 'cd.hub.yml': SKELETON, 'release.yml': `${SOFTPROPS}  hubs:\n    needs: release\n    uses: ./.github/workflows/cd.hub.yml\n    with:\n      tag: main\n` }, { code: 3, job: true, not: /^ {2}hub:$/m }],
  'a release a script may make': [{ 'cd.yml': "on: {push: {tags: ['v*']}}\njobs:\n  build:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: actions/checkout@v4\n      - uses: goreleaser/goreleaser-action@v6\n        with: {args: build --snapshot}\n  publish:\n    needs: build\n    runs-on: ubuntu-24.04\n    permissions: {contents: write}\n    steps:\n      - uses: actions/checkout@v4\n      - run: ./scripts/publish.sh\n" }, { code: 3, job: false, same: ['cd.yml'] }],
  'a release named in a trailing comment': [{ 'cd.yml': "on: {push: {tags: ['v*']}}\njobs:\n  build:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: |\n          echo build # gh release create is in publish\n  publish:\n    needs: build\n    runs-on: ubuntu-24.04\n    permissions: {contents: write}\n    steps:\n      - uses: actions/checkout@v4\n      - run: ./scripts/publish.sh\n" }, { code: 3, job: false, same: ['cd.yml'] }],
  'cd.hub.yml with CRLF': [{ 'cd.hub.yml': SKELETON.replace(/\n/g, '\r\n') }, { code: 3, job: true, same: ['cd.hub.yml'] }],
  'indentless steps and markers': [{ 'ci.yml': 'on: pull_request\njobs:\n  hub-check:\n    runs-on: ubuntu-24.04\n    steps:\n    - run: npm test\n    # hub:check begin\n    # hub:check end\n' }, { code: 0, job: true }],
  'a next line character': [{ 'release.yml': releasing('on:\n  workflow_dispatch: # manual\u0085  push:\n') }, { code: 3, job: false }],
  'a line separator': [{ 'release.yml': releasing('on:\n  workflow_dispatch: # manual\u2028  push:\n') }, { code: 3, job: false }],
  // the hub called by a workflow the release calls
  'cd.hub.yml called by a called workflow': [{ 'cd.hub.yml': SKELETON, 'cd.yml': "on: {push: {tags: ['v*']}}\njobs:\n  release:\n    runs-on: ubuntu-24.04\n    permissions: {contents: write}\n    steps:\n      - uses: softprops/action-gh-release@v2\n  distribute:\n    needs: release\n    uses: ./.github/workflows/distribute.yml\n    secrets: inherit\n", 'distribute.yml': 'on: workflow_call\njobs:\n  hubs:\n    uses: ./.github/workflows/cd.hub.yml\n    with:\n      tag: ${{ github.ref_name }}\n    secrets: inherit\n' }, { code: 3, job: true, not: /^ {2}hub:$/m }],
  // a reusable release workflow that declares its secrets
  'declared secrets of workflow_call': [{ 'cd.yml': "on:\n  workflow_call:\n    secrets:\n      RELEASE_TOKEN:\n        required: true\n  push:\n    tags: ['v*']\njobs:\n  release:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: softprops/action-gh-release@v2\n        with:\n          token: ${{ secrets.RELEASE_TOKEN }}\n" }, { code: 3, job: false, out: /cd\.yml:2: workflow_call declares its secrets, and not OCTOLAB_RELEASER_CLIENT_ID and OCTOLAB_RELEASER_KEY, which/ }],
  // the call of cd.hub.yml meets the interface cd.hub.yml declares
  'the input tag of cd.hub.yml renamed': [{ 'cd.hub.yml': SKELETON.replaceAll('      tag:\n', '      ref:\n').replace('inputs.tag', 'inputs.ref'), 'cd.yml': SOFTPROPS }, { code: 3, job: true, not: /^ {2}hub:$/m, out: /cd\.hub\.yml:4: workflow_call declares no input tag, which the job hub passes/ }],
  'a required input of cd.hub.yml': [{ 'cd.hub.yml': SKELETON.replace('        required: true\n  workflow_dispatch:', '        required: true\n      environment:\n        type: string\n        required: true\n  workflow_dispatch:'), 'cd.yml': SOFTPROPS }, { code: 3, job: true, not: /^ {2}hub:$/m, out: /cd\.hub\.yml:9: the input environment of workflow_call is required, and the job hub does not pass it/ }],
  'an optional input of cd.hub.yml': [{ 'cd.hub.yml': SKELETON.replace('        required: true\n  workflow_dispatch:', '        required: true\n      environment:\n        type: string\n        required: false\n      region:\n        type: string\n        default: eu\n  workflow_dispatch:'), 'cd.yml': SOFTPROPS }, { code: 0, job: true, needs: 'release' }],
  'a tag of cd.hub.yml that is a number': [{ 'cd.hub.yml': SKELETON.replace('      tag:\n        type: string\n        required: true\n', '      tag:\n        type: number\n        required: true\n'), 'cd.yml': SOFTPROPS }, { code: 3, job: true, not: /^ {2}hub:$/m, out: /cd\.hub\.yml:6: the input tag of workflow_call is not of type string/ }],
  'cd.hub.yml with secrets declared': [{ 'cd.hub.yml': SKELETON.replace('  workflow_dispatch:', '    secrets:\n      DEPLOY_KEY:\n        required: true\n  workflow_dispatch:'), 'cd.yml': SOFTPROPS }, { code: 0, job: true, needs: 'release' }],
  'cd.hub.yml without workflow_call': [{ 'cd.hub.yml': SKELETON.replace(/ {2}workflow_call:\n(?: {4}.*\n)+/, ''), 'cd.yml': SOFTPROPS }, { code: 3, job: true, not: /^ {2}hub:$/m, out: /cd\.hub\.yml:3: it does not run on workflow_call/ }],
  // the output of a job that calls a workflow is the one that workflow declares
  'a job tag that calls a workflow with no outputs': [{ 'cd.hub.yml': REUSED_TAG(), 'ci.yml': REUSED_CI() }, { code: 3, job: true, same: ['cd.hub.yml'], out: /cd\.hub\.yml:\d+: needs\.tag\.outputs\.tag would not resolve/ }],
  'a job tag that calls a workflow with the output tag': [{ 'cd.hub.yml': REUSED_TAG(), 'ci.yml': REUSED_CI('    outputs:\n      tag:\n        value: ${{ jobs.test.outputs.tag }}\n') }, { code: 0, job: true }],
  // a mention outside an expression is no reference: it exempts nothing
  'a job tag with no outputs, the output named in a shell comment': [{ 'cd.hub.yml': mentioned('      - name: Record the tag\n        env:\n          TAG: ${{ inputs.tag }}\n        run: |\n          # ci.yml checks the ref only: inputs.tag, not needs.tag.outputs.tag\n          echo "tag: $TAG" >> "$GITHUB_STEP_SUMMARY"\n'), 'ci.yml': REUSED_CI() }, { code: 3, job: true, same: ['cd.hub.yml'], out: /cd\.hub\.yml:\d+: needs\.tag\.outputs\.tag would not resolve/ }],
  'a job tag with no outputs, the output named in a step name': [{ 'cd.hub.yml': mentioned('      - name: Record inputs.tag, not needs.tag.outputs.tag\n        run: echo recorded\n'), 'ci.yml': REUSED_CI() }, { code: 3, job: true, same: ['cd.hub.yml'], out: /cd\.hub\.yml:\d+: needs\.tag\.outputs\.tag would not resolve/ }],
  'a job tag with no outputs, the output named in a plain env value': [{ 'cd.hub.yml': mentioned('      - env:\n          NOTE: not needs.tag.outputs.tag but inputs.tag\n        run: echo "$NOTE"\n'), 'ci.yml': REUSED_CI() }, { code: 3, job: true, same: ['cd.hub.yml'], out: /cd\.hub\.yml:\d+: needs\.tag\.outputs\.tag would not resolve/ }],
  // an unresolved expression of the project's own, outside the regions,
  // stays as it was; what the plan writes resolves
  'an output of a remote workflow read outside the regions': [{ 'cd.hub.yml': SKELETON.replace('  # hub:publish begin\n', '  check:\n    uses: example/checks/.github/workflows/check.yml@v1\n  report:\n    needs: check\n    runs-on: ubuntu-24.04\n    steps:\n      - env:\n          RESULT: ${{ needs.check.outputs.result }}\n        run: echo "$RESULT"\n  # hub:publish begin\n') }, { code: 0, job: true, out: /cd\.hub\.yml[^\n]*hub:link:changelog/ }],
  'a job tag that calls a remote workflow': [{ 'cd.hub.yml': REUSED_TAG('example/checks/.github/workflows/tag.yml@v1') }, { code: 3, job: true, same: ['cd.hub.yml'], out: /cd\.hub\.yml:\d+: needs\.tag\.outputs\.tag would not resolve/ }],
  // the markers of the check in a job the project renamed
  'the job hub-check renamed': [{ 'ci.yml': 'on: pull_request\njobs:\n  hubs:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: actions/checkout@v4\n      # hub:check begin\n      # hub:check end\n' }, { code: 0, job: true, not: /^ {2}hub-check:$/m, out: /ci\.yml: hub:check:changelog v1 inserted/ }],
  'the markers of the announcement in a run script': [{ 'release.yml': `${SOFTPROPS}  notes:\n    needs: release\n    runs-on: ubuntu-24.04\n    steps:\n      - run: |\n          cat <<'EOF'\n          # hub:announce:changelog v1\n          # /hub:announce:changelog\n          EOF\n` }, { code: 0, job: true }],
  // a region edited by hand that the plan restores: needs in a cycle
  'a cycle of needs through the restored announcement': [{ 'cd.yml': CYCLE('  release:\n    needs: changelog\n') }, { code: 3, job: true, same: ['cd.yml'], out: /cd\.yml:\d+: the needs of the jobs would make a cycle, changelog -> release -> changelog/ }],
  'a cycle of needs through a job between': [{ 'cd.yml': CYCLE('  build:\n    needs: [ Changelog ]\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo build\n  release:\n    needs: build\n') }, { code: 3, job: true, same: ['cd.yml'], out: /cd\.yml:\d+: the needs of the jobs would make a cycle, changelog -> release -> build -> changelog/ }],
  'a paragraph separator': [{ 'release.yml': releasing('on:\n  workflow_dispatch: # manual\u2029  push:\n') }, { code: 3, job: false }],
  'an escaped dry-run': [{ 'cd.yml': `name: cd\non:\n  push:\n    tags: [ 'v*' ]\n  workflow_dispatch:\n    inputs:\n      tag: { type: string, required: true }\n      "dry\\u002drun": { type: boolean, default: false }\njobs:\n  release:\n    if: \${{ !inputs.dry-run }}\n    runs-on: ubuntu-24.04\n    steps:\n${RELEASE_STEP}` }, { code: 3, job: false }],
}

// a call the project wrote as the template has it, of a cd.hub.yml that
// declares otherwise: wrong as it is (actionlint refuses it), so it is not
// in the table of odd workflows, which holds valid ones
test('a call of cd.hub.yml that its inputs do not take is left to a person', () => {
  const files = { 'cd.hub.yml': SKELETON.replaceAll('      tag:\n', '      ref:\n').replace('inputs.tag', 'inputs.ref'), 'cd.yml': `${SOFTPROPS}  hub:\n    needs: [ release ]\n    if: \${{ !cancelled() && needs.release.result == 'success' && startsWith(github.ref, 'refs/tags/') }}\n    uses: ./.github/workflows/cd.hub.yml\n    with:\n      tag: \${{ github.ref_name }}\n    secrets: inherit\n` }
  const before = Object.fromEntries(Object.entries(files).map(([f, t]) => [`.github/workflows/${f}`, t]))
  const root = project(before)
  const r = connect(root, CATALOG)
  assert.equal(r.code, 3, r.err + r.out)
  assert.match(r.out, /cd\.hub\.yml:4: workflow_call declares no input tag, which the job hub passes: the job hub of \.github\/workflows\/cd\.yml:\d+ calls it so/)
  assert.equal(tree(root)['.github/workflows/cd.hub.yml'].includes('      ref:'), true)
})

// The post-condition of plan, one statement broken at a time (the list in
// workflows.mjs). cd.hub.yml is the text the action's connect hands to the
// plan, so a test gives it as it likes: the file breaks the statement, the
// others do not; the file is not written, and a person gets its line.
test('the post-condition, statement by statement: the file that breaks one is not written', () => {
  const templates = readTemplates(join(SKILL, 'templates'))
  const LINK = '      # hub:link:changelog v1\n      - name: Link changelog\n        continue-on-error: true\n        uses: octomation/changelog-action@v0.3.1\n        with:\n          command: link\n          tag: ${{ needs.tag.outputs.tag }}\n          catalog-repository: octolab/changelog\n          link-file: .hub-links/changelog.json\n      # /hub:link:changelog\n'
  const linked = (link = LINK) => SKELETON.replace('      # hub:links begin\n', `      # hub:links begin\n${link}`)
  const job = (text) => `${linked()}${text}`
  const run = (hub, disk = SKELETON) => plan(project({ [HUB]: disk }), { templates, catalogs: ['octolab/changelog'], inputs: [], hub, self: false })
  const CD = '.github/workflows/cd.yml'
  const good = run(linked())
  assert.deepEqual(good.manual, [])
  assert.ok(good.writes.has(HUB) && good.writes.has(CD))
  // the region held the step id linked, and a comment outside it names it
  const held = linked(LINK.replace('      - name: Link changelog\n', '      - name: Link changelog\n        id: linked\n')).replace('      # hub:links end\n', '      # hub:links end\n      # the step linked above may fail alone\n')
  const cases = [
    [1, HUB, linked().replace('    name: Links\n', '    name: Links\n    name: Links again\n'), /it would not be read for certain \(the key name twice\)/],
    [2, HUB, job('  extra:\n    uses: ./.github/workflows/extra.yml\n    steps:\n      - run: echo extra\n'), /the job extra would not have exactly one of steps and uses/],
    [2, HUB, job('  extra:\n    runs-on: ubuntu-24.04\n    steps: none\n'), /the steps of the job extra would not be a list/],
    [3, HUB, job('  extra:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo extra\n        uses: actions/checkout@v4\n'), /a step of the job extra would not have exactly one of run and uses/],
    [3, HUB, job('  extra:\n    runs-on: ubuntu-24.04\n    steps:\n      - echo extra\n'), /a step of the job extra would not be a mapping/],
    [4, HUB, job('  extra:\n    runs-on: ubuntu-24.04\n    steps:\n      - id: one\n        run: echo 1\n      - id: ONE\n        run: echo 2\n'), /the step id ONE would be met twice in the job extra/],
    [5, HUB, job('  extra:\n    runs-on: ubuntu-24.04\n    steps:\n      - env:\n          KEY: ${{ secrets.OTHER_KEY }}\n        run: echo "$KEY"\n').replace('        required: true\n  workflow_dispatch:', '        required: true\n    secrets:\n      DEPLOY_KEY:\n        required: true\n  workflow_dispatch:'), /secrets\.OTHER_KEY is not declared by workflow_call/],
    [6, HUB, job('  extra:\n    needs: nothing\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo extra\n'), /needs: nothing would not resolve/],
    [6, HUB, job('  extra:\n    needs: tag\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo "${{ needs.tag.outputs.version }}"\n'), /needs\.tag\.outputs\.version would not resolve/],
    [6, HUB, job('  extra:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo "${{ steps.nothing.outputs.x }}"\n'), /steps\.nothing would not resolve/],
    [6, HUB, job('  extra:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo "${{ inputs.nothing }}"\n'), /inputs\.nothing would not resolve/],
    [8, HUB, linked().replace('    name: Tag\n', ''), /the keys of the job tag would change/],
  ]
  for (const [n, file, hub, why] of cases) {
    const p = run(hub)
    assert.ok(!p.writes.has(file), `statement ${n}: ${why}`)
    assert.ok(p.manual.some((m) => m.startsWith(`${file}:`) && why.test(m)), `statement ${n}: ${p.manual.join('\n')}`)
    // the others are written
    assert.ok(p.writes.has(CD), `statement ${n}: cd.yml`)
  }
  // 7: the region held an id the plan takes away, and a line outside names it
  const seven = run(linked().replace('      # hub:links end\n', '      # hub:links end\n      # the step linked above may fail alone\n'), held)
  assert.ok(!seven.writes.has(HUB))
  assert.ok(seven.manual.some((m) => /^\.github\/workflows\/cd\.hub\.yml:\d+: the region hub:link:changelog held the id linked/.test(m)), seven.manual.join('\n'))
  // 9: cd.hub.yml as planned takes the call, but breaks statement 1 and
  // stays as it is, an input ref where the call passes tag: cd.yml with its
  // call is not written
  const renamed = SKELETON.replaceAll('      tag:\n', '      ref:\n').replace('inputs.tag', 'inputs.ref')
  const nine = run(linked().replace('    name: Links\n', '    name: Links\n    name: Links again\n'), renamed)
  assert.ok(!nine.writes.has(HUB) && !nine.writes.has(CD))
  assert.ok(nine.manual.some((m) => /^\.github\/workflows\/cd\.yml:\d+: the job hub would call \.\/\.github\/workflows\/cd\.hub\.yml, and \.github\/workflows\/cd\.hub\.yml:4: workflow_call declares no input tag/.test(m)), nine.manual.join('\n'))
  // 10: cd.hub.yml as planned runs on a push of a tag: no cd.yml
  const ten = run(linked().replace('on:\n', "on:\n  push:\n    tags: [ 'v*' ]\n"))
  assert.ok(ten.writes.has(HUB) && !ten.writes.has(CD))
  assert.ok(ten.manual.some((m) => /^\.github\/workflows\/cd\.yml:1: \.github\/workflows\/cd\.hub\.yml can run on a push of a tag too/.test(m)), ten.manual.join('\n'))
  // 11: cd.hub.yml as planned announces too: the job changelog is not written
  const eleven = run(job('  announce:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: octomation/changelog-action@v0.3.1\n        with:\n          token: ${{ github.token }}\n          catalog-repository: octolab/changelog\n'))
  assert.ok(eleven.writes.has(HUB) && !eleven.writes.has(CD))
  assert.ok(eleven.manual.some((m) => /^\.github\/workflows\/cd\.yml:1: the job changelog would not be the one announcement/.test(m)), eleven.manual.join('\n'))
  // 12 and 13 are in the table of odd workflows: 'CD.yml under another
  // case', 'CI.hub.yml under another case', 'CRLF and LF mixed', and every
  // CRLF file written stays CRLF
})

// actionlint, the last post-condition: a stub on its place prints a
// diagnostic for every file that holds lint-marker
const STUB = `#!/bin/sh
out='['; sep=''
for a in "$@"; do
  case "$a" in -*) continue ;; esac
  if grep -q lint-marker "$a" 2>/dev/null; then out="$out$sep{\\"message\\":\\"marker found\\",\\"filepath\\":\\"$a\\",\\"line\\":1,\\"column\\":1,\\"kind\\":\\"stub\\"}"; sep=','; fi
done
echo "$out]"
[ "$sep" = ',' ] && exit 1
exit 0
`
const workflowFiles = (root) => Object.keys(tree(root)).filter((f) => f.startsWith('.github/workflows/')).sort()

test('actionlint: what it finds new sends the files to a person, what it found before does not, and without it the report says so', () => {
  const stub = join(temp('lint'), 'actionlint')
  writeFileSync(stub, STUB, { mode: 0o755 })
  // the marker reaches every file the plan writes, by --notes-url
  const fresh = project()
  const r = connect(fresh, [...CATALOG, '--notes-url', 'https://example.org/lint-marker/{tag}/'], { env: { CHANGELOG_ACTIONLINT: stub } })
  assert.equal(r.code, 3, r.err + r.out)
  assert.match(r.out, /^- \.github\/workflows\/cd\.yml:1: actionlint finds what it did not before \(marker found \[stub\]\)/m)
  assert.match(r.out, /^- \.github\/workflows\/cd\.hub\.yml:1: actionlint finds/m)
  assert.deepEqual(workflowFiles(fresh), [])
  // the marker in a file as it is: the same diagnostic is not new
  const CI = 'on: pull_request\njobs:\n  hub-check:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: actions/checkout@v4\n      # lint-marker\n      # hub:check begin\n      # hub:check end\n'
  const old = project({ '.github/workflows/ci.yml': CI })
  const o = connect(old, CATALOG, { env: { CHANGELOG_ACTIONLINT: stub } })
  assert.equal(o.code, 0, o.err + o.out)
  assert.match(o.out, /^workflows: linted with actionlint, nothing new$/m)
  assert.match(tree(old)['.github/workflows/ci.yml'], /# hub:check:changelog v1/)
  // no actionlint: written, and said
  const none = project()
  const n = connect(none, CATALOG, { env: { CHANGELOG_ACTIONLINT: undefined, PATH: '/usr/bin:/bin' } })
  assert.equal(n.code, 0, n.err + n.out)
  assert.match(n.out, /^workflows: not linted \(no actionlint on PATH\): lint them before the commit$/m)
  assert.ok(workflowFiles(none).includes('.github/workflows/cd.yml'))
  // empty: off
  const off = project()
  const f = connect(off, [...CATALOG, '--notes-url', 'https://example.org/lint-marker/{tag}/'], { env: { CHANGELOG_ACTIONLINT: '' } })
  assert.equal(f.code, 0, f.err + f.out)
  assert.match(f.out, /^workflows: not linted \(CHANGELOG_ACTIONLINT is empty\): lint them before the commit$/m)
  // a dry run lints too
  const dry = project()
  const d = connect(dry, [...CATALOG, '--dry-run', '--notes-url', 'https://example.org/lint-marker/{tag}/'], { env: { CHANGELOG_ACTIONLINT: stub } })
  assert.equal(d.code, 3, d.err + d.out)
  assert.match(d.out, /actionlint finds what it did not before/)
})

// a stub of actionlint that tells a duplicate as actionlint does: on the
// line of the second id, naming the line and column of the first one
const DUPLICATE = `#!/bin/sh
out='['; sep=''
for a in "$@"; do
  case "$a" in -*) continue ;; esac
  first=$(grep -n 'id: dup' "$a" | head -1 | cut -d: -f1)
  second=$(grep -n 'id: dup' "$a" | sed -n 2p | cut -d: -f1)
  col=$(grep 'id: dup' "$a" | head -1 | sed 's/id: dup.*//' | wc -c | tr -d ' ')
  if [ -n "$second" ]; then out="$out$sep{\\"message\\":\\"step ID \\\\\\"dup\\\\\\" duplicates. previously defined at line:$first,col:$col\\",\\"filepath\\":\\"$a\\",\\"line\\":$second,\\"column\\":$col,\\"kind\\":\\"id\\"}"; sep=','; fi
done
echo "$out]"
[ "$sep" = ',' ] && exit 1
exit 0
`

test('actionlint: a duplicate the file had is not new when the plan writes lines above it, a duplicate at another column is', () => {
  const stub = join(temp('lint'), 'actionlint')
  writeFileSync(stub, DUPLICATE, { mode: 0o755 })
  const tool = { bin: stub, shellcheck: '', pyflakes: '' }
  const file = '.github/workflows/ci.yml'
  const head = 'on: pull_request\njobs:\n  hub-check:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: actions/checkout@v4\n'
  const region = '      # hub:check:changelog v1\n      - name: Check changelog\n        run: echo ok\n      # /hub:check:changelog\n'
  const test = (indent) => `  test:\n    runs-on: ubuntu-24.04\n    steps:\n${indent}- id: dup\n${indent}  run: echo 1\n${indent}- id: dup\n${indent}  run: echo 2\n`
  const root = project()
  const now = { [file]: head + test('      ') }
  // the stub as actionlint: the line of the message moves with the region
  const [before] = freshLint(tool, root, {}, now)
  assert.match(before.message, /previously defined at line:10,col:9$/)
  assert.deepEqual(freshLint(tool, root, now, { [file]: head + region + test('      ') }), [])
  // the same duplicate at another column is another finding
  const moved = freshLint(tool, root, now, { [file]: head + region + test('    ') })
  assert.equal(moved.length, 1)
  assert.match(moved[0].message, /previously defined at line:14,col:7$/)
})

test('actionlint finds what the skill does not check: the cycle with the check of cycles off', { skip: linter().bin ? false : 'no actionlint' }, () => {
  const templates = readTemplates(join(SKILL, 'templates'))
  const file = '.github/workflows/cd.yml'
  const root = project({ [file]: CYCLE('  release:\n    needs: changelog\n') })
  const run = (seam) => plan(root, { templates, catalogs: ['octolab/changelog'], inputs: [], self: false, lint: linter(), seam })
  const p = run({ cycles: false })
  assert.ok(!p.writes.has(file))
  assert.ok(p.manual.some((m) => m.startsWith(`${file}:`) && /actionlint finds what it did not before \(cyclic dependencies in "needs" job configurations are detected/.test(m)), p.manual.join('\n'))
  // with the check on, the skill's own check finds it first
  assert.ok(run({}).manual.some((m) => /the needs of the jobs would make a cycle/.test(m)))
})

const releasers = (files) => Object.keys(files).filter((f) => f.startsWith('.github/workflows/') && /gh release\s+create/.test(files[f]))

test('odd workflows: a workflow read back for certain, or a person; never a second release or announcement', () => {
  const dump = process.env.CHANGELOG_SKILL_DUMP
  for (const [name, [files, want]] of Object.entries(ODD)) {
    const before = Object.fromEntries(Object.entries(files).map(([f, t]) => [`.github/workflows/${f}`, t]))
    const root = project(before)
    const r = connect(root, [...CATALOG, ...(want.args ?? [])])
    assert.equal(r.code, want.code, `${name}: ${r.err}${r.out}`)
    for (const f of want.same ?? []) assert.equal(tree(root)[`.github/workflows/${f}`], files[f], `${name}: ${f} is left as it is`)
    if (want.needs) assert.match(Object.values(tree(root)).join('\n'), new RegExp(`^ {2}hub:\n {4}needs: \\[ ${want.needs} \\]$`, 'm'), name)
    if (!want.job) assert.doesNotMatch(r.out, /: written;[^\n]*announces the release/, `${name}: no report of an announcement`)
    if (want.out) assert.match(r.out, want.out, name)
    if (want.not) assert.doesNotMatch(Object.values(tree(root)).join('\n'), want.not, name)
    const after = tree(root)
    const rel = releasers(before)
    if (rel.length) assert.deepEqual(releasers(after), rel, `${name}: no second release workflow`)
    else assert.ok(releasers(after).length <= 1, name)
    const regions = Object.values(after).join('\n').match(/# hub:announce:changelog v[0-9]+\r?\n(?! *# \/hub:announce:changelog)/g) || []
    assert.equal(regions.length, want.job ? 1 : 0, `${name}: the job changelog`)
    // the table's code 0 without the job: the project's own announcement
    if (!want.job && want.code === 3) assert.doesNotMatch(after['AGENTS.md'] ?? '', /the job `changelog`/, `${name}: no block names a job that is not there`)
    for (const [f, text] of Object.entries(after)) {
      if (dump && f.startsWith('.github/workflows/')) {
        for (const [side, t] of [['before', before[f]], ['after', text]]) {
          if (t === undefined) continue
          const out = join(dump, name.replace(/[^a-z0-9]+/gi, '-'), side, f)
          mkdirSync(dirname(out), { recursive: true })
          writeFileSync(out, t)
        }
      }
      if (!f.startsWith('.github/workflows/') || text === before[f]) continue
      // what is written reads back for certain, its jobs at one indentation
      const lines = text.replace(/\r\n/g, '\n').split('\n')
      assert.doesNotThrow(() => jobsOf(lines), `${name}: ${f} reads back`)
      assert.notEqual(pullTrigger(lines), 'unsure', `${name}: ${f} reads back`)
      if (before[f]?.includes('\r\n')) assert.ok(!/[^\r]\n/.test(text), `${name}: ${f} keeps CRLF`)
    }
    if (r.code === 3) {
      const people = r.out.slice(r.out.indexOf('Needs a person:'))
      assert.ok(people.length > 0, name)
      // every entry names a file and a line
      for (const l of people.split('\n').slice(1).filter((l) => l.startsWith('- '))) assert.match(l, /^- [^\s:]+:\d+: /, `${name}: ${l}`)
    }
  }
})

test('a reconnect that would drop the id a step of the project reads is left to a person', () => {
  const failed = (read) => `      - if: always() && ${read} == 'failure'\n        run: echo failed\n`
  const cases = [
    ['checked', failed('steps.checked.outcome')],
    ['check-changelog', failed("steps['check-changelog'].outcome")],
    ['checked', failed('STEPS.checked.outcome')],
    // the same id in another job, which a scoped check would take for it
    ['check', `${failed("steps['check'].outcome")}  test:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: actions/checkout@v4\n      - id: check\n        run: npm ci && npm test\n`],
    // the reference inside a script, after a line that looks like a comment
    ['check-changelog', `      - name: Write job summary\n        if: always()\n        run: |\n          cat >> "$GITHUB_STEP_SUMMARY" <<'EOF'\n          ### Changelog check — \${{ steps['check-changelog'].outcome }}\n          EOF\n`],
  ]
  for (const [id, tail] of cases) {
    const root = project()
    assert.equal(connect(root, CATALOG).code, 0)
    const file = join(root, '.github/workflows/ci.hub.yml')
    const edited = readFileSync(file, 'utf8').replace('      - name: Check changelog\n', `      - name: Check changelog\n        id: ${id}\n`) + tail
    writeFileSync(file, edited)
    const r = connect(root, CATALOG)
    assert.equal(r.code, 3, r.out)
    assert.equal(readFileSync(file, 'utf8'), edited, tail)
    assert.match(r.out, /ci\.hub\.yml:\d+: (steps\.checked would not resolve|the region hub:check:changelog held the id [a-z-]+, the plan takes it away)/, tail)
    if (process.env.CHANGELOG_SKILL_DUMP) {
      const out = join(process.env.CHANGELOG_SKILL_DUMP, `removed-id-${cases.findIndex((c) => c[1] === tail)}`, '.github/workflows/ci.hub.yml')
      mkdirSync(dirname(out), { recursive: true })
      writeFileSync(out, edited)
    }
  }

  // a step id of one region renamed to the id of a job of another region
  const root = project()
  assert.equal(connect(root, CATALOG).code, 0)
  const file = join(root, '.github/workflows/cd.yml')
  const edited = readFileSync(file, 'utf8').replace('        id: note\n', '        id: changelog\n').replaceAll('steps.note.outputs', "steps['changelog'].outputs")
  assert.notEqual(edited, readFileSync(file, 'utf8'))
  writeFileSync(file, edited)
  const r = connect(root, CATALOG)
  assert.equal(r.code, 3, r.out)
  assert.equal(readFileSync(file, 'utf8'), edited)
  assert.match(r.out, /cd\.yml:\d+: the region hub:release:changelog held the id changelog, the plan takes it away/)
  if (process.env.CHANGELOG_SKILL_DUMP) {
    const out = join(process.env.CHANGELOG_SKILL_DUMP, 'removed-id-cross', '.github/workflows/cd.yml')
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, edited)
  }

  // an output a job of a region declared by hand, read by a job of the project
  for (const read of ["needs.changelog.outputs['app-ready']", 'NEEDS.changelog.outputs.app-ready']) {
    const root = project()
    assert.equal(connect(root, CATALOG).code, 0)
    const file = join(root, '.github/workflows/cd.yml')
    const edited = readFileSync(file, 'utf8').replace('    name: Changelog (${{ matrix.owner }}/${{ matrix.repo }})\n', '    name: Changelog (${{ matrix.owner }}/${{ matrix.repo }})\n    outputs:\n      app-ready: ${{ steps.secrets.outputs.ready }}\n') + `\n  notify:\n    needs: changelog\n    if: ${read} == 'true'\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo "Changelog published" >> "$GITHUB_STEP_SUMMARY"\n`
    writeFileSync(file, edited)
    const r = connect(root, CATALOG)
    assert.equal(r.code, 3, r.out)
    assert.equal(readFileSync(file, 'utf8'), edited, read)
    assert.match(r.out, /cd\.yml:\d+: the region hub:announce:changelog held the output app-ready, the plan takes it away/, read)
    if (process.env.CHANGELOG_SKILL_DUMP) {
      const out = join(process.env.CHANGELOG_SKILL_DUMP, `removed-output-${read.startsWith('N') ? 'upper' : 'bracket'}`, '.github/workflows/cd.yml')
      mkdirSync(dirname(out), { recursive: true })
      writeFileSync(out, edited)
    }
  }
})

test('repositories are one case aside, and the action is known by its name in its own repository too', () => {
  const root = project({ '.github/workflows/cd.yml': PUBLISHER })
  assert.equal(connect(root, CATALOG).code, 0)
  const file = join(root, '.github/workflows/cd.yml')
  writeFileSync(file, readFileSync(file, 'utf8').replace('          - { owner: octolab, repo: changelog }\n', '          - { owner: octolab, repo: changelog }\n          - { owner: team, repo: site }\n'))
  const r = connect(root, ['--catalog-repository', 'Team/site'])
  assert.equal(r.code, 0, r.out)
  const cd = tree(root)['.github/workflows/cd.yml']
  assert.deepEqual(rows(cd).map((c) => c.toLowerCase()), ['octolab/changelog', 'team/site'], 'one announcement in team/site')

  const self = project({ 'action.yml': 'name: changelog-action\n', '.github/workflows/cd.yml': `${PUBLISHER}  changelog:\n    needs: [ release ]\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: octomation/changelog-action@v0.3.0\n        with:\n          token: \${{ secrets.TOKEN }}\n          catalog-repository: octolab/changelog\n` }, 'https://github.com/octomation/changelog-action.git')
  const s = connect(self, CATALOG)
  assert.ok([0, 3].includes(s.code), s.err + s.out)
  assert.doesNotMatch(tree(self)['.github/workflows/cd.yml'], /hub:announce:changelog/, 'no second announcement')
})

test('every run step the skill writes names its shell and its directory', () => {
  for (const f of readdirSync(join(SKILL, 'templates'))) {
    const lines = readFileSync(join(SKILL, 'templates', f), 'utf8').split('\n')
    lines.forEach((l, i) => {
      if (!/^\s+run: /.test(l)) return
      assert.deepEqual([lines[i - 2]?.trim(), lines[i - 1]?.trim()], ['shell: bash', 'working-directory: .'], `${f}:${i + 1}`)
    })
  }
})

// --- connector recognition parity: # hub:publish:changelog v1 in cd.hub.yml
// alongside standalone # hub:announce:changelog v1 in cd.yml

const HUB_PUBLISH_STANDARD = ({
  uses = `octomation/changelog-action@${SHA} # v${V}`,
  condition = "${{ !cancelled() && needs.tag.result == 'success' && needs.links.result == 'success' && ((github.event_name == 'push' && startsWith(github.ref, 'refs/tags/v')) || github.ref == 'refs/heads/main') }}",
  rowsYaml = '          - { owner: octolab, repo: changelog }\n          - { owner: octopot, repo: kamil.samigullin.info }\n',
  notesUrl = NOTES,
  extraInputs = '',
  checkout = '',
  needs = '[ tag, links ]',
  tagExpr = '${{ needs.tag.outputs.tag }}',
  comment = '  # until the skill of changelog-action writes it\n',
  marker = 'hub:publish:changelog v1',
  endMarker = '/hub:publish:changelog',
} = {}) => `  # ${marker}
${comment}  changelog:
    name: Changelog (\${{ matrix.owner }}/\${{ matrix.repo }})
    needs: ${needs}
    if: ${condition}
    runs-on: ubuntu-24.04
    strategy:
      fail-fast: false
      matrix:
        include:
${rowsYaml}    steps:
${checkout}      - id: token
        uses: actions/create-github-app-token@acaece7d8da19e4b5d04e168913c70a76932682e # v3.5.0
        with:
          client-id: \${{ secrets.OCTOLAB_RELEASER_CLIENT_ID }}
          private-key: \${{ secrets.OCTOLAB_RELEASER_KEY }}
          owner: \${{ matrix.owner }}
          repositories: \${{ matrix.repo }}
      - uses: ${uses}
        with:
          tag: ${tagExpr}
          links: \${{ needs.links.outputs.links }}
          token: \${{ steps.token.outputs.token }}
          catalog-repository: \${{ matrix.owner }}/\${{ matrix.repo }}
          notes-url: ${notesUrl}
${extraInputs}  # ${endMarker}
`

const CD_WITH_HUB_DISPATCH = `${PUBLISHER}
  hub:
    needs: [ release ]
    if: \${{ !cancelled() && needs.release.result == 'success' && (startsWith(github.ref, 'refs/tags/') || (github.event_name == 'workflow_dispatch' && inputs.tag != '')) }}
    uses: ./.github/workflows/cd.hub.yml
    with:
      tag: \${{ inputs.tag || github.ref_name }}
    secrets: inherit
`

const hubWorkflowWithPublish = (pubSection, { linkUses = `octomation/changelog-action@${SHA} # v${V}`, notesUrl = NOTES } = {}) =>
  SKELETON.replace(
    '      # hub:links begin\n',
    `      # hub:links begin
      # hub:link:changelog v1
      - name: Link changelog
        continue-on-error: true
        uses: ${linkUses}
        with:
          command: link
          tag: \${{ needs.tag.outputs.tag }}
          catalog-repository: octolab/changelog
          link-file: .hub-links/changelog.json
          notes-url: ${notesUrl}
      # /hub:link:changelog
`,
  ).replace('  # hub:publish end\n', `${pubSection}  # hub:publish end\n`)

test('cd.hub.yml # hub:publish:changelog v1 is recognized, preserves config and is idempotent on second run', () => {
  const hubYml = hubWorkflowWithPublish(HUB_PUBLISH_STANDARD({
    extraInputs: '          thumb: docs/public/thumb.png\n          kind: cli\n',
  }))
  const root = project({
    '.github/workflows/cd.hub.yml': hubYml,
    '.github/workflows/cd.yml': CD_WITH_HUB_DISPATCH,
  })
  const r1 = connect(root, CATALOG)
  assert.equal(r1.code, 0, r1.err + r1.out)
  const files = tree(root)
  // cd.hub.yml keeps its region, rows, condition, links, notes-url, and extra inputs
  assert.equal(files['.github/workflows/cd.hub.yml'], hubYml, 'cd.hub.yml is preserved verbatim when already aligned')
  // cd.yml gets no duplicate # hub:announce:changelog v1 job
  assert.equal(files['.github/workflows/cd.yml'], CD_WITH_HUB_DISPATCH, 'cd.yml stays unchanged with no duplicate changelog job')
  assert.doesNotMatch(files['.github/workflows/cd.yml'], /hub:announce:changelog/)
  // fail-fast: false keeps sibling matrix rows independent, and links guard prevents publishing when links fails
  assert.match(files['.github/workflows/cd.hub.yml'], /fail-fast: false/)
  assert.match(files['.github/workflows/cd.hub.yml'], /needs\.links\.result == 'success'/)
  assert.match(files['.github/workflows/cd.hub.yml'], /continue-on-error: true/)
  // AGENTS.md names cd.hub.yml, links, and both destinations (octolab + personal)
  assert.match(files['AGENTS.md'], /<!-- hub:changelog v1 -->/)
  assert.match(files['AGENTS.md'], /in the changelogs `octolab\/changelog` and `octopot\/kamil\.samigullin\.info`/)
  assert.match(files['AGENTS.md'], /the job `changelog` of `\.github\/workflows\/cd\.hub\.yml`.*keeps the links of the other channels/)
  // second run produces zero diff
  const r2 = connect(root, CATALOG)
  assert.equal(r2.code, 0, r2.err + r2.out)
  assert.deepEqual(tree(root), files, 'running connect twice produces zero diff')
  assert.match(r2.out, /AGENTS\.md: up to date/)
  assert.match(r2.out, /workflows: up to date/)
})

test('cd.hub.yml # hub:publish:changelog v1 preserves needs: links with inputs.tag and custom if: (octopus-style), and syncs pin, notes-url, and missing destination rows', () => {
  const octopusHub = `# hub:cd.hub v1
name: Hubs
on:
  workflow_call:
    inputs:
      tag:
        type: string
        required: true
    secrets:
      OCTOLAB_RELEASER_CLIENT_ID:
        required: true
      OCTOLAB_RELEASER_KEY:
        required: true
  workflow_dispatch:
    inputs:
      tag:
        description: Published stable tag to announce again.
        type: string
        required: true
permissions:
  contents: read
jobs:
  links:
    if: github.ref == 'refs/heads/main'
    name: Links
    runs-on: ubuntu-24.04
    outputs:
      links: \${{ steps.merge.outputs.links }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: refs/tags/\${{ inputs.tag }}
          persist-credentials: false
      # hub:links begin
      # hub:link:changelog v1
      - name: Link changelog
        continue-on-error: true
        uses: octomation/changelog-action@${SHA} # v${V}
        with:
          command: link
          tag: \${{ inputs.tag }}
          catalog-repository: octolab/changelog
          link-file: .hub-links/changelog.json
          notes-url: 'https://octopus.example.org/changelog/{tag}/'
      # /hub:link:changelog
      # hub:links end
      - name: Merge the links
        id: merge
        run: |
          shopt -s nullglob
          files=(.hub-links/*.json)
          links='[]'
          if ((\${#files[@]})); then links="$(jq -c -s '.' "\${files[@]}")"; fi
          echo "links=\${links}" >> "\${GITHUB_OUTPUT}"

${HUB_PUBLISH_STANDARD({
  needs: 'links',
  condition: "github.ref == 'refs/heads/main'",
  tagExpr: '${{ inputs.tag }}',
  notesUrl: "'https://octopus.example.org/changelog/{tag}/'",
  extraInputs: '          kind: app\n',
  comment: '',
})}`
  const octopusCd = `name: Release
on:
  workflow_dispatch:
    inputs:
      tag:
        description: Signed stable tag on main.
        type: string
        required: true
permissions:
  contents: read
jobs:
  release:
    runs-on: ubuntu-24.04
    permissions:
      contents: write
    steps:
      - run: gh release create "$TAG" --verify-tag
  hub:
    needs: release
    uses: ./.github/workflows/cd.hub.yml
    with:
      tag: \${{ inputs.tag }}
    secrets: inherit
`
  // Note: octopusHub has tag: ${{ inputs.tag }} in link:changelog too, while
  // changelog-action connect writes needs.tag.outputs.tag; give it a job tag or
  // verify needs: links + inputs.tag inside # hub:publish:changelog v1 with tag job present.
  const hubWithTagAndLinksOnlyPublish = hubWorkflowWithPublish(
    HUB_PUBLISH_STANDARD({
      needs: 'links',
      condition: "github.ref == 'refs/heads/main'",
      tagExpr: '${{ inputs.tag }}',
      notesUrl: "'https://octopus.example.org/changelog/{tag}/'",
      extraInputs: '          kind: app\n',
      comment: '',
    }),
    { notesUrl: 'https://octopus.example.org/changelog/{tag}/' },
  )
  const root = project({
    '.github/workflows/cd.hub.yml': hubWithTagAndLinksOnlyPublish,
    '.github/workflows/cd.yml': octopusCd,
  })
  const r1 = connect(root, CATALOG)
  assert.equal(r1.code, 0, r1.err + r1.out)
  const after1 = tree(root)
  const outHub = after1['.github/workflows/cd.hub.yml']
  assert.match(outHub, /^ {4}needs: links$/m, 'preserves needs: links')
  assert.match(outHub, /^ {4}if: github\.ref == 'refs\/heads\/main'$/m, 'preserves custom if: condition')
  assert.match(outHub, /^ {10}tag: \$\{\{ inputs\.tag \}\}$/m, 'preserves inputs.tag')
  assert.match(outHub, /^ {10}kind: app$/m, 'preserves extra custom inputs')
  assert.deepEqual(rows(outHub), ['octolab/changelog', 'octopot/kamil.samigullin.info'])
  assert.equal(after1['.github/workflows/cd.yml'], octopusCd, 'workflow_dispatch cd.yml stays untouched')
  // idempotent on second run
  const r2 = connect(root, CATALOG)
  assert.equal(r2.code, 0, r2.err + r2.out)
  assert.deepEqual(tree(root), after1, 'zero diff on second run')

  // adding a new --catalog-repository appends the row and updating --notes-url + online pin syncs cleanly while preserving custom config
  const r3 = connect(root, ['--catalog-repository', 'team/log', '--notes-url', 'https://new.example.org/changelog/{tag}/'], { pinRemote: remote.dir })
  assert.equal(r3.code, 0, r3.err + r3.out)
  const after3 = tree(root)
  const updatedHub = after3['.github/workflows/cd.hub.yml']
  assert.deepEqual(rows(updatedHub), ['octolab/changelog', 'octopot/kamil.samigullin.info', 'team/log'], 'appends missing destination row while keeping existing rows')
  assert.match(updatedHub, new RegExp(`uses: octomation/changelog-action@${remote.sha} # v${V.replaceAll('.', '\\.')}$`, 'm'), 'syncs action SHA pin')
  assert.match(updatedHub, /notes-url: https:\/\/new\.example\.org\/changelog\/\{tag\}\//, 'updates notes-url')
  assert.match(updatedHub, /^ {4}needs: links$/m, 'still preserves needs: links')
  assert.match(updatedHub, /^ {4}if: github\.ref == 'refs\/heads\/main'$/m, 'still preserves if: condition')
  assert.match(updatedHub, /^ {10}kind: app$/m, 'still preserves extra inputs')
  // idempotent again
  const r4 = connect(root, ['--catalog-repository', 'team/log'], { pinRemote: remote.dir })
  assert.equal(r4.code, 0, r4.err + r4.out)
  assert.deepEqual(tree(root), after3, 'zero diff after update')
  assert.ok(octopusHub.includes('needs: links'))
})

test('cd.hub.yml # hub:publish:changelog v1 preserves local ./ self-use, and standalone cd.yml is never relocated', () => {
  // self-use in cd.hub.yml
  const selfHub = hubWorkflowWithPublish(
    HUB_PUBLISH_STANDARD({
      uses: './',
      checkout: "      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n        with: { ref: '${{ github.sha }}', persist-credentials: false }\n",
    }),
    { linkUses: './' },
  )
  const selfRepo = project(
    {
      'action.yml': readFileSync(join(ROOT, 'action.yml'), 'utf8'),
      'dist/scripts/action.mjs': '',
      'scripts/link.mjs': '',
      '.github/workflows/cd.hub.yml': selfHub,
      '.github/workflows/cd.yml': CD_WITH_HUB_DISPATCH,
    },
    'https://github.com/octomation/changelog-action.git',
  )
  const s1 = connect(selfRepo, CATALOG)
  assert.equal(s1.code, 0, s1.err + s1.out)
  assert.equal(tree(selfRepo)['.github/workflows/cd.hub.yml'], selfHub, 'preserves uses: ./ and checkout step')
  assert.equal(connect(selfRepo, CATALOG).code, 0)
  assert.equal(tree(selfRepo)['.github/workflows/cd.hub.yml'], selfHub, 'idempotent for self-use')

  // standalone cd.yml stays in cd.yml and is NOT relocated to cd.hub.yml
  const standalone = project({ '.github/workflows/cd.yml': PUBLISHER })
  const a1 = connect(standalone, [...CATALOG, '--notes-url', NOTES])
  assert.equal(a1.code, 0, a1.err + a1.out)
  const files = tree(standalone)
  assert.match(files['.github/workflows/cd.yml'], /# hub:announce:changelog v1/)
  assert.doesNotMatch(files['.github/workflows/cd.hub.yml'], /hub:publish:changelog/, 'standalone cd.yml is not relocated into cd.hub.yml')
  const a2 = connect(standalone, CATALOG)
  assert.equal(a2.code, 0, a2.err + a2.out)
  assert.deepEqual(tree(standalone), files, 'standalone cd.yml is idempotent with zero diff')
})

test('duplicates and ambiguous unmanaged custom publishers are refused or stopped safely', () => {
  // 1. Both cd.hub.yml (# hub:publish:changelog v1) and cd.yml (# hub:announce:changelog v1) -> hard refusal (exit 1), writes nothing
  {
    const hubYml = hubWorkflowWithPublish(HUB_PUBLISH_STANDARD())
    const cdYml = RELEASED
    const root = project({ '.github/workflows/cd.hub.yml': hubYml, '.github/workflows/cd.yml': cdYml })
    const before = tree(root)
    const r = connect(root, CATALOG)
    assert.equal(r.code, 1, r.err + r.out)
    assert.match(r.err, /refused, nothing is written:[\s\S]*both \.github\/workflows\/cd\.hub\.yml \(hub:publish:changelog\) and \.github\/workflows\/cd\.yml \(hub:announce:changelog\) hold a changelog publisher; keep one/)
    assert.deepEqual(tree(root), before, 'neither cd.hub.yml nor cd.yml nor AGENTS.md is modified')
  }

  // 2. # hub:publish:changelog v1 in cd.hub.yml AND unmanaged publish job in cd.yml
  {
    const hubYml = hubWorkflowWithPublish(HUB_PUBLISH_STANDARD())
    const cdYml = `${CD_WITH_HUB_DISPATCH}\n  custom:\n    needs: [ release ]\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: octomation/changelog-action@${SHA} # v${V}\n        with:\n          catalog-repository: octolab/changelog\n`
    const root = project({ '.github/workflows/cd.hub.yml': hubYml, '.github/workflows/cd.yml': cdYml })
    const r = connect(root, CATALOG)
    assert.equal(r.code, 3, r.err + r.out)
    assert.match(r.out, /the job custom announces with the action, and so does the job changelog of \.github\/workflows\/cd\.hub\.yml \(hub:publish:changelog\)/)
    assert.equal(tree(root)['.github/workflows/cd.yml'], cdYml)
    assert.doesNotMatch(tree(root)['AGENTS.md'] ?? '', /hub:changelog/)
  }

  // 3. Two # hub:publish:changelog v1 regions in cd.hub.yml -> hard refusal (exit 1), writes nothing
  {
    const two = hubWorkflowWithPublish(HUB_PUBLISH_STANDARD() + HUB_PUBLISH_STANDARD().replace('  changelog:\n', '  changelog2:\n'))
    const root = project({ '.github/workflows/cd.hub.yml': two, '.github/workflows/cd.yml': CD_WITH_HUB_DISPATCH })
    const before = tree(root)
    const r = connect(root, CATALOG)
    assert.equal(r.code, 1, r.err + r.out)
    assert.match(r.err, /refused, nothing is written/)
    assert.deepEqual(tree(root), before)
  }

  // 4. Two unmanaged publish jobs in cd.yml -> stopped safely (exit 3)
  {
    const twoJobs = `${PUBLISHER}
  announce_one:
    needs: [ release ]
    runs-on: ubuntu-24.04
    steps:
      - uses: octomation/changelog-action@${SHA} # v${V}
        with:
          catalog-repository: octolab/changelog
  announce_two:
    needs: [ release ]
    runs-on: ubuntu-24.04
    steps:
      - uses: octomation/changelog-action@${SHA} # v${V}
        with:
          catalog-repository: octopot/kamil.samigullin.info
`
    const root = project({ '.github/workflows/cd.yml': twoJobs })
    const r = connect(root, CATALOG)
    assert.equal(r.code, 3, r.err + r.out)
    assert.match(r.out, /multiple jobs \(announce_one, announce_two\) announce with the action; keep one/)
    assert.doesNotMatch(tree(root)['.github/workflows/cd.yml'], /hub:announce:changelog/)
    assert.doesNotMatch(tree(root)['AGENTS.md'] ?? '', /hub:changelog/)
  }

  // 5. Unmanaged custom job in cd.hub.yml (outside # hub:publish:changelog v1)
  {
    const foreign = hubWorkflowWithPublish(`  custom_announce:
    needs: [ tag, links ]
    runs-on: ubuntu-24.04
    steps:
      - uses: octomation/changelog-action@${SHA} # v${V}
        with:
          tag: \${{ needs.tag.outputs.tag }}
          catalog-repository: octolab/changelog
`)
    const root = project({ '.github/workflows/cd.hub.yml': foreign, '.github/workflows/cd.yml': CD_WITH_HUB_DISPATCH })
    const r = connect(root, CATALOG)
    assert.equal(r.code, 3, r.err + r.out)
    assert.match(r.out, /a step of the action publishes in \.github\/workflows\/cd\.hub\.yml outside # hub:publish:changelog v1/)
    assert.doesNotMatch(tree(root)['.github/workflows/cd.yml'], /hub:announce:changelog/)
    assert.doesNotMatch(tree(root)['AGENTS.md'] ?? '', /hub:changelog/)
  }

  // 6. Unmanaged job named changelog in cd.hub.yml -> refused by changelog-action connect (exit 1)
  {
    const unmanaged = hubWorkflowWithPublish(HUB_PUBLISH_STANDARD()).replace('  # hub:publish:changelog v1\n', '').replace('  # /hub:publish:changelog\n', '')
    const root = project({ '.github/workflows/cd.hub.yml': unmanaged, '.github/workflows/cd.yml': CD_WITH_HUB_DISPATCH })
    const before = tree(root)
    const r = connect(root, CATALOG)
    assert.equal(r.code, 1, r.err + r.out)
    assert.match(r.err, /refused, nothing is written: changelog-action connect: --channel changelog is the name of a job/)
    assert.deepEqual(tree(root), before)
  }

  // 7. Misplaced markers (# hub:publish:changelog v1 in cd.yml, # hub:announce:changelog v1 in cd.hub.yml)
  {
    const wrongCd = `${PUBLISHER}\n${HUB_PUBLISH_STANDARD({ needs: '[ release ]', tagExpr: '${{ github.ref_name }}', condition: "${{ !cancelled() && needs.release.result == 'success' }}" }).replace('          links: ${{ needs.links.outputs.links }}\n', '')}`
    const root = project({ '.github/workflows/cd.yml': wrongCd })
    const r = connect(root, CATALOG)
    assert.equal(r.code, 3, r.err + r.out)
    assert.match(r.out, /# hub:publish:changelog belongs in \.github\/workflows\/cd\.hub\.yml, not \.github\/workflows\/cd\.yml/)
  }

  // 8. Dynamic/unreadable matrix inside # hub:publish:changelog v1
  {
    const dyn = hubWorkflowWithPublish(
      HUB_PUBLISH_STANDARD().replace(/ {6}matrix:\n {8}include:\n(?: {10}- .*\n)+/, '      matrix: ${{ fromJSON(vars.CHANGELOGS) }}\n'),
    )
    const root = project({ '.github/workflows/cd.hub.yml': dyn, '.github/workflows/cd.yml': CD_WITH_HUB_DISPATCH })
    const r = connect(root, CATALOG)
    assert.equal(r.code, 3, r.err + r.out)
    assert.match(r.out, /the job changelog of the region hub:publish:changelog has a matrix the skill cannot read/)
    assert.equal(tree(root)['.github/workflows/cd.hub.yml'], dyn)
    assert.doesNotMatch(tree(root)['.github/workflows/cd.yml'], /hub:announce:changelog/)
  }
})

test("connect --dry-run succeeds cleanly on changelog-action's own repository with zero workflow changes", () => {
  const r = connect(ROOT, [...CATALOG, '--dry-run'])
  assert.equal(r.code, 0, r.err + r.out)
  assert.match(r.out, /\.github\/workflows\/cd\.hub\.yml: the region hub:link:changelog v1 is up to date/)
  assert.match(r.out, /^workflows: up to date$/m)
  assert.doesNotMatch(r.out, /Needs a person/)
})

test('offline connect preserves bare 40-char SHA and custom-comment SHA pins in cd.hub.yml without downgrading to a tag', () => {
  for (const [label, ref] of [
    ['bare 40-char SHA', `octomation/changelog-action@${SHA}`],
    ['custom-comment SHA', `octomation/changelog-action@${SHA} # pinned`],
  ]) {
    // No canonical # hub:link:changelog v1 yet, and offline tag resolution fails
    const hubNoLink = SKELETON.replace(
      '  # hub:publish end\n',
      `${HUB_PUBLISH_STANDARD({ uses: ref })}  # hub:publish end\n`,
    )
    const root = project({
      '.github/workflows/cd.hub.yml': hubNoLink,
      '.github/workflows/cd.yml': CD_WITH_HUB_DISPATCH,
    })
    const r1 = connect(root, CATALOG)
    assert.equal(r1.code, 0, `${label}: ${r1.err}${r1.out}`)
    const files = tree(root)
    const outHub = files['.github/workflows/cd.hub.yml']
    assert.doesNotMatch(outHub, /# pin: sha after release/, `${label}: never downgraded to fallback tag`)
    assert.equal((outHub.match(new RegExp(`uses: ${ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n`, 'g')) || []).length, 2, `${label}: both link and publish hold the immutable SHA pin`)
    assert.match(files['.github/workflows/ci.hub.yml'], new RegExp(`uses: ${ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n`), `${label}: CI check uses the same SHA pin`)
    // Second run offline produces zero diff
    const r2 = connect(root, CATALOG)
    assert.equal(r2.code, 0, `${label}: ${r2.err}${r2.out}`)
    assert.deepEqual(tree(root), files, `${label}: second run offline is idempotent`)
    assert.match(r2.out, /workflows: up to date/, label)

    // Even if plan() is called directly with a fallback tag ref, publishJob preserves the SHA pin
    const templates = readTemplates(join(SKILL, 'templates'))
    const p = plan(root, {
      templates,
      catalogs: ['octolab/changelog', 'octopot/kamil.samigullin.info'],
      catalog: 'octolab/changelog',
      inputs: [],
      uses: `octomation/changelog-action@v${V} # pin: sha after release`,
      self: false,
    })
    assert.ok(!p.writes.has(HUB), `${label}: publishJob does not overwrite existing SHA with fallback tag`)
  }
})

test('resetting --note to docs/content/changelog/{tag}.md removes the stale note override from link, check, and # hub:publish:changelog v1', () => {
  const customNote = 'docs/changelog/{tag}.md'
  const hubYml = SKELETON.replace(
    '      # hub:links begin\n',
    `      # hub:links begin
      # hub:link:changelog v1
      - name: Link changelog
        continue-on-error: true
        uses: octomation/changelog-action@${SHA} # v${V}
        with:
          command: link
          tag: \${{ needs.tag.outputs.tag }}
          catalog-repository: octolab/changelog
          link-file: .hub-links/changelog.json
          notes-url: ${NOTES}
          note: ${customNote}
      # /hub:link:changelog
`,
  ).replace(
    '  # hub:publish end\n',
    `${HUB_PUBLISH_STANDARD({ extraInputs: `          note: ${customNote}\n          kind: cli\n` })}  # hub:publish end\n`,
  )
  const ciYml = `name: ci
on:
  pull_request:
    branches: [ main ]
jobs:
  hub-check:
    name: Hubs
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      # hub:check begin
      # hub:check end
`
  const root = project({
    '.github/workflows/cd.hub.yml': hubYml,
    '.github/workflows/cd.yml': CD_WITH_HUB_DISPATCH,
    '.github/workflows/ci.yml': ciYml,
  })
  // First connect without --note preserves the custom note everywhere
  const keep = connect(root, CATALOG)
  assert.equal(keep.code, 0, keep.err + keep.out)
  assert.match(tree(root)['.github/workflows/cd.hub.yml'], /note: docs\/changelog\/\{tag\}\.md/)
  assert.match(tree(root)['.github/workflows/ci.yml'], /NOTE: 'docs\/changelog\/\{tag\}\.md'/)
  assert.match(tree(root)['.github/workflows/ci.yml'], /note: docs\/changelog\/\{tag\}\.md/)

  // Now explicitly reset --note back to DEFAULT_NOTE
  const reset = connect(root, [...CATALOG, '--note', 'docs/content/changelog/{tag}.md'])
  assert.equal(reset.code, 0, reset.err + reset.out)
  const afterReset = tree(root)
  const outHub = afterReset['.github/workflows/cd.hub.yml']
  const outCi = afterReset['.github/workflows/ci.yml']
  assert.doesNotMatch(outHub, /^\s+note:/m, 'stale note: override removed from both link and publish regions of cd.hub.yml')
  assert.match(outHub, /^ {10}kind: cli$/m, 'preserves unrelated custom inputs inside # hub:publish:changelog v1')
  assert.match(outHub, new RegExp(`notes-url: ${NOTES.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), 'preserves notes-url')
  assert.match(outCi, /NOTE: 'docs\/content\/changelog\/\{tag\}\.md'/, 'CI check returns to default NOTE')
  assert.doesNotMatch(outCi, /^\s+note:/m, 'CI check removes custom note: input')
  assert.doesNotMatch(afterReset['AGENTS.md'], /--note /, 'AGENTS.md preview command drops --note')

  // Second run without --note (and with explicit default --note) produces zero diff
  for (const args of [CATALOG, [...CATALOG, '--note', 'docs/content/changelog/{tag}.md']]) {
    const again = connect(root, args)
    assert.equal(again.code, 0, again.err + again.out)
    assert.deepEqual(tree(root), afterReset, `zero diff after reset (${args.join(' ')})`)
    assert.match(again.out, /workflows: up to date/)
    assert.match(again.out, /AGENTS\.md: up to date/)
  }
})
