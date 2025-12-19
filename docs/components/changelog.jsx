'use client'

// The illustrations of the landing page (content/index.mdx). They show a
// sample run of tact-app/reminders v0.1.1, the announcement of README.md: the
// commit hashes are made up; the checks, the decisions, the messages, the
// commit and the record are the action's own (scripts/publish.mjs,
// scripts/gate.mjs, scripts/note.mjs and scripts/record.mjs). The changelog
// repository is acme/changelog, a placeholder.
import { useState } from 'react'

/* ——— A command with a copy button ——— */

export function Command({ children, label, prompt = '$' }) {
  const [state, setState] = useState('')
  const copy = async () => {
    try { await navigator.clipboard.writeText(children); setState('Copied') }
    catch { setState('Select and copy') }
    setTimeout(() => setState(''), 2000)
  }
  return (
    <div className="cl-command">
      <code tabIndex={0}>{prompt && <span aria-hidden="true">{prompt} </span>}{children}</code>
      <button type="button" onClick={copy}>{state || 'Copy'}<span className="cl-sr-only"> {label}</span></button>
      <span className="cl-sr-only" role="status">{state}</span>
    </div>
  )
}

/* ——— The hero: one release, from the tag to the record ——— */

// In the order the action checks them (scripts/publish.mjs).
const CHECKS = [
  ['v0.1.1', 'a stable tag, annotated, signed and verified'],
  ['release', 'published on GitHub, not a draft or a prerelease'],
  ['v0.1.1.md', 'the slogan from the heading, the description'],
  ['thumb.png', 'the picture: a PNG of 2400×1260, at most 2 MiB'],
  ['📅', 'the card from the description on GitHub'],
  ['#ChangelogVersion', 'cue vet of the announcement'],
  ['hugs.json', 'acme/changelog takes contract 1'],
  ['PUB_CHANGELOG', 'acme/changelog admits tact-app/reminders'],
]

const DIR = 'history/reminders'
const STEM = '2026-12-03-v0.1.1'

// Every element of the stage enters at its own beat (--d), in CSS: the page
// works without script, and reduced motion shows the finished run at once.
// Replay mounts the stage again, which restarts the animations.
export function ReleaseStage() {
  const [run, setRun] = useState(0)
  return (
    <figure className="cl-stage" aria-label="A sample release: the project publishes v0.1.1, the changelog job checks it and commits its record to the changelog repository">
      <div className="cl-stage-grid" key={run}>
        <section className="cl-pane">
          <header><span className="cl-dots" aria-hidden="true"><i /><i /><i /></span><span>tact-app/reminders</span></header>
          <div className="cl-term">
            <p className="cl-beat" style={{ '--d': 0 }}><b>$</b> git push origin v0.1.1</p>
            <p className="cl-beat cl-term-out" style={{ '--d': 0.6 }}>* [new tag] v0.1.1 -&gt; v0.1.1</p>
          </div>
          <div className="cl-job is-done cl-beat" style={{ '--d': 1.2 }}>
            <span className="cl-job-dot" aria-hidden="true" />
            <span><b>release</b></span>
            <small>a published, stable GitHub release of v0.1.1</small>
          </div>
          <div className="cl-job cl-beat" style={{ '--d': 2 }}>
            <span className="cl-job-dot" aria-hidden="true" />
            <span><b>changelog</b> · Announcing the release</span>
            <small>uses: octomation/changelog-action@v0.4.0</small>
          </div>
        </section>

        <section className="cl-pane is-action">
          <header><span className="cl-glyph" aria-hidden="true">📣</span><span>changelog-action</span></header>
          <ol className="cl-checks">
            {CHECKS.map(([key, text], i) => (
              <li key={key} className="cl-beat" style={{ '--d': 2.8 + i * 0.5 }}>
                <span className="cl-tick" aria-hidden="true">✓</span>
                <code>{key}</code><span>{text}</span>
              </li>
            ))}
          </ol>
          <p className="cl-decision cl-beat" style={{ '--d': 6.5 }}>decision: <b>publish</b></p>
        </section>

        <section className="cl-pane">
          <header><span className="cl-dots" aria-hidden="true"><i /><i /><i /></span><span>acme/changelog · main</span></header>
          <div className="cl-commit cl-beat" style={{ '--d': 7.2 }}>
            <p><b>chore(changelog): announce reminders v0.1.1</b><span className="cl-verified">Verified</span></p>
            <small>Deadline windows for you and your agents · 3f9c2e1</small>
          </div>
          <div className="cl-diff cl-beat" style={{ '--d': 7.8 }}>
            <p className="cl-diff-file">{DIR}/</p>
            <p className="is-add">+ {STEM}.json</p>
            <p className="is-add">+ {STEM}.png</p>
          </div>
          <p className="cl-tag cl-beat" style={{ '--d': 8.4 }}><span aria-hidden="true">→</span> the feed of the changelog repository</p>
        </section>
      </div>

      <div className="cl-goget">
        <p className="cl-beat" key={`up-${run}`} style={{ '--d': 9.2 }}><b>Written-by:</b> octomation/changelog-action@v0.4.0</p>
        <p className="cl-beat cl-term-out" key={`done-${run}`} style={{ '--d': 9.8 }}>decision=publish changed=true</p>
        <button type="button" className="cl-replay" onClick={() => setRun(run + 1)}>Run it again <span aria-hidden="true">↻</span></button>
      </div>
      <figcaption>A sample run of tact-app/reminders v0.1.1 into a changelog repository acme/changelog: the commit hash is made up; the checks, the commit and the record are what the action does.</figcaption>
    </figure>
  )
}

/* ——— The job, shortened ——— */

const k = (s) => <span className="k">{s}</span>
const s = (x) => <span className="s">{x}</span>
const c = (x) => <span className="c">{x}</span>

export function JobFigure() {
  return (
    <figure className="cl-tile" aria-label="The changelog job of a release workflow, shortened">
      <pre className="cl-yaml" tabIndex={0}>
        {k('changelog')}:{'\n'}
        {'  '}{k('name')}: Announcing the release{'\n'}
        {'  '}{k('needs')}: [ release ]{'\n'}
        {'  '}{k('permissions')}: {'{'} {k('contents')}: read {'}'}{'\n'}
        {'  '}{k('steps')}:{'\n'}
        {'    '}- {k('id')}: changelog {c('# the App, for the changelog repository')}{'\n'}
        {'      '}{k('uses')}: {s('actions/create-github-app-token@v3.4.0')}{'\n'}
        <span className="hl">{'    '}- {k('uses')}: {s('octomation/changelog-action@v0.4.0')}</span>{'\n'}
        <span className="hl">{'      '}{k('with')}:</span>{'\n'}
        <span className="hl">{'        '}{k('token')}: {'${{ steps.changelog.outputs.token }}'}</span>{'\n'}
        <span className="hl">{'        '}{k('catalog-repository')}: acme/changelog</span>{'\n'}
        <span className="hl">{'        '}{k('source-tag')}: {'${{ inputs.tag || github.ref_name }}'}</span>{'\n'}
        <span className="hl">{'        '}{k('notes-url')}: {s('https://<project site>/changelog/{tag}/')}</span>
      </pre>
    </figure>
  )
}

/* ——— The gate: the changelog repository admits a repository ——— */

export function GateFigure() {
  return (
    <div className="cl-decide">
      <div className="cl-decide-run">
        <p className="cl-decide-state">acme › Settings › Variables › <b>PUB_CHANGELOG</b> = {'{"123456789": "acme/site"}'}, shared with acme/changelog alone. A new repository, acme/tool, is not in it.</p>
        <div className="cl-annotation is-fail">
          <b>✕ Announcing the release</b>
          <code>{'::error::acme/changelog does not admit acme/tool (repository 987654321). The owner admits it: id="$(gh api repos/acme/tool -q .id)" && v="$(gh variable get PUB_CHANGELOG --org acme)" && v="$(printf \'%s\' "$v" | jq -ce --arg id "$id" --arg r acme/tool \'if type == "object" and (keys | all(test("^[1-9][0-9]*$"))) and all(.[]; type == "string") then . + {($id): $r} else error("PUB_CHANGELOG is not of the form {\\"<repository id>\\": \\"owner/repo\\"}, the earlier form perhaps; rewrite it first") end\')" && gh api -X PATCH orgs/acme/actions/variables/PUB_CHANGELOG -f value="$v" && gh variable get PUB_CHANGELOG --org acme | jq -e --arg id "$id" \'.[$id] != null\'. Then run the job again.'}</code>
        </div>
        <div className="cl-annotation is-log"><code>$ gh run rerun 1234567890 --failed</code></div>
        <p className="cl-decide-result">Nothing was written. The owner runs the printed command once, with their own gh; it adds the pair of the id and acme/tool and reads the variable back to see the key survived. The rerun announces the release.</p>
      </div>
    </div>
  )
}

/* ——— The decision: what the changelog repository holds ——— */

const PATH = `${DIR}/${STEM}.json`

const CASES = [
  {
    id: 'new', label: 'No announcement yet', state: `${DIR}/ holds no announcement of v0.1.1, on any day.`,
    decision: 'publish', changed: true, tone: 'ok', path: PATH,
    logs: [['log', `published ${PATH} in 3f9c2e1a8b7d6c5e4f3a2b1c0d9e8f7a6b5c4d3e`]],
    result: `One commit on main with ${STEM}.json and ${STEM}.png, signed by GitHub.`,
  },
  {
    id: 'same', label: 'The same announcement', state: `${PATH} is the announcement this run builds, byte for byte.`,
    decision: 'unchanged', changed: false, tone: 'ok', path: PATH,
    logs: [['note', '::notice::acme/changelog already announces reminders v0.1.1']],
    result: 'Nothing to write: a rerun of a finished job is safe, and commit is the head of main.',
  },
  {
    id: 'edited', label: 'Edited by hand', state: `The owner edited the description in ${PATH}.`,
    decision: 'unchanged', changed: false, tone: 'note', path: PATH,
    logs: [
      ['warn', `::warning::${PATH} differs from this run's announcement; it stays as it is`],
      ['note', '::notice::acme/changelog already announces reminders v0.1.1'],
    ],
    result: 'The edit stays. The run warns and ends green.',
  },
  {
    id: 'frozen', label: 'Another commit', state: `${PATH} names another sha for v0.1.1.`,
    decision: 'failure', tone: 'fail',
    logs: [['fail', `::error::acme/changelog already announces reminders v0.1.1 in ${PATH}, from another release; the announcement is frozen, the owner edits it by hand`]],
    result: 'The job fails: an announcement of the tag from another commit or repository is frozen.',
  },
  {
    id: 'pre', label: 'A prerelease', state: 'The tag is v0.2.0-rc.1.', tag: 'v0.2.0-rc.1',
    decision: 'skip', changed: false, tone: 'note', path: '',
    logs: [['note', '::notice::v0.2.0-rc.1 is a prerelease: only stable releases are announced']],
    result: 'Nothing is read and nothing is written; the job ends green.',
  },
]

export function DecisionDemo() {
  const [id, setId] = useState('new')
  const x = CASES.find(y => y.id === id)
  return (
    <div className="cl-decide">
      <div className="cl-decide-cases" role="group" aria-label="What the changelog repository holds">
        {CASES.map(y => (
          <button key={y.id} type="button" aria-pressed={y.id === id} onClick={() => setId(y.id)} className={`is-${y.tone}`}>
            <i aria-hidden="true" />{y.label}
          </button>
        ))}
      </div>
      <div className="cl-decide-run" aria-live="polite">
        <p className="cl-decide-state">{x.state}</p>
        {x.decision === 'failure' ? (
          <div className="cl-annotation is-fail"><b>✕ Announcing the release</b><code>{x.logs[0][1]}</code></div>
        ) : (
          <>
            {x.logs.map(([tone, line]) => <div key={line} className={`cl-annotation is-${tone}`}><code>{line}</code></div>)}
            <div className="cl-summary">
              <p className="cl-summary-head">Changelog</p>
              <div className="cl-summary-table" role="table" aria-label="Step summary">
                <div role="row"><span role="columnheader">Project</span><span role="columnheader">Release</span><span role="columnheader">Decision</span><span role="columnheader">Record</span></div>
                <div role="row"><span role="cell">reminders</span><span role="cell">{x.tag || 'v0.1.1'}</span><span role="cell"><b className={`cl-chip is-${x.tone}`}>{x.decision}</b></span><span role="cell"><code>{x.path || '—'}</code></span></div>
              </div>
              <p className="cl-outputs"><code>decision={x.decision}</code> <code>changed={String(x.changed)}</code></p>
            </div>
          </>
        )}
        <p className="cl-decide-result">{x.result}</p>
      </div>
    </div>
  )
}

/* ——— The announcement: one file, its picture next to it ——— */

export function RecordFigure() {
  return (
    <figure className="cl-tile" aria-label="The announcement a publication writes">
      <pre className="cl-yaml" tabIndex={0}>
        {c(`// ${PATH}, ${STEM}.png next to it`)}{'\n'}
        {'{'}{'\n'}
        {'  '}{k('"schema"')}: 1, {k('"type"')}: {s('"changelog"')}, {k('"kind"')}: {s('"release"')},{'\n'}
        {'  '}{k('"project"')}: {'{'} {k('"name"')}: {s('"reminders"')}, {k('"emoji"')}: {s('"\\ud83d\\udcc5"')}, … {'}'},{'\n'}
        {'  '}{k('"repository"')}: {s('"tact-app/reminders"')},{'\n'}
        {'  '}{k('"repository_id"')}: 1477481831,{'\n'}
        {'  '}{k('"tag"')}: {s('"v0.1.1"')}, {k('"sha"')}: {s('"…"')}, {k('"milestone"')}: null,{'\n'}
        {'  '}{k('"published_at"')}: {s('"2026-12-03T09:12:44Z"')},{'\n'}
        <span className="hl">{'  '}{k('"slogan"')}: {s('"Deadline windows for you and your agents"')},</span>{'\n'}
        <span className="hl">{'  '}{k('"description"')}: {s('"Track active deadlines in a local Markdown vault."')},</span>{'\n'}
        {'  '}{k('"links"')}: {'{'} {k('"release"')}: {s('"https://github.com/…/v0.1.1"')}, … {'}'},{'\n'}
        {'  '}{k('"thumb"')}: {s('"2026-12-03-v0.1.1.png"')},{'\n'}
        {'  '}{k('"written_by"')}: {s('"octomation/changelog-action@v0.4.0"')},{'\n'}
        {'  '}{k('"neighbors"')}: []{'\n'}
        {'}'}
      </pre>
    </figure>
  )
}
