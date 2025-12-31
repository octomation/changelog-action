import { mkdirSync, rmSync, writeFileSync } from 'node:fs'

import { ensureCue } from '@octolab/hugs/cue'

import { EXAMPLES, example } from './example.mjs'
import { EXAMPLE_LINK, exampleLink, run } from './example-link.mjs'

const files = await example(await ensureCue())
const link = exampleLink(await run())

rmSync(EXAMPLES, { recursive: true, force: true })
for (const [path, bytes] of Object.entries(files)) {
  const file = new URL(path, EXAMPLES)
  mkdirSync(new URL('.', file), { recursive: true })
  writeFileSync(file, bytes)
}
writeFileSync(EXAMPLE_LINK, link)
