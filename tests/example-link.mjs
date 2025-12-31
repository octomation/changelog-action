import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { main } from '../scripts/action.mjs'
import { CALLER, CATALOG, clients, NOTE, TAG, world } from './fake.mjs'

export const EXAMPLE_LINK = new URL('../examples/link.json', import.meta.url)

export function exampleLink({ code, file, logs }) {
  if (code !== 0 || file === null) throw new Error(logs.join('\n'))
  return `${JSON.stringify(JSON.parse(file), null, 2)}\n`
}

// run runs the action with command: link in a checkout of the tag.
export async function run(over = {}, { files = { 'docs/content/changelog/v0.1.1.md': NOTE }, repo, release, stale = false } = {}) {
  const ws = mkdtempSync(join(tmpdir(), 'changelog-ws-'))
  for (const [path, bytes] of Object.entries(files)) {
    mkdirSync(join(ws, path, '..'), { recursive: true })
    writeFileSync(join(ws, path), bytes)
  }
  if (stale) {
    mkdirSync(join(ws, '.hub-links'))
    writeFileSync(join(ws, '.hub-links/changelog.json'), '{}\n')
  }
  const temp = mkdtempSync(join(tmpdir(), 'changelog-runner-'))
  const output = join(temp, 'output')
  writeFileSync(output, '')
  const logs = []
  const w = world(repo ? { repo: { ...world().repo, ...repo } } : {})
  if (repo === null) w.repo = null
  if (release !== undefined) w.release = release && { ...w.release, ...release }
  const { sourceClient } = clients(w)
  const env = {
    GITHUB_WORKSPACE: ws, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: CALLER, GITHUB_REF: 'refs/heads/main', 'INPUT_SOURCE-TAG': 'main',
    INPUT_COMMAND: 'link', INPUT_TAG: TAG, 'INPUT_CATALOG-REPOSITORY': CATALOG, 'INPUT_LINK-FILE': '.hub-links/changelog.json', 'INPUT_GITHUB-TOKEN': 'g',
    'INPUT_NOTES-URL': 'https://reminders.octolab.org/changelog/{tag}/',
    ...over,
  }
  const saved = console.log
  console.log = (m) => logs.push(m)
  let code
  try {
    code = await main(env, { sourceClient, log: (m) => logs.push(m) })
  } finally {
    console.log = saved
  }
  const file = join(ws, '.hub-links/changelog.json')
  const result = { code, out: readFileSync(output, 'utf8'), logs, file: existsSync(file) ? readFileSync(file, 'utf8') : null }
  for (const d of [ws, temp]) rmSync(d, { recursive: true, force: true })
  return result
}
