import { readFileSync } from 'node:fs'

import { VERSION } from '../scripts/action.mjs'
import { canonical } from '../scripts/record.mjs'
import { publish } from '../scripts/publish.mjs'
import { CALLER, CALLER_ID, CATALOG, clients, SHOWCASE, TAG, world } from './fake.mjs'

export const EXAMPLES = new URL('../examples/changelog/', import.meta.url)

// example builds the example changelog: hugs.json, the announcement and the
// picture the action writes for the fixture release, and a milestone written
// by hand.
export async function example(cue) {
  // the first publication claims the name: ownership.yml is the action's too
  const w = world({ ownership: '' })
  w.files['docs/public/thumb.png'] = readFileSync(new URL('./fixtures/project/thumb.png', import.meta.url))
  const quiet = () => {}
  await publish(
    {
      token: 't', githubToken: 'g', catalog: CATALOG, project: '', sourceTag: TAG, sourceSha: '', callerRepository: CALLER, repositoryId: String(CALLER_ID),
      note: 'docs/content/changelog/{tag}.md', thumb: 'docs/public/thumb.png', kind: 'service', notesUrl: 'https://reminders.octolab.org/changelog/{tag}/',
      links: '', writtenBy: `octomation/changelog-action@v${VERSION}`, dryRun: false,
    },
    { ...clients(w), cue, log: quiet, notice: quiet, warn: quiet, wait: async () => {} },
  )
  const files = { 'hugs.json': Buffer.from(`${JSON.stringify(SHOWCASE, null, 2)}\n`) }
  for (const a of w.commits[0].fileChanges.additions) files[a.path] = Buffer.from(a.contents, 'base64')
  files['history/reminders/2026-11-30-started.json'] = Buffer.from(
    canonical({
      schema: 1,
      type: 'changelog',
      kind: 'milestone',
      project: { name: 'reminders', emoji: '📅', about: 'AI-native reminders in an Obsidian vault.', url: 'https://reminders.octolab.org/', kind: 'service' },
      repository: CALLER,
      repository_id: CALLER_ID,
      tag: null,
      sha: null,
      milestone: 'started',
      published_at: '2026-11-30T10:00:00Z',
      slogan: 'Reminders started',
      description: null,
      links: { release: null, notes: null, page: null },
      thumb: null,
      written_by: 'manual',
      neighbors: [],
    }),
  )
  return files
}
