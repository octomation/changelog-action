#!/usr/bin/env node
// Connects a project to the changelog channel: its stable releases announce
// themselves in a changelog repository, a showcase of Hugs of the type
// changelog, with octomation/changelog-action.
//
//   node connect.mjs --catalog-repository OWNER/NAME [--notes-url URL]
//     [--project NAME] [--note PATH] [--repo DIR] [--action DIR] [--dry-run]
//     [--no-workflow]
//
// --catalog-repository names the changelog the other hubs link to: the
// skill knows none of its own. Its name goes into the region
// hub:link:changelog and the block hub:changelog. The job changelog announces
// in every row of its matrix, the list of changelogs the workflow holds: a
// person adds and deletes the rows; connect keeps them and adds the row of
// --catalog-repository when it is missing.
//
// 1. .github/workflows/cd.hub.yml: the region hub:link:changelog, written by
//    changelog-action connect, the action's own command (from the skeleton of
//    the hubs when there is none). It runs on a copy of the workflows, so a
//    refusal anywhere writes nothing; the step it writes gives the pin and
//    the inputs of everything else: the commit of the tag of the action's
//    version, and notes-url, project and note as connect resolved them;
// 2. the release workflow: the job hub after the job that releases, and the
//    job changelog, which announces the release; CI: the job hub-check with
//    the region check:changelog (scripts/workflows.mjs);
// 3. AGENTS.md: the common block hub:presentation and the block
//    hub:changelog (scripts/blocks.mjs);
// 4. prints what remains for people and the command of preview.
//
// The action runs as `npx --yes github:octomation/changelog-action#v<version>`
// of this skill's version; --action DIR runs a checkout of it instead, and in
// the action's own repository the repository itself runs.
//
// No dependencies: Node.js 22 or later. Exit codes: 0 done, 1 refused, 2
// usage, 3 done but a person has to wire what the skill could not read for
// certain (listed under "Needs a person").

import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { insert, OURS } from './blocks.mjs'
import { linter } from './lint.mjs'
import { ACTION, announcement, CHANNEL, DEFAULT_NOTE, HUB, own, plan, readTemplates, uniqueRepositories, workflows } from './workflows.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
// the mark of a pin by the tag, on the line of uses, until the SHA is known
const PIN_MARK = '# pin: sha after release'
// the first version of the action with zero-network preview and
// --repository-file
export const PREVIEW_SINCE = '0.6.0'
// the first version of the action that reads the gate of the form
// {"<repository id>": "owner/repo"} and ownership.yml
export const GATE_SINCE = '0.3.0'

const older = (a, b) => {
  const [x, y] = [a, b].map((t) => t.split('.').map(Number))
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}

// npxRef is the reference of the action in an npx command of preview: the
// commit of the pin with its version as a comment, when that version has
// preview; else the tag of this skill's version.
export function npxRef(uses, v) {
  const sha = uses && /@([0-9a-f]{40}) # v([0-9]+\.[0-9]+\.[0-9]+)$/.exec(uses)
  return sha && older(sha[2], PREVIEW_SINCE) >= 0 ? { ref: sha[1], comment: ` # v${sha[2]}` } : { ref: `v${v}`, comment: '' }
}

class Usage extends Error {}

// version reads metadata.version of the skill: the version of the action it
// connects.
export function version(skill = join(HERE, '..')) {
  const front = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(join(skill, 'SKILL.md'), 'utf8'))[1]
  return /^\s+version:\s*"?([0-9]+\.[0-9]+\.[0-9]+)"?\s*$/m.exec(front)[1]
}

// runner is how the action runs: { command, args, label, version }; the
// version of a checkout is its package.json.
export function runner({ root, action, version: v }) {
  const dir = action ? resolve(action) : own(root) ? root : null
  if (dir) {
    const built = join(dir, 'dist/bin/changelog-action.mjs')
    const bin = existsSync(built) ? built : join(dir, 'bin/changelog-action.mjs')
    if (!existsSync(bin)) throw new Usage(`${dir}: no bin/changelog-action.mjs; --action names a checkout of ${ACTION}`)
    const at = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version
    return { command: process.execPath, args: [bin], label: `node ${bin}`, version: at }
  }
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
  return { command: npx, args: ['--yes', `github:${ACTION}#v${v}`], label: `npx --yes github:${ACTION}#v${v}`, version: v, npx: true }
}

// linkRegion reads the region hub:link:changelog of cd.hub.yml: the value of
// uses and the lines of the inputs the job and the check share.
export function linkRegion(text) {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => new RegExp(`^\\s*# hub:link:${CHANNEL} v[0-9]+\\s*$`).test(l))
  const end = lines.findIndex((l) => new RegExp(`^\\s*# /hub:link:${CHANNEL}\\s*$`).test(l))
  if (start < 0 || end < start) return null
  const body = lines.slice(start, end)
  const uses = body.map((l) => /^\s+(?:-\s+)?uses:\s*(.+?)\s*$/.exec(l)?.[1]).find(Boolean)
  const inputs = body.filter((l) => /^\s+(project|notes-url|note):\s/.test(l)).map((l) => l.replace(/^\s+/, ' '.repeat(10)))
  const value = (key) => {
    const v = body.map((l) => new RegExp(`^\\s+${key}:\\s*(.+?)\\s*$`).exec(l)?.[1]).find(Boolean)
    if (!v) return ''
    // a quoted value, or a plain one with a comment after it
    if (/^'/.test(v)) return v.replace(/^'((?:[^']|'')*)'(?:\s+#.*)?$/, (_, s) => s.replaceAll("''", "'"))
    if (/^"/.test(v)) return v.replace(/^"([^"\\]*)"(?:\s+#.*)?$/, '$1')
    return v.replace(/\s+#.*$/, '')
  }
  return { uses, inputs, project: value('project'), notesUrl: value('notes-url'), note: value('note'), catalog: value('catalog-repository') }
}

// pinned puts the reference of the region into a text of the skill: every
// uses of the action at vX.Y.Z takes it whole; npx takes the commit, with
// the version at the end of its command.
export function pinned(text, uses, v) {
  const tag = `v${v}`.replaceAll('.', '\\.')
  const { ref, comment } = npxRef(uses, v)
  return text
    .replace(new RegExp(`${ACTION.replace('/', '\\/')}@${tag}$`, 'gm'), () => uses)
    .replace(new RegExp(`github:${ACTION.replace('/', '\\/')}#${tag}\\b([^\`\\n]*)`, 'g'), (_, rest) => `github:${ACTION}#${ref}${rest.replace(/\s+$/, '')}${comment}`)
}

// copyWorkflows copies what changelog-action connect reads into a temporary
// directory: the workflows, and the marks of the action's own repository.
function copyWorkflows(root) {
  const tmp = mkdtempSync(join(tmpdir(), 'changelog-skill-'))
  const from = join(root, '.github/workflows')
  if (existsSync(from)) {
    mkdirSync(join(tmp, '.github/workflows'), { recursive: true })
    for (const f of readdirSync(from)) if (/\.ya?ml$/.test(f)) copyFileSync(join(from, f), join(tmp, '.github/workflows', f))
  }
  if (existsSync(join(root, 'action.yml'))) copyFileSync(join(root, 'action.yml'), join(tmp, 'action.yml'))
  if (existsSync(join(root, 'scripts/link.mjs'))) {
    mkdirSync(join(tmp, 'scripts'))
    writeFileSync(join(tmp, 'scripts/link.mjs'), '')
  }
  return tmp
}

// linkStep runs changelog-action connect on a copy of the workflows and
// returns { hub (the new text of cd.hub.yml), lines (its report) }.
function linkStep(root, run, opts) {
  const tmp = copyWorkflows(root)
  try {
    const args = [...run.args, 'connect', '--root', tmp, '--catalog-repository', opts.catalog]
    if (opts.project) args.push('--project', opts.project)
    if (opts.notesUrl) args.push('--notes-url', opts.notesUrl)
    if (opts.note) args.push('--note', opts.note)
    let out
    try {
      out = execFileSync(run.command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 300000, shell: process.platform === 'win32' })
    } catch (e) {
      const why = String(e.stderr || e.message).trim().replaceAll(tmp, root)
      if (e.status === 2) throw new Error(`refused, nothing is written: changelog-action connect: ${why.replace(/^changelog-action: /, '')}`)
      throw new Error(`${run.label} connect could not run: ${why}${run.npx ? `\nwithout the network or before the tag v${run.version} exists, pass --action <checkout of ${ACTION}>` : ''}`)
    }
    const hub = readFileSync(join(tmp, HUB), 'utf8')
    return { hub, lines: out.trimEnd().split('\n').map((l) => l.replaceAll(tmp, root)) }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

const quote = (s) => (/^[A-Za-z0-9_./@%+=:,-]+$/.test(s) ? s : `'${s.replaceAll("'", `'\\''`)}'`)

// previewCommand is the command of preview with the inputs of the
// connection, and the checkout when connect ran on another directory.
export function previewCommand({ run, uses, v, path, project, notesUrl, note }) {
  const { ref, comment } = npxRef(uses, v)
  const head = run.npx ? `npx --yes github:${ACTION}#${ref}` : run.label
  const args = ['preview', '--tag', 'vX.Y.Z', ...previewArgs({ project, notesUrl, note })]
  if (resolve(path) !== process.cwd()) args.push('--root', quote(path))
  return `gh api repos/<owner>/<name> | ${head} ${args.join(' ')}${run.npx ? comment : ''}`
}

// previewArgs are the flags of preview for the inputs of the connection:
// --repository-file - for zero-network repository JSON on stdin, and the
// inputs that differ from the defaults.
export function previewArgs({ project, notesUrl, note }) {
  const args = ['--repository-file', '-']
  if (notesUrl) args.push('--notes-url', quote(notesUrl))
  if (project) args.push('--project', project)
  if (note && note !== DEFAULT_NOTE) args.push('--note', quote(note))
  return args
}

export function connect({ path = '.', catalog, notesUrl, project, note, action, dryRun = false, workflow = true } = {}) {
  if (catalog !== undefined && !REPOSITORY.test(catalog)) throw new Usage(`--catalog-repository ${catalog} is not owner/name`)
  if (!catalog) throw new Usage('--catalog-repository is required: owner/name of the changelog the other hubs link to')
  const same = (a, b) => a.toLowerCase() === b.toLowerCase()
  if (project && !NAME.test(project)) throw new Usage(`--project ${project} is not kebab-case`)
  const root = resolve(path)
  const v = version()
  const run = runner({ root, action, version: v })
  const lines = []
  if (run.version !== v) lines.push(`${ACTION} at ${action ?? root} is v${run.version}, this skill is of v${v}: the steps pin v${run.version}`)
  // the changelogs of the job: the rows of its list as it is, in their
  // order, and the one given at the end when it is missing, as the link
  // region keeps the other inputs; the one given is the changelog the other
  // hubs link to, wherever it stands
  const held = announcement(root)
  const rows = held?.kind === 'region' ? held.catalogs : []
  const catalogs = uniqueRepositories([...rows, catalog])
  const others = catalogs.filter((c) => !same(c, catalog))
  // without the workflows nothing is added: what they hold is told once
  // the link region is read
  if (workflow && held?.kind === 'region' && !rows.some((c) => same(c, catalog))) lines.push(`${held.file}: the job ${CHANNEL} gets the row of ${catalog}, the changelog the other hubs link to${others.length ? `; the rows of ${others.join(' and ')} stay: delete a row to stop announcing there` : ''}`)
  else if (workflow && held?.kind === 'region' && others.length) lines.push(`${held.file}: the job ${CHANNEL} announces in ${others.join(' and ')} too, by the rows of its list: delete a row to stop announcing there`)
  // a job of the project's own is left as it is: the block names it and the
  // changelogs it announces in
  if (held?.kind === 'own' && (held.catalogs.some((c) => !same(c, catalog)) || !held.catalogs.some((c) => same(c, catalog)))) {
    lines.push(`${held.file}: the job ${held.job} is the project's own and announces in ${held.catalogs.join(' and ') || 'a changelog it does not name'}: the skill does not change it; the block names that job and those changelogs`)
  }

  // 1. cd.hub.yml by the action's connect; its region gives the pin and the
  // inputs of the rest. Without the workflows, the region as it is
  let link = null
  let hub = null
  let linked = []
  const pre = []
  const crlf = workflow ? workflows(root).find((w) => w.file === HUB && w.raw.includes('\r')) : null
  if (crlf) {
    // the action's connect writes cd.hub.yml with LF only: a person converts it
    pre.push(`${HUB}:${crlf.raw.slice(0, crlf.raw.indexOf('\r')).split('\n').length}: a carriage return, and the action's connect writes ${HUB} with LF line ends only: the region hub:link:${CHANNEL} is not written and the file is left as it is; convert it to LF and run the skill again`)
    link = linkRegion(crlf.text)
    if (link && !link.uses) link = null
  } else if (workflow) {
    const r = linkStep(root, run, { catalog, project, notesUrl, note })
    hub = r.hub
    link = linkRegion(hub)
    if (!link?.uses) throw new Error(`changelog-action connect wrote no region hub:link:${CHANNEL} with a step into ${HUB}`)
    linked = r.lines
  } else {
    const text = workflows(root).find((w) => w.file === HUB)?.text
    link = text ? linkRegion(text) : null
    if (link && !link.uses) link = null
  }
  const uses = link?.uses ?? `${ACTION}@v${run.version} ${PIN_MARK}`
  // the changelog the other hubs link to: the one given, or without the
  // workflows the one the link region names, which the block describes
  const linkTo = !workflow && /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(link?.catalog ?? '') ? link.catalog : catalog
  if (!same(linkTo, catalog)) lines.push(`${HUB}: the other hubs link to ${linkTo}, not ${catalog}: connect without --no-workflow to link them to ${catalog}; until then the block names ${linkTo}, as ${HUB} does`)
  if (!workflow && held?.kind === 'region' && !held.catalogs.some((c) => same(c, linkTo))) lines.push(`${held.file}: the job ${CHANNEL} does not announce in ${linkTo}, the changelog the other hubs link to: connect without --no-workflow to add its row`)
  // without the workflows the link region is not written, so it keeps its
  // inputs and the block names those: a flag that says otherwise is told;
  // a note at its default says nothing else than a region without one
  const asIs = !workflow && Boolean(link)
  if (asIs) {
    for (const [flag, given, has] of [['--project', project, link.project], ['--notes-url', notesUrl, link.notesUrl], ['--note', note, link.note]]) {
      if (given && given !== (has || (flag === '--note' ? DEFAULT_NOTE : ''))) lines.push(`${HUB}: ${flag} ${given} is not taken with --no-workflow: the region hub:link:${CHANNEL} holds ${has || 'none'}, and the block names what it holds; connect without --no-workflow to change it`)
    }
  }
  const inputs = link ? { lines: link.inputs, project: asIs ? link.project : project || link.project, notesUrl: asIs ? link.notesUrl : notesUrl || link.notesUrl, note: asIs ? link.note : note || link.note } : { lines: [], project, notesUrl, note }

  // 2. the release workflow and CI, planned before anything is written
  const noteText = (inputs.note || DEFAULT_NOTE).replaceAll("'", "''")
  const templates = Object.fromEntries(Object.entries(readTemplates(join(HERE, '../templates'))).map(([f, t]) => [f, pinned(t, uses, v).replaceAll('<note>', () => noteText)]))
  // the text of cd.hub.yml is planned and checked with the rest
  const p = workflow ? plan(root, { templates, catalogs, catalog, inputs: inputs.lines, inputValues: { project: inputs.project, notesUrl: inputs.notesUrl, note: inputs.note, resetNote: note === DEFAULT_NOTE }, uses, hub, lint: linter() }) : null
  if (p?.refusals.length) throw new Error(`refused, nothing is written:\n${p.refusals.map((m) => `- ${m}`).join('\n')}`)
  const hubChanged = Boolean(p?.writes.has(HUB))
  if (!p?.dropped.has(HUB)) lines.push(...linked)
  // the job the block names: the one that announces after the plan; with
  // the announcement left to a person the block hub:changelog is not
  // written, as it would name a job that does not announce
  // without the workflows the block names the job as it is; a job of
  // pairs of steps keeps the block it has until the job is a matrix
  const pairs = !p && held?.kind === 'region' && held.pairs
  if (pairs) lines.push(`${held.file}: the job ${CHANNEL} is a pair of steps per changelog: connect without --no-workflow to make it the matrix; the block hub:${CHANNEL} stays as it is until then`)
  const announced = p ? p.announce : held?.manual || pairs ? null : held?.kind ? held : { kind: 'region', job: CHANNEL, catalogs }

  // 3. AGENTS.md
  const agents = join(root, 'AGENTS.md')
  const existed = existsSync(agents)
  const before = existed ? readFileSync(agents, 'utf8') : ''
  const list = (announced?.catalogs.length ? announced.catalogs : [linkTo]).map((c) => `\`${c}\``)
  const named = list.length === 1 ? `the changelog ${list[0]}` : `the changelogs ${list.slice(0, -1).join(', ')} and ${list.at(-1)}`
  const publisher = announced?.location === 'hub'
    ? `the job \`${announced.job}\` of \`${HUB}\`, which the release workflow calls after the release is published, writes one announcement of the tag in each and keeps the links of the other channels of the release in it`
    : `the job \`${announced?.job}\` of the release workflow writes one announcement of the tag in each after the release is published`
  const targets = announced?.kind === 'own'
    ? `The job \`${announced.job}\` is the project's own: the skill leaves it as it is and names the changelogs it announces in.`
    : `The job \`${CHANNEL}\` announces in every row of its list, \`strategy.matrix.include\`: add a row \`- { owner: <owner>, repo: <name> }\` to announce in one more changelog, delete its row to stop. Connect keeps the list and makes sure it holds \`${linkTo}\`, the changelog the other hubs link to: to stop announcing there, connect with another \`--catalog-repository\` first, then delete its row. Each row is a job of its own: a rerun of the failed jobs runs only the changelogs that failed again, and \`gh run rerun --job <job-id>\` one of them, its \`databaseId\` in \`gh run view <run-id> --json jobs\`.`
  const extra = previewArgs({ ...inputs }).map((a) => ` ${a}`).join('')
  const fillBlock = (l) => l.replaceAll('<catalogs>', () => named).replaceAll('<publisher>', () => publisher).replaceAll('<catalog>', () => linkTo).replaceAll('<targets>', () => targets).replaceAll('<job>', () => announced?.job).replaceAll('<preview-args>', () => extra)
  const ours = OURS.filter((b) => announced || b.channel !== CHANNEL).map((b) => ({ ...b, lines: b.lines.map((l) => pinned(fillBlock(l), uses, v)) }))
  const r = insert(before, ours)

  if (!dryRun) {
    if (r.changed) writeFileSync(agents, r.text)
    for (const [file, text] of p?.writes ?? []) {
      mkdirSync(dirname(join(root, file)), { recursive: true })
      writeFileSync(join(root, file), text)
    }
  }
  const dry = dryRun ? ' (dry run: not written)' : ''
  lines.push(r.changed ? `AGENTS.md: ${existed ? 'updated' : 'written'} with hub:presentation${announced ? ` and hub:${CHANNEL}` : ''}${dry}` : 'AGENTS.md: up to date')
  if (!announced && !pairs) lines.push(`AGENTS.md: the block hub:${CHANNEL} is neither written nor changed while the announcement is left to a person`)
  lines.push(...r.report)
  const kept = /# v([0-9]+\.[0-9]+\.[0-9]+)$/.exec(uses)?.[1]
  if (kept && kept !== run.version) lines.push(`the region hub:link:${CHANNEL} keeps the pin of ${ACTION} v${kept}, and the job, the check and the block take it: v${run.version} could not be resolved now; connect again with the network to pin v${run.version}`)
  if (kept && older(kept, GATE_SINCE) < 0) lines.push(`${ACTION} v${kept} reads only the earlier form of PUB_CHANGELOG, project name to id, and is refused by a gate of the form {"<repository id>": "owner/repo"}: connect again with the network to pin v${v} before the next release`)
  if (kept && older(kept, PREVIEW_SINCE) < 0) lines.push(`${ACTION} v${kept} has no zero-network preview with --repository-file: the block and the command below name preview by the tag v${v} until connect pins v${v}`)
  if (!link) lines.push(`${HUB} has no region hub:link:${CHANNEL} yet: the block names preview by the tag v${v}; connect without --no-workflow to write the region and pin the commit of the tag`)
  else if (uses.endsWith(PIN_MARK)) lines.push(`${ACTION} v${run.version} is pinned by its tag, marked ${PIN_MARK}: connect again with the network once the tag exists to pin its commit`)
  if (p) {
    lines.push(...p.report)
    const written = [...p.writes.keys()]
    lines.push(written.length ? `workflows: ${written.join(', ')}${dry}` : 'workflows: up to date')
  }

  // the changelogs the job announces in: after the plan, or without the
  // workflows the ones the job holds as it is
  const told = announced?.catalogs.length ? announced.catalogs : !p && held?.catalogs?.length ? held.catalogs : !p ? [linkTo] : catalogs
  const owners = [...new Set(told.map((c) => c.split('/')[0]))]
  lines.push(
    'For people:',
    `- the secrets OCTOLAB_RELEASER_CLIENT_ID and OCTOLAB_RELEASER_KEY, for the organization or the repository: the GitHub App installed on ${told.join(' and ')} with Contents: write and Variables: read;`,
    `- the admission of this repository, by its id, in PUB_CHANGELOG of the ${owners.join(' and ')} organization${owners.length > 1 ? 's' : ''}, {"<repository id>": "owner/repo"}, by an owner: one key per repository, whatever projects it announces, none when it is admitted already; the refusal of the first announcement prints the command;`,
    `- the name of the project in ownership.yml of each changelog: the first announcement claims a free name, a rerun rewrites a stale owner/repo label, and publish refuses a name held by another repository (set another --project, or a maintainer of the changelog moves the line);`,
    '- the repository description, website and README of hub:presentation, and the picture docs/public/thumb.png.',
    'Check now, and before every tag, with the note of the release written:',
    `  ${previewCommand({ run, uses, v, path, ...inputs })}`,
  )
  // without the workflows, what keeps the job from being told goes to a
  // person here; with them, the plan names it
  const manual = [...pre, ...(p?.manual ?? []), ...(!workflow && held?.manual ? held.manual : [])]
  if (manual.length) lines.push('Needs a person: the skill could not settle these for certain and left them as they are:', ...manual.map((m) => `- ${m}`))
  return { changed: r.changed || hubChanged || Boolean(p?.writes.size), lines, manual }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const opts = { path: '.', dryRun: false, workflow: true }
  const usage = 'usage: node connect.mjs --catalog-repository OWNER/NAME [--notes-url URL] [--project NAME] [--note PATH] [--repo DIR] [--action DIR] [--dry-run] [--no-workflow]'
  const VALUES = { '--repo': 'path', '--catalog-repository': 'catalog', '--notes-url': 'notesUrl', '--project': 'project', '--note': 'note', '--action': 'action' }
  for (let i = 0; i < args.length; i++) {
    if (VALUES[args[i]] && args[i + 1] !== undefined) opts[VALUES[args[i]]] = args[++i]
    else if (args[i] === '--dry-run') opts.dryRun = true
    else if (args[i] === '--no-workflow') opts.workflow = false
    else {
      console.error(`unexpected ${args[i]}\n${usage}`)
      process.exit(2)
    }
  }
  try {
    const r = connect(opts)
    console.log(r.lines.join('\n'))
    // 3: written what could be written, and a person has to wire the rest
    if (r.manual.length) process.exit(3)
  } catch (err) {
    console.error(err.message)
    if (err instanceof Usage) console.error(usage)
    process.exit(err instanceof Usage ? 2 : 1)
  }
}
