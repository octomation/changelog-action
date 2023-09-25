#!/usr/bin/env node
// The action's entry point: maps the inputs of action.yml to publish, writes
// the outputs and the step summary. Exit codes: 0 success or nothing to do,
// 1 refused or an API failure, 2 usage.

import { appendFileSync, readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { UsageError } from './errors.mjs'
import { publish } from './publish.mjs'

// VERSION is the action's own version, from package.json: the publisher of
// its records whatever ref the workflow pins. cd refuses a tag that differs.
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version

const input = (name, env) => (env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] || '').trim()

export const escape = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')

const OUTPUTS = ['decision', 'changed', 'commit', 'path', 'project']

function writeOutputs(out, env) {
  if (!env.GITHUB_OUTPUT) return
  appendFileSync(env.GITHUB_OUTPUT, OUTPUTS.filter((k) => out[k] !== undefined).map((k) => `${k}=${String(out[k]).replace(/[\r\n]/g, ' ')}\n`).join(''))
}

function writeSummary(out, env, { tag, dryRun }) {
  if (!env.GITHUB_STEP_SUMMARY) return
  const cell = (s) => String(s ?? '').replace(/[|\r\n<>`]/g, ' ')
  const rows = ['| Project | Release | Decision | Record |', '|:--|:--|:--|:--|', `| ${cell(out.project)} | ${cell(tag)} | ${cell(out.decision)}${dryRun ? ' (dry run)' : ''} | ${cell(out.path) || '—'} |`]
  appendFileSync(env.GITHUB_STEP_SUMMARY, `### Changelog\n\n${rows.join('\n')}\n`)
}

const boolean = (name, env) => {
  const v = input(name, env) || 'false'
  if (!['true', 'false'].includes(v)) throw new UsageError(`${name} must be true or false, not ${v}`)
  return v === 'true'
}

export async function main(env = process.env, deps = {}) {
  const publisher = `${env.GITHUB_ACTION_REPOSITORY || 'octomation/changelog-action'}@v${VERSION}`
  try {
    const missing = ['token', 'catalog-repository', 'source-tag'].filter((n) => !input(n, env))
    if (missing.length) throw new UsageError(`the action needs the input(s): ${missing.join(', ')}`)
    const dryRun = boolean('dry-run', env)
    const tag = input('source-tag', env)
    const out = await publish(
      {
        token: input('token', env),
        githubToken: input('github-token', env),
        catalog: input('catalog-repository', env),
        project: input('project', env),
        sourceTag: tag,
        // the released commit is the one the workflow runs on only when it
        // runs on the tag; a rerun from main announces the tag as it is
        sourceSha: env.GITHUB_REF === `refs/tags/${tag}` ? env.GITHUB_SHA : '',
        callerRepository: env.GITHUB_REPOSITORY,
        repositoryId: env.GITHUB_REPOSITORY_ID,
        note: input('note', env) || 'docs/content/changelog/{tag}.md',
        thumb: input('thumb', env),
        kind: input('kind', env),
        notesUrl: input('notes-url', env),
        publisher,
        dryRun,
      },
      deps,
    )
    writeOutputs(out, env)
    writeSummary(out, env, { tag, dryRun })
    return 0
  } catch (err) {
    console.log(`::error::${escape(err.message)}`)
    return err instanceof UsageError ? 2 : 1
  }
}

function isMain() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (isMain()) process.exitCode = await main()
