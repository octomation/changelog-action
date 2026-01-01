// changelog-action connect: the region of the changelog in the publisher's
// .github/workflows/cd.hub.yml, the step that gives the other channels of the
// release the link of the changelog (command link), #ChangelogRef. The hub
// actions' skills write the file and their own regions; this writes only
//
//       # hub:link:changelog v1
//       - name: Link changelog
//         …
//       # /hub:link:changelog
//
// between "# hub:links begin" and "# hub:links end", after the region of the
// channel before it in the alphabet, else right after the begin marker. A
// project may announce either through # hub:publish:changelog v1 in cd.hub.yml
// or through # hub:announce:changelog v1 in the release workflow. A region of
// the same version and text is left alone, a changed or older one is replaced
// whole, a newer one is left with a note. Text outside the region is never
// touched. Without cd.hub.yml it writes the skeleton of cd.hub.yml with the
// region, as a hub action's skill would.
// The step pins the action by the commit of the tag of this version, read
// with git ls-remote at every run, as the hub actions' skills pin theirs.
// The changelog repository of the link is named by whoever connects: the
// region keeps it, and connect never guesses it.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { UsageError } from './errors.mjs'
import { NAME, plainURL } from './record.mjs'

export const CHANNEL = 'changelog'
export const REGION_VERSION = 1
export const WORKFLOW = '.github/workflows/cd.hub.yml'
export const DEFAULT_NOTE = 'docs/content/changelog/{tag}.md'
const ACTION = 'octomation/changelog-action'
const INDENT = '      '

// SKELETON is the canonical text of cd.hub.yml, version 1, verbatim: the
// cd.hub.yml template of the hub actions' skills, the same bytes.
export const SKELETON = `# hub:cd.hub v1 — the hub actions' skills manage the hub: blocks; edit outside them freely
name: Hubs
on:
  workflow_call:
    inputs:
      tag:
        type: string
        required: true
  workflow_dispatch:
    inputs:
      tag:
        description: The released tag to publish again; empty means the latest stable vX.Y.Z
        type: string
        default: ''
permissions:
  contents: read
jobs:
  tag:
    name: Tag
    runs-on: ubuntu-24.04
    outputs:
      tag: \${{ steps.tag.outputs.tag }}
    steps:
      - id: tag
        env:
          GH_TOKEN: \${{ github.token }}
          TAG: \${{ inputs.tag }}
        run: |
          if [ -z "$TAG" ]; then
            TAG=$(gh api "repos/$GITHUB_REPOSITORY/releases" --paginate \\
              --jq '.[] | select(.draft | not) | select(.prerelease | not) | .tag_name' \\
              | grep -E '^v[0-9]+\\.[0-9]+\\.[0-9]+$' | sort -V | tail -n 1)
          fi
          [ -n "$TAG" ] || { echo "::error::no stable vX.Y.Z release"; exit 1; }
          echo "tag=$TAG" >> "$GITHUB_OUTPUT"
  links:
    name: Links
    needs: tag
    runs-on: ubuntu-24.04
    outputs:
      links: \${{ steps.merge.outputs.links }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: \${{ needs.tag.outputs.tag }}
          persist-credentials: false
      # hub:links begin
      # hub:links end
      - name: Merge the links
        id: merge
        run: |
          shopt -s nullglob
          files=(.hub-links/*.json)
          links='[]'
          if ((\${#files[@]})); then links="$(jq -c -s '.' "\${files[@]}")"; fi
          echo "links=\${links}" >> "\${GITHUB_OUTPUT}"
  # hub:publish begin
  # hub:publish end
`

// MERGE is the step of the job links that collects the files of the channels
// into one JSON array, the input links of every publication: no file is [],
// a broken file fails the step. The same text in every action of the line;
// its lines without the indent of the step.
export const MERGE = [
  '- name: Merge the links',
  '  id: merge',
  '  run: |',
  '    shopt -s nullglob',
  '    files=(.hub-links/*.json)',
  "    links='[]'",
  '    if ((${#files[@]})); then links="$(jq -c -s \'.\' "${files[@]}")"; fi',
  '    echo "links=${links}" >> "${GITHUB_OUTPUT}"',
]

// PREVIOUS_MERGE is the step of the earlier skeleton, also marked
// hub:cd.hub v1: it collects an object by channel name, which publish now
// refuses. connect replaces it with MERGE.
export const PREVIOUS_MERGE = [
  '- id: merge',
  '  name: Merge the links',
  '  run: |',
  '    mkdir -p .hub-links',
  `    links=$(jq -cn 'reduce inputs as $l ({}; . + {(input_filename | split("/")[-1] | rtrimstr(".json")): $l})' .hub-links/*.json 2>/dev/null || echo '{}')`,
  '    echo "links=$links" >> "$GITHUB_OUTPUT"',
]

const indentOf = (line) => line.search(/\S/)

// jobs lists the jobs of a workflow: { name, from, to } with line indexes,
// to exclusive.
// A comment or a blank line belongs to no job; a key may carry a comment.
const quiet = (line) => !line.trim() || /^\s*#/.test(line)
const JOBS = /^jobs:\s*(#.*)?$/
const JOB = /^ {2}([A-Za-z0-9_-]+):\s*(#.*)?$/

function jobs(lines) {
  const start = lines.findIndex((l) => JOBS.test(l))
  if (start < 0) return []
  const list = []
  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i]
    if (quiet(l)) continue
    if (indentOf(l) === 0) {
      end = i
      break
    }
    const m = JOB.exec(l)
    if (m) {
      if (list.length) list.at(-1).to = i
      list.push({ name: m[1], from: i, to: lines.length })
    }
  }
  if (list.length) list.at(-1).to = end
  return list
}

// jobsLine is the line of jobs:, counted from 1, or null.
const jobsLine = (lines) => {
  const i = lines.findIndex((l) => JOBS.test(l))
  return i < 0 ? null : i + 1
}

// mergeStep finds the step that collects the links in the job links:
// { from, to, depth, text } (to exclusive, text without the indent of the
// step), or { error } naming the line.
export function mergeStep(lines) {
  const job = jobs(lines).find((j) => j.name === 'links')
  if (!job) {
    const at = jobsLine(lines)
    return { error: at ? `line ${at}: jobs has no job links` : 'no jobs: and no job links' }
  }
  for (let i = job.from + 1; i < job.to; i++) {
    if (!/^\s*(- )?(id:\s*merge|name:\s*Merge the links)\s*$/.test(lines[i])) continue
    let dash = i
    while (dash > job.from && !/^\s*- /.test(lines[dash])) dash--
    if (dash === job.from) return { error: `line ${i + 1}: the step that collects the links is not a step` }
    const depth = indentOf(lines[dash])
    let end = dash + 1
    while (end < job.to && (quiet(lines[end]) || indentOf(lines[end]) > depth)) end++
    while (end > dash + 1 && quiet(lines[end - 1])) end--
    return { from: dash, to: end, depth, text: lines.slice(dash, end).map((l) => l.slice(depth)) }
  }
  return { error: `line ${job.from + 1}: the job links has no step Merge the links (id merge)` }
}

// fixMerge brings the step that collects the links to MERGE in place:
// { changed, before?, after? }, or a UsageError for a step of another form.
export function fixMerge(lines) {
  const step = mergeStep(lines)
  if (step.error) throw new UsageError(`${WORKFLOW}: ${step.error}; nothing was changed`)
  const same = (a, b) => a.length === b.length && a.every((l, i) => l === b[i])
  if (same(step.text, MERGE)) return { changed: false }
  if (!same(step.text, PREVIOUS_MERGE)) {
    throw new UsageError(`${WORKFLOW}: line ${step.from + 1}: the step Merge the links is not one connect knows; make it the step of the skeleton, which collects the links into one JSON array. Nothing was changed`)
  }
  const pad = ' '.repeat(step.depth)
  const after = MERGE.map((l) => pad + l)
  const before = lines.splice(step.from, step.to - step.from, ...after)
  return { changed: true, before, after }
}

const MERGED = 'the step Merge the links of the job links replaced: it collects the links into one JSON array, which publish takes'

// RESERVED are the names a changelog channel cannot take: the jobs of the
// skeleton and the other types of the line.
export const RESERVED = ['tag', 'links', 'install', 'brew', 'vanity', 'skills']

const OPEN = /^\s*# hub:link:([a-z0-9-]+) v(\d+)\s*$/
const CLOSE = /^\s*# \/hub:link:([a-z0-9-]+)\s*$/
const BEGIN = /^\s*# hub:links begin\s*$/
const END = /^\s*# hub:links end\s*$/

// scalar writes a value of the step: plain when YAML reads it back as the
// same string, else in single quotes. A value with a slash is never null, a
// boolean, a number or a date, and every notes-url and note path has one.
export const scalar = (v) =>
  v.includes('/') && /^[A-Za-z0-9._/][A-Za-z0-9._/{}:?=&%+,;~@!$()*#-]*$/.test(v) && !/: |:$| #/.test(v) ? v : `'${v.replaceAll("'", "''")}'`

// region is the text of the region, one line per item, without a final newline.
export function region({ channel = CHANNEL, uses, catalog, project, notesUrl, note }) {
  return [
    `${INDENT}# hub:link:${channel} v${REGION_VERSION}`,
    `${INDENT}- name: Link ${channel}`,
    `${INDENT}  continue-on-error: true`,
    `${INDENT}  uses: ${uses}`,
    `${INDENT}  with:`,
    `${INDENT}    command: link`,
    `${INDENT}    tag: \${{ needs.tag.outputs.tag }}`,
    `${INDENT}    catalog-repository: ${scalar(catalog)}`,
    `${INDENT}    link-file: .hub-links/${channel}.json`,
    ...(project ? [`${INDENT}    project: ${scalar(project)}`] : []),
    ...(notesUrl ? [`${INDENT}    notes-url: ${scalar(notesUrl)}`] : []),
    ...(note && note !== DEFAULT_NOTE ? [`${INDENT}    note: ${scalar(note)}`] : []),
    `${INDENT}# /hub:link:${channel}`,
  ]
}

// usesOf is the reference of the action and a note, { uses, note }: ./ in
// the action's own repository; the commit given by --pin; else the commit of
// the tag of this version, resolved now; else, without the network or the
// tag, a commit the region pins already, kept; else the tag itself, marked,
// until a run with the network pins its commit.
export function usesOf({ self, pin, version, kept, resolve = tagCommit }) {
  if (self) return { uses: './', note: null }
  const tag = `v${version}`
  if (pin) return { uses: `${ACTION}@${pin} # ${tag}`, note: null }
  const r = resolve(tag)
  if (r.sha) return { uses: `${ACTION}@${r.sha} # ${tag}`, note: null }
  if (kept) return { uses: kept, note: `${ACTION} ${tag} could not be resolved to a commit (${r.why}); the commit the region pins is kept: ${kept.replace(`${ACTION}@`, '')}` }
  return { uses: `${ACTION}@${tag} # pin: sha after release`, note: `${ACTION} ${tag} could not be resolved to a commit (${r.why}); the step takes the tag for now: run connect again with the network to pin its commit` }
}

// REMOTE: where the tags of the action are read; CHANGELOG_ACTION_PIN_REMOTE
// names another repository.
export const REMOTE = 'https://github.com/octomation/changelog-action.git'

// tagCommit reads the commit of a tag with git ls-remote, a read: an
// annotated tag is peeled to its commit (the line ^{}), never the tag object;
// a lightweight tag is the commit itself. { sha } or { sha: null, why }.
export function tagCommit(tag, { remote = process.env.CHANGELOG_ACTION_PIN_REMOTE || REMOTE } = {}) {
  // a remote that reads as an option would be one (--upload-pack=…)
  if (String(remote).startsWith('-')) return { sha: null, why: `${remote}: not a repository` }
  let out
  try {
    out = execFileSync('git', ['-c', 'protocol.ext.allow=never', 'ls-remote', '--tags', remote, `refs/tags/${tag}`, `refs/tags/${tag}^{}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 30000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
  } catch (e) {
    const why = String(e.stderr || e.message || '').trim().split('\n').filter(Boolean).pop() || 'failed'
    return { sha: null, why: `git ls-remote ${remote}: ${why}` }
  }
  const refs = new Map(out.split('\n').filter(Boolean).map((l) => l.split('\t').reverse()))
  const sha = refs.get(`refs/tags/${tag}^{}`) ?? refs.get(`refs/tags/${tag}`)
  if (!sha) return { sha: null, why: `no tag ${tag} in ${remote}` }
  if (!/^[0-9a-f]{40}$/.test(sha)) return { sha: null, why: `git ls-remote ${remote}: ${tag} is ${sha}, not a commit` }
  return { sha }
}

const unquote = (v) => {
  const s = v.trim()
  if (/^'.*'$/.test(s)) return s.slice(1, -1).replaceAll("''", "'")
  return /^".*"$/.test(s) ? s.slice(1, -1) : s
}

// stepInputs reads catalog-repository, project, notes-url and note of every
// step that uses the action in the lines given: a step is its "- " line and
// the lines indented deeper.
export function stepInputs(lines, isAction) {
  const found = []
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*(- )?uses:\s*(\S+)/.exec(lines[i])
    if (!m || !isAction(m[2])) continue
    let dash = i
    while (dash >= 0 && !/^\s*- /.test(lines[dash])) dash--
    if (dash < 0) continue
    const depth = lines[dash].search(/\S/)
    let end = dash + 1
    while (end < lines.length && (!lines[end].trim() || lines[end].search(/\S/) > depth)) end++
    const step = {}
    for (const l of lines.slice(dash, end)) {
      const kv = /^\s+(catalog-repository|project|notes-url|note):\s*(.+?)\s*$/.exec(l)
      if (kv) step[kv[1]] = unquote(kv[2])
    }
    found.push(step)
  }
  return found
}

// regions finds the link regions between the markers: { begin, end, list }
// with list of { channel, version, from, to } (line indexes, to inclusive),
// or { error }.
export function regions(lines) {
  const begins = lines.flatMap((l, i) => (BEGIN.test(l) ? [i] : []))
  const ends = lines.flatMap((l, i) => (END.test(l) ? [i] : []))
  if (begins.length !== 1 || ends.length !== 1 || ends[0] < begins[0]) return { error: 'the markers "# hub:links begin" and "# hub:links end" are not one pair' }
  const [begin, end] = [begins[0], ends[0]]
  const list = []
  let open = null
  for (let i = begin + 1; i < end; i++) {
    const o = OPEN.exec(lines[i])
    const c = CLOSE.exec(lines[i])
    if (o) {
      if (open) return { error: `the region hub:link:${open.channel} is not closed` }
      open = { channel: o[1], version: Number(o[2]), from: i }
    } else if (c) {
      if (!open || open.channel !== c[1]) return { error: `the marker /hub:link:${c[1]} closes no region` }
      list.push({ ...open, to: i })
      open = null
    }
  }
  if (open) return { error: `the region hub:link:${open.channel} is not closed` }
  const seen = new Set()
  for (const r of list) {
    if (seen.has(r.channel)) return { error: `the region hub:link:${r.channel} is there twice` }
    seen.add(r.channel)
  }
  return { begin, end, list }
}

// diff is a plain listing of the lines that go and the lines that come.
const diff = (before, after) => [...before.map((l) => `- ${l}`), ...after.map((l) => `+ ${l}`)].join('\n')

// publishRegion finds a single well-formed `# hub:publish:<channel> vN` …
// `# /hub:publish:<channel>` pair in lines: { from, to }, or null.
function publishRegion(lines, channel) {
  const openRe = new RegExp(`^\\s*# hub:publish:${channel} v(\\d+)\\s*$`)
  const closeRe = new RegExp(`^\\s*# \\/hub:publish:${channel}\\s*$`)
  const opens = lines.flatMap((l, i) => (openRe.test(l) ? [i] : []))
  const closes = lines.flatMap((l, i) => (closeRe.test(l) ? [i] : []))
  if (opens.length !== 1 || closes.length !== 1 || closes[0] < opens[0]) return null
  return { from: opens[0], to: closes[0] }
}

// connect writes the region into root/.github/workflows/cd.hub.yml and
// returns { status, message, diff?, note? }: status is created (from the
// skeleton), added, updated, unchanged or newer; note, when the step could
// not be pinned by the commit of this version's tag. The step of the job
// links that collects the links is brought to MERGE on the way, and the
// message says so. opts: root, channel, catalog, project, notesUrl, note,
// pin, version, resolve (tagCommit by default).
export function connect(opts) {
  const root = opts.root || '.'
  const file = join(root, WORKFLOW)
  const channel = opts.channel || CHANNEL
  if (!NAME.test(channel)) throw new UsageError(`--channel ${channel} is not a name in kebab-case; nothing was changed`)
  if (opts.pin && !/^[0-9a-f]{40}$/.test(opts.pin)) throw new UsageError(`--pin ${opts.pin} is not a commit id of 40 hex digits`)
  const created = !existsSync(file)
  const text = created ? SKELETON : readFileSync(file, 'utf8')
  if (text.includes('\r')) throw new UsageError(`${WORKFLOW} holds carriage returns; nothing was changed`)
  const lines = text.split('\n')
  const pub = publishRegion(lines, channel)
  if (RESERVED.includes(channel) || jobs(lines).some((j) => j.name === channel && !(pub && j.from > pub.from && j.from < pub.to))) {
    throw new UsageError(`--channel ${channel} is the name of a job of the workflow or of another type of the line; choose another name. Nothing was changed`)
  }
  // the step that collects the links first, so that a refusal names the
  // line of the file as it is
  const merged = fixMerge(lines)
  const found = regions(lines)
  if (found.error) throw new UsageError(`${WORKFLOW}: ${found.error}; nothing was changed`)
  const mine = found.list.find((r) => r.channel === channel)
  if (mine && mine.version > REGION_VERSION) {
    const message = `${WORKFLOW}: the region hub:link:${channel} v${mine.version} is newer than this version writes (v${REGION_VERSION}); left as it is`
    if (!merged.changed) return { status: 'newer', message }
    writeFileSync(file, lines.join('\n'))
    return { status: 'newer', message: `${message}; ${MERGED}`, diff: diff(merged.before, merged.after) }
  }

  // the inputs: given, else the region's own, else the release workflow's
  // announcement step, else the default note. The changelog repository is
  // given or the region's own, never taken from elsewhere: a workflow may
  // announce into several
  const self = isSelf(root)
  const isAction = (ref) => ref.startsWith(`${ACTION}@`) || (self && ref === './')
  const old = mine ? lines.slice(mine.from, mine.to + 1) : []
  const pubLines = pub ? lines.slice(pub.from, pub.to + 1) : []
  const ownStep = mine ? stepInputs(old, isAction)[0] || {} : {}
  const elsewhere = [...workflowInputs(root, isAction), ...stepInputs(pubLines, isAction)]
  const pick = (key, given, { guess = true } = {}) => {
    if (given) return given
    if (ownStep[key]) return ownStep[key]
    if (!guess) return ''
    const values = [...new Set(elsewhere.map((s) => s[key]).filter(Boolean))]
    if (values.length > 1) throw new UsageError(`the workflows use changelog-action with ${values.length} different ${key} values; pass --${key} to choose; nothing was changed`)
    return values[0] || ''
  }
  const catalog = pick('catalog-repository', opts.catalog, { guess: false })
  if (!catalog) throw new UsageError('no changelog repository: pass --catalog-repository <owner/repo>, the changelog repository the release is announced in. Nothing was changed')
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(catalog)) throw new UsageError(`--catalog-repository ${catalog} is not owner/repo; nothing was changed`)
  const project = pick('project', opts.project)
  if (project && !NAME.test(project)) throw new UsageError(`project ${project} is not kebab-case; nothing was changed`)
  const notesUrl = pick('notes-url', opts.notesUrl)
  if (notesUrl && (notesUrl.includes('${{') || !plainURL(notesUrl.replaceAll('{tag}', 'v0.0.0')))) throw new UsageError(`notes-url ${notesUrl} is not a plain https URL with a host; nothing was changed`)
  const note = pick('note', opts.note) || DEFAULT_NOTE
  if (note.includes('${{') || !/^[A-Za-z0-9._/{}-]+$/.test(note)) throw new UsageError(`note ${note} is not a plain path; nothing was changed`)
  // Recognize any immutable 40-char commit SHA pin of the action, bare or with
  // any trailing comment (e.g. `# vX.Y.Z` or `# pinned`), so offline connect
  // never downgrades an immutable commit pin to a tag.
  const shaUses = /^\s*(?:-\s+)?uses:\s*(?:['"])?(octomation\/changelog-action@[0-9a-f]{40})(?:['"])?(\s+#.*)?\s*$/i
  const kept = [...old, ...pubLines]
    .map((l) => {
      const m = shaUses.exec(l)
      return m ? `${m[1]}${(m[2] ?? '').trimEnd()}` : null
    })
    .find(Boolean)
  const uses = usesOf({ self, pin: opts.pin, version: opts.version, kept, resolve: opts.resolve })
  const want = region({ channel, uses: uses.uses, catalog, project, notesUrl, note })
  const noted = uses.note ? { note: uses.note } : {}

  let status
  let message
  let changes
  if (mine && mine.version === REGION_VERSION && old.join('\n') === want.join('\n')) {
    status = 'unchanged'
    message = `${WORKFLOW}: the region hub:link:${channel} v${REGION_VERSION} is up to date`
    changes = []
  } else if (mine) {
    lines.splice(mine.from, old.length, ...want)
    status = 'updated'
    message = `${WORKFLOW}: the region hub:link:${channel} replaced with v${REGION_VERSION}`
    changes = [diff(old, want)]
  } else {
    const before = found.list.filter((r) => r.channel < channel).at(-1)
    lines.splice(before ? before.to + 1 : found.begin + 1, 0, ...want)
    status = created ? 'created' : 'added'
    message = created
      ? `${WORKFLOW}: created from the skeleton hub:cd.hub v1 with the region hub:link:${channel} v${REGION_VERSION}; the job hub of the release workflow, which calls it, and the jobs that publish come with the skills of the hub actions`
      : `${WORKFLOW}: the region hub:link:${channel} v${REGION_VERSION} added`
    changes = [diff([], want)]
  }
  if (merged.changed) {
    if (status === 'unchanged') {
      status = 'updated'
      message = `${WORKFLOW}: the region hub:link:${channel} v${REGION_VERSION} is up to date`
    }
    message += `; ${MERGED}`
    changes.push(diff(merged.before, merged.after))
  }
  if (status === 'unchanged') return { status, message, ...noted }
  if (created) mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, lines.join('\n'))
  return { status, message, diff: changes.join('\n'), ...noted }
}

// isSelf tells whether root is the action's own repository: its action.yml
// is the changelog announcement.
function isSelf(root) {
  try {
    return /^name:\s*Changelog announcement\s*$/m.test(readFileSync(join(root, 'action.yml'), 'utf8')) && existsSync(join(root, 'scripts/link.mjs'))
  } catch {
    return false
  }
}

// workflowInputs reads the inputs of every changelog-action step in the
// workflows of root, cd.hub.yml aside.
function workflowInputs(root, isAction) {
  const dir = join(root, '.github/workflows')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f) && `.github/workflows/${f}` !== WORKFLOW)
    .sort()
    .flatMap((f) => stepInputs(readFileSync(join(dir, f), 'utf8').split('\n'), isAction))
}
