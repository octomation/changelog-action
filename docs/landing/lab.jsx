'use client'

// Interactive engineering workbench for changelog-action:
// 1. Exact scripts/note.mjs heading & <=48-rune slogan parser (supports —, –, -, optional period, Unicode code points)
// 2. Interactive #Neighbors & live announcement card composer
// 3. 5-state announcement decision matrix
import { useMemo, useState } from 'react'
import { useStage } from '../kit/stage.jsx'
import { onTabKeyDown } from '../kit/tabs.jsx'

const TAB_IDS = ['validator', 'neighbors', 'states']

const DASH = /\s+[—–-]\s+/
const oneLine = s => s.replace(/\s+/g, ' ').trim()

// Mirrors scripts/note.mjs headingLine + sloganOf + readNote (MAX_SLOGAN = 48 Unicode code points)
function parseNoteHeading(raw) {
  const line = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')[0] || ''
  const h = /^#\s+(.+?)(?:\s+#+)?\s*$/.exec(line)
  if (!h) {
    return {
      ok: false,
      reason: 'no heading; the note starts with "# vX.Y.Z — Slogan."',
      len: 0,
    }
  }
  const title = h[1]
  const m = DASH.exec(title)
  if (!m) {
    return {
      ok: false,
      reason: `the heading "${title}" needs a spaced dash (" — ", " – " or " - ") between tag and slogan.`,
      len: 0,
    }
  }
  const tag = title.slice(0, m.index)
  if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag)) {
    return {
      ok: false,
      reason: `tag "${tag}" must be a stable vX.Y.Z version without leading zeros.`,
      len: 0,
    }
  }
  const after = oneLine(title.slice(m.index + m[0].length))
  const slogan = after.replace(/([^.])\.$/, '$1')
  const len = [...slogan].length
  if (!slogan) {
    return {
      ok: false,
      reason: `the heading has no slogan after "${tag} —"`,
      len: 0,
    }
  }
  if (/[\p{Cc}\u2028\u2029]/u.test(slogan)) {
    return {
      ok: false,
      reason: 'the heading holds a control character',
      len,
    }
  }
  if (len > 48) {
    return {
      ok: false,
      reason: `the slogan "${slogan}" is ${len} characters, the limit is 48`,
      len,
    }
  }
  let styleHint = null
  if (slogan === '.') {
    styleHint = 'readNote accepts "." (1 character), though editorial house style recommends a descriptive phrase.'
  } else if (after.endsWith('..') && !after.endsWith('...')) {
    styleHint = 'readNote accepts trailing ".." as part of the slogan; use "." or "..." if unintended.'
  }
  return { ok: true, tag, slogan, releaseTitle: title, len, styleHint }
}

const NEIGHBOR_OPTIONS = [
  {
    id: 'install',
    label: 'install.octolab.org',
    ref: {
      type: 'install',
      showcase: 'octolab/install',
      name: 'rocket',
      tag: 'v1.2.0',
      since: 'v1.0.0',
      platforms: ['darwin/amd64', 'darwin/arm64', 'linux/amd64', 'linux/arm64'],
    },
  },
  {
    id: 'brew',
    label: 'brew.octolab.org',
    ref: {
      type: 'brew',
      showcase: 'octolab/homebrew-tap',
      name: 'rocket',
      tag: 'v1.2.0',
      package: 'formula',
      service: true,
    },
  },
  {
    id: 'vanity',
    label: 'go.octolab.org',
    ref: {
      type: 'vanity',
      showcase: 'octolab/vanity',
      name: 'rocket',
      tag: 'v1.2.0',
      module: 'go.octolab.org/rocket',
      main_packages: ['go.octolab.org/rocket/cmd/rocket'],
    },
  },
  {
    id: 'skills',
    label: 'skills.octolab.org',
    ref: {
      type: 'skills',
      showcase: 'octolab/skills',
      name: 'rocket',
      tag: 'v1.2.0',
      skills: ['rocket'],
    },
  },
]

const CASES = [
  {
    id: 'new',
    label: 'Fresh release',
    tone: 'ok',
    decision: 'publish',
    changed: 'true',
    record: 'history/rocket/2026-11-15-v1.2.0.json',
    state: 'history/rocket/ holds no announcement for v1.2.0 on any UTC date.',
    log: 'chore(changelog): announce rocket v1.2.0 · Verified by GitHub',
    result: 'Commits 2026-11-15-v1.2.0.json and 2026-11-15-v1.2.0.png in one signed commit.',
  },
  {
    id: 'same',
    label: 'Byte-identical rerun',
    tone: 'ok',
    decision: 'unchanged',
    changed: 'false',
    record: 'history/rocket/2026-11-15-v1.2.0.json',
    state: 'The existing JSON and PNG match this run byte for byte.',
    log: '::notice::octolab/changelog already announces rocket v1.2.0',
    result: 'Zero writes, green exit. Rerunning a workflow job is always safe.',
  },
  {
    id: 'edited',
    label: 'Edited by showcase owner',
    tone: 'note',
    decision: 'unchanged',
    changed: 'false',
    record: 'history/rocket/2026-11-15-v1.2.0.json',
    state: 'Same commit SHA, but the showcase curator refined the description in the JSON.',
    log: '::warning::record differs from this run; preserving manual showcase edit',
    result: 'Preserves the curator’s editorial polish, logs a warning and exits green.',
  },
  {
    id: 'frozen',
    label: 'Different commit SHA',
    tone: 'fail',
    decision: 'failure',
    changed: 'false',
    record: 'history/rocket/2026-11-15-v1.2.0.json',
    state: 'An announcement for v1.2.0 already exists from a different commit or repository.',
    log: '::error::octolab/changelog already announces rocket v1.2.0 from another commit; announcement is frozen',
    result: 'Refuses to rewrite release history; ship a new patch tag instead.',
  },
  {
    id: 'pre',
    label: 'Prerelease -rc.1',
    tone: 'note',
    decision: 'skip',
    changed: 'false',
    record: '—',
    state: 'The tag is v1.3.0-rc.1.',
    log: '::notice::v1.3.0-rc.1 is a prerelease: only stable releases are announced',
    result: 'Skips cleanly with zero API writes.',
  },
]

export function Lab() {
  const stage = useStage()
  const [tab, setTab] = useState('validator')
  const [heading, setHeading] = useState('# v1.2.0 — Launch from anywhere.')
  const [neighbors, setNeighbors] = useState(['install', 'brew', 'skills'])
  const [caseId, setCaseId] = useState('new')

  const parsed = useMemo(() => parseNoteHeading(heading), [heading])
  const current = CASES.find(c => c.id === caseId)
  const activeTag = parsed.ok ? parsed.tag : 'v1.2.0'
  const activeNeighbors = useMemo(
    () =>
      NEIGHBOR_OPTIONS.filter(n => neighbors.includes(n.id)).map(n => ({
        ...n,
        ref: { ...n.ref, tag: activeTag },
      })),
    [neighbors, activeTag],
  )

  const toggleNeighbor = id => {
    setNeighbors(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]))
    stage?.pulse(0.85)
  }

  const pickCase = item => {
    setCaseId(item.id)
    stage?.pulse(item.tone === 'ok' ? 0.85 : 0.4)
  }

  return (
    <div className="lab-card">
      <div
        className="lab-modes"
        role="tablist"
        aria-label="changelog-action engineering workbench"
        onKeyDown={e => onTabKeyDown(e, TAB_IDS, tab, setTab, 'changelog-lab')}
      >
        <button
          id="changelog-lab-tab-validator"
          type="button"
          role="tab"
          tabIndex={tab === 'validator' ? 0 : -1}
          aria-selected={tab === 'validator'}
          aria-controls="changelog-lab-panel-validator"
          onClick={() => setTab('validator')}
        >
          Heading &amp; 48-Rune Parser
        </button>
        <button
          id="changelog-lab-tab-neighbors"
          type="button"
          role="tab"
          tabIndex={tab === 'neighbors' ? 0 : -1}
          aria-selected={tab === 'neighbors'}
          aria-controls="changelog-lab-panel-neighbors"
          onClick={() => setTab('neighbors')}
        >
          #Neighbors Composer
        </button>
        <button
          id="changelog-lab-tab-states"
          type="button"
          role="tab"
          tabIndex={tab === 'states' ? 0 : -1}
          aria-selected={tab === 'states'}
          aria-controls="changelog-lab-panel-states"
          onClick={() => setTab('states')}
        >
          Feed States (5)
        </button>
      </div>

      <div
        id="changelog-lab-panel-validator"
        className="lab-pane"
        role="tabpanel"
        aria-labelledby="changelog-lab-tab-validator"
        hidden={tab !== 'validator'}
      >
          <label className="lab-input">
            <span>Heading line ({parsed.len}/48 Unicode code points · accepts — / – / -)</span>
            <input
              value={heading}
              onChange={e => setHeading(e.target.value)}
              spellCheck="false"
              autoComplete="off"
            />
          </label>

          {parsed.ok ? (
            <>
              <div className="lab-log" data-tone={parsed.styleHint ? 'note' : 'ok'}>
                <code>
                  ✓ Accepted by readNote — tag: &quot;{parsed.tag}&quot; · slogan: &quot;{parsed.slogan}&quot; ({parsed.len}/48 runes)
                  {parsed.styleHint ? ` · Style note: ${parsed.styleHint}` : ' · Full check also verifies note body & 2400×1260 PNG'}
                </code>
              </div>
              <div className="lab-summary">
                <div>
                  <span>Feed card headline</span>
                  <b>🚀 rocket {parsed.tag} — {parsed.slogan}</b>
                </div>
                <div>
                  <span>Target file</span>
                  <b>history/rocket/2026-11-15-{parsed.tag}.json</b>
                </div>
              </div>
            </>
          ) : (
            <div className="lab-log" data-tone="fail">
              <code>✕ Refused by readNote: {parsed.reason}</code>
            </div>
          )}
      </div>

      <div
        id="changelog-lab-panel-neighbors"
        className="lab-pane"
        role="tabpanel"
        aria-labelledby="changelog-lab-tab-neighbors"
        hidden={tab !== 'neighbors'}
      >
          <p className="lab-state">Toggle sibling channels from <code>needs: [tag, links]</code> in <code>cd.hub.yml</code> to preview the live feed card and <code>neighbors</code> array:</p>
          <div className="lab-pills" role="group" aria-label="Connected sibling channels">
            {NEIGHBOR_OPTIONS.map(opt => (
              <button
                key={opt.id}
                type="button"
                className="lab-pill"
                data-tone="ok"
                aria-pressed={neighbors.includes(opt.id)}
                onClick={() => toggleNeighbor(opt.id)}
              >
                <i aria-hidden="true" />
                {opt.label}
              </button>
            ))}
          </div>

          <div className="lab-summary">
            <div>
              <span>Rendered on changelog.octolab.org</span>
              <b>🚀 Rocket {parsed.ok ? parsed.tag : 'v1.2.0'} · {parsed.ok ? parsed.slogan : 'Launch from anywhere'}</b>
            </div>
            <div>
              <span>Install badges attached</span>
              <b data-tone="ok">{activeNeighbors.length ? activeNeighbors.map(n => n.id).join(' · ') : 'none (release note only)'}</b>
            </div>
          </div>

          <pre className="lab-code" tabIndex={0}>
            <code>{`"neighbors": ${JSON.stringify(activeNeighbors.map(n => n.ref), null, 2)}`}</code>
          </pre>
      </div>

      <div
        id="changelog-lab-panel-states"
        className="lab-pane"
        role="tabpanel"
        aria-labelledby="changelog-lab-tab-states"
        hidden={tab !== 'states'}
      >
          <div className="lab-pills" role="group" aria-label="Changelog feed state">
            {CASES.map(item => (
              <button key={item.id} type="button" className="lab-pill" data-tone={item.tone} aria-pressed={item.id === caseId} onClick={() => pickCase(item)}>
                <i aria-hidden="true" />
                {item.label}
              </button>
            ))}
          </div>

          <p className="lab-state">{current.state}</p>
          <div className="lab-log" data-tone={current.tone}>
            <code>{current.log}</code>
          </div>
          <div className="lab-summary">
            <div>
              <span>Project</span>
              <b>acme/rocket</b>
            </div>
            <div>
              <span>Decision</span>
              <b data-tone={current.tone}>{current.decision}</b>
            </div>
            <div>
              <span>Changed</span>
              <b>{current.changed}</b>
            </div>
            <div>
              <span>Record</span>
              <b>{current.record}</b>
            </div>
          </div>
          <p className="lab-result">{current.result}</p>
      </div>
    </div>
  )
}
