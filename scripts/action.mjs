#!/usr/bin/env node
// The action's entry point: maps the inputs of action.yml to publish, or to
// prepare for command: check, or to link for command: link, writes the
// outputs and the step summary. Exit codes: 0 success or nothing to do, 1
// refused or an API failure, 2 usage. Every warning of the run, a note that
// asks the owner or a maintainer to do something, is an annotation and a
// bullet of the block "Needs attention", written first in the step summary
// (scripts/attention.mjs).

import { appendFileSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { collector, TITLE } from './attention.mjs'
import { check as checkCatalog } from './check.mjs'
import { ensureCue } from '@octolab/hugs/cue'
import { RefusedError, UsageError } from './errors.mjs'
import { EventInputError } from './event.mjs'
import { link } from './link.mjs'
import { prepare } from './prepare.mjs'
import { publish } from './publish.mjs'

// VERSION is the action's own version, from package.json: the written_by of
// its records whatever ref the workflow pins. cd refuses a tag that differs.
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version

const input = (name, env) => (env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] || '').trim()

export const escape = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')

const OUTPUTS = ['decision', 'changed', 'commit', 'path', 'project', 'title', 'body-file', 'link']
export const COMMANDS = ['publish', 'check', 'link', 'vet']

// the inputs a command does not take: given, they are a usage error.
// github-token is omitted from check because action.yml defaults it to
// github.token; check ignores it and makes zero network calls.
const FOREIGN = {
  check: ['catalog-repository', 'token', 'dry-run', 'links', 'link-file'],
  publish: ['event-file', 'repository-file', 'link-file'],
  link: ['event-file', 'repository-file', 'dry-run', 'links', 'token'],
}

// tagOf is the release tag: the input tag, the one cd.hub.yml passes, or
// source-tag, which defaults to the ref the workflow runs on.
const tagOf = (env) => input('tag', env) || input('source-tag', env)

function writeOutputs(out, env) {
  if (!env.GITHUB_OUTPUT) return
  appendFileSync(env.GITHUB_OUTPUT, OUTPUTS.filter((k) => out[k] !== undefined).map((k) => `${k}=${String(out[k]).replace(/[\r\n]/g, ' ')}\n`).join(''))
}

const cell = (s) => String(s ?? '').replace(/[|\r\n<>`]/g, ' ')

// summarize writes the step summary: the block of the warnings not written
// yet, then the table of the command, if any; nothing when both are empty.
function summarize(env, notes, table = '') {
  const block = notes.take()
  if (env.GITHUB_STEP_SUMMARY && (block || table)) appendFileSync(env.GITHUB_STEP_SUMMARY, `${block}${table}`)
}

function writeSummary(out, env, { tag, dryRun }, notes) {
  const rows = ['| Project | Release | Decision | Record |', '|:--|:--|:--|:--|', `| ${cell(out.project)} | ${cell(tag)} | ${cell(out.decision)}${dryRun ? ' (dry run)' : ''} | ${cell(out.path) || '—'} |`]
  summarize(env, notes, `### Changelog\n\n${rows.join('\n')}\n`)
}

const boolean = (name, env) => {
  const v = input(name, env) || 'false'
  if (!['true', 'false'].includes(v)) throw new UsageError(`${name} must be true or false, not ${v}`)
  return v === 'true'
}

// check runs command: check, the note and the picture before the release,
// with zero network calls from explicit local JSON inputs.
async function check(env, deps, writtenBy, notes) {
  const tag = tagOf(env)
  if (!tag) throw new UsageError('the action needs the input: tag')
  const out = await prepare(
    {
      workspace: env.GITHUB_WORKSPACE || '.',
      sourceTag: tag,
      sourceSha: env.GITHUB_REF === `refs/tags/${tag}` ? env.GITHUB_SHA : '',
      eventFile: input('event-file', env),
      repositoryFile: input('repository-file', env),
      callerRepository: env.GITHUB_REPOSITORY,
      repositoryId: env.GITHUB_REPOSITORY_ID,
      project: input('project', env),
      note: input('note', env) || 'docs/content/changelog/{tag}.md',
      thumb: input('thumb', env),
      kind: input('kind', env),
      notesUrl: input('notes-url', env),
      writtenBy,
      bodyFile: join(env.RUNNER_TEMP || tmpdir(), `changelog-action-${tag}.md`),
    },
    deps,
  )
  writeOutputs({ decision: 'pass', changed: false, project: out.project, title: out.title, 'body-file': out.bodyFile }, env)
  summarize(env, notes, `### Changelog\n\n| Project | Release | Check |\n|:--|:--|:--|\n| ${cell(out.project)} | ${cell(tag)} | passes |\n`)
  return 0
}

// linkStep runs command: link, the link of the changelog for the neighbours:
// it prints the link, sets the output link and writes link-file, decision
// link; no link, no file, an empty output and decision none.
async function linkStep(env, deps, notes) {
  const workspace = env.GITHUB_WORKSPACE || '.'
  // the file of an earlier run goes first: a failure below leaves no link
  // for the merge step to take
  const file = input('link-file', env)
  const path = file ? resolve(workspace, file) : ''
  if (path) rmSync(path, { force: true })
  const tag = tagOf(env)
  if (!tag) throw new UsageError('the action needs the input: tag')
  const out = await link(
    {
      workspace,
      tag,
      callerRepository: env.GITHUB_REPOSITORY,
      catalog: input('catalog-repository', env),
      project: input('project', env),
      note: input('note', env) || 'docs/content/changelog/{tag}.md',
      notesUrl: input('notes-url', env),
      githubToken: input('github-token', env),
    },
    deps,
  )
  const json = out.link ? JSON.stringify(out.link) : ''
  if (path && json) {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, `${json}\n`)
  }
  writeOutputs({ decision: json ? 'link' : 'none', changed: false, link: json }, env)
  const log = deps.log || console.log
  log(json ? `changelog link: ${json}` : `changelog link: none, ${out.reason}`)
  const shown = out.link ? `${out.link.showcase} ${out.link.name}` : `none: ${out.reason}`
  summarize(env, notes, `### Changelog\n\n| Release | Link |\n|:--|:--|\n| ${cell(tag)} | ${cell(shown)} |\n`)
  return 0
}

export async function main(env = process.env, deps = {}) {
  const writtenBy = `${env.GITHUB_ACTION_REPOSITORY || 'octomation/changelog-action'}@v${VERSION}`
  const command = input('command', env) || 'publish'
  const notes = collector({ title: TITLE, log: deps.log || console.log, warn: deps.warn })
  deps = { ...deps, warn: notes.warn }
  try {
    if (!COMMANDS.includes(command)) throw new UsageError(`command must be ${COMMANDS.join(' or ')}, not ${command}`)
    if (command === 'vet') {
      const root = resolve(env.GITHUB_WORKSPACE || '.', input('path', env) || '.')
      const result = checkCatalog(root, { cue: deps.cue || (await ensureCue({ env })) })
      if (result.problems.length) throw new RefusedError(result.problems.join('\n'))
      writeOutputs({ decision: 'pass', changed: false }, env)
      console.log(`changelog: ${result.records} records, ${result.projects} projects`)
      return 0
    }
    const foreign = (FOREIGN[command] || []).filter((n) => input(n, env) && !(n === 'dry-run' && input(n, env) === 'false'))
    if (foreign.length) throw new UsageError(`${command} does not take the input(s): ${foreign.join(', ')}`)
    if (command === 'check') return await check(env, deps, writtenBy, notes)
    if (command === 'link') return await linkStep(env, deps, notes)
    const missing = ['token', 'catalog-repository'].filter((n) => !input(n, env))
    if (!tagOf(env)) missing.push('tag')
    if (missing.length) throw new UsageError(`the action needs the input(s): ${missing.join(', ')}`)
    const dryRun = boolean('dry-run', env)
    const tag = tagOf(env)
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
        links: input('links', env),
        writtenBy,
        dryRun,
      },
      deps,
    )
    writeOutputs(out, env)
    writeSummary(out, env, { tag, dryRun }, notes)
    return 0
  } catch (err) {
    console.log(`::error::${escape(err.message)}`)
    summarize(env, notes)
    // check refuses a release that the announcement would refuse
    if (command === 'vet' || (command === 'check' && err instanceof RefusedError)) writeOutputs({ decision: 'refuse', changed: false }, env)
    return err instanceof UsageError || err instanceof EventInputError ? 2 : 1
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
