// The blocks of the OctoLab hubs in a publisher's AGENTS.md: the common block
// hub:presentation, word for word the same in every hub skill, and the block
// hub:changelog. The algorithm is the one the hub skills share (brew,
// install, skills, vanity), so that their blocks and this one stay where
// they are whichever skill runs first:
//
// - a block of the same version and text stays; one of any other version,
//   or edited by hand, is replaced whole and the change is told;
// - the common block goes right before the first channel block, else into
//   the section about releases (## Before a release at the end when there is
//   none);
// - hub:changelog goes after the last block of the four other channels,
//   else right after the common block: the other skills know no block
//   hub:changelog and put theirs next to the common block or to each other,
//   never after it, so the order is one whichever skill runs first;
// - an unclosed code fence or marker, or a block met twice, refuses, and
//   nothing is written;
// - outside the blocks, og.png becomes thumb.png, with its diff; a size or a
//   check of the picture that contradicts it is named, never edited.
//
// No dependencies; Node.js 22 or later.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
// the channels of the other hub skills, whose blocks this skill places
// around; changelog is this skill's own
export const CHANNELS = ['brew', 'install', 'skills', 'vanity']
export const CHANNEL = 'changelog'

const START = /^<!-- hub:([a-z]+) v(0|[1-9][0-9]*) -->$/
const END = /^<!-- \/hub:([a-z]+) -->$/
// an opening fence: three or more backticks with no backtick after them, or
// three or more tildes; a closing one is the same character, at least as
// long, and nothing but spaces after it (CommonMark 4.5)
const OPEN = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/
const CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/
const SECTION = /^(#{2,3}) (.*)$/

// block parses the canonical text of a block: its channel, version and lines.
export function block(text) {
  const lines = text.replace(/\n$/, '').split('\n')
  const m = START.exec(lines[0])
  if (!m || !END.test(lines.at(-1)) || END.exec(lines.at(-1))[1] !== m[1]) throw new Error('a block opens and closes with its markers')
  return { channel: m[1], version: Number(m[2]), lines }
}

export const OURS = [block(readFileSync(join(HERE, '../blocks/presentation.md'), 'utf8')), block(readFileSync(join(HERE, '../blocks/changelog.md'), 'utf8'))]

const asciiLower = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase())

// scan finds the headings and the blocks outside code fences.
function scan(lines) {
  const headings = []
  const blocks = []
  let fence = null
  let fenceAt = -1
  let open = null
  lines.forEach((line, i) => {
    if (fence) {
      const m = CLOSE.exec(line)
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null
      return
    }
    // fences count in the whole file, inside blocks too: a
    // marker line inside a closed fence is text
    const f = OPEN.exec(line)
    if (f) {
      fence = f[1]
      fenceAt = i
      return
    }
    let m
    if (open && (m = START.exec(line))) throw new Error(`line ${i + 1}: <!-- hub:${m[1]} v${m[2]} --> opens inside <!-- hub:${open.channel} v${open.version} --> of line ${open.start + 1}`)
    if (!open && (m = START.exec(line))) open = { channel: m[1], version: Number(m[2]), start: i }
    else if (open && (m = END.exec(line))) {
      if (m[1] !== open.channel) throw new Error(`line ${i + 1}: <!-- /hub:${m[1]} --> closes <!-- hub:${open.channel} -->`)
      blocks.push({ ...open, end: i })
      open = null
    } else if (!open && (m = END.exec(line))) throw new Error(`line ${i + 1}: <!-- /hub:${m[1]} --> has no opening marker`)
    else if (!open && (m = SECTION.exec(line))) headings.push({ line: i, level: m[1].length, text: m[2] })
  })
  // an unclosed fence runs to the end of the file: a section added there would
  // land inside it, and a closing marker inside it is text; nothing is
  // changed until the fence is closed
  if (fence) throw new Error(`line ${fenceAt + 1}: the code fence ${fence} is not closed; close it first`)
  if (open) throw new Error(`line ${open.start + 1}: <!-- hub:${open.channel} v${open.version} --> has no closing marker`)
  // a block met twice is refused, never merged
  const seen = new Map()
  for (const b of blocks) {
    if (seen.has(b.channel)) throw new Error(`line ${b.start + 1}: <!-- hub:${b.channel} --> is met twice (first on line ${seen.get(b.channel) + 1}); keep one`)
    seen.set(b.channel, b.start)
  }
  return { headings, blocks }
}

// leveled sets the headings of a block to the level of its section: ###
// becomes level + 1, #### level + 2.
const leveled = (lines, level) => lines.map((l) => l.replace(/^(#{3,}) /, (_, h) => `${'#'.repeat(level + h.length - 2)} `))
const unleveled = (lines) => lines.map((l) => l.replace(/^#+ /, '# '))
const levelAt = (headings, line) => headings.filter((h) => h.line < line).at(-1)?.level ?? 2

// diff prints the lines of a and b that differ, as - and +.
function diff(a, b) {
  const out = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] === b[i]) continue
    if (a[i] !== undefined) out.push(`- ${a[i]}`)
    if (b[i] !== undefined) out.push(`+ ${b[i]}`)
  }
  return out.join('\n')
}

// ensure puts one block into the lines; returns the new lines.
function ensure(lines, ours, report) {
  const { headings, blocks } = scan(lines)
  const held = blocks.find((b) => b.channel === ours.channel)
  if (held) {
    // a block of the same version and text stays; one of any other
    // version, lower or higher, is replaced: the markers start again at v1
    // with the contract of Hugs; an edited one is replaced and its diff
    // shown
    const level = levelAt(headings, held.start)
    const now = lines.slice(held.start, held.end + 1)
    const want = leveled(ours.lines, level)
    if (held.version === ours.version) {
      if (unleveled(now).join('\n') === unleveled(want).join('\n')) return lines
      report.push(`hub:${ours.channel} v${held.version} differs from this skill's text (edited by hand, or another pin of the action); it is replaced with the canonical text:\n${diff(now, want)}`)
    } else report.push(`replaced hub:${ours.channel} v${held.version} with hub:${ours.channel} v${ours.version}`)
    return [...lines.slice(0, held.start), ...want, ...lines.slice(held.end + 1)]
  }

  const channels = blocks.filter((b) => CHANNELS.includes(b.channel) || b.channel === CHANNEL)
  const common = blocks.find((b) => b.channel === 'presentation')
  if (ours.channel === 'presentation' && channels.length) {
    // the common block goes right before the first channel block
    const first = channels[0]
    return [...lines.slice(0, first.start), ...leveled(ours.lines, levelAt(headings, first.start)), '', ...lines.slice(first.start)]
  }
  if (ours.channel !== 'presentation') {
    // after the last block of the other channels, else after the common
    // block
    const before = channels.filter((b) => CHANNELS.includes(b.channel)).at(-1) ?? common
    if (before) return [...lines.slice(0, before.end + 1), '', ...leveled(ours.lines, levelAt(headings, before.start)), ...lines.slice(before.end + 1)]
  }

  // right after the heading of the release section and one
  // empty line, before anything of the section
  let section = headings.find((h) => /releas/.test(asciiLower(h.text)) || h.text.includes('релиз') || h.text.includes('Релиз'))
  if (!section) {
    report.push('AGENTS.md has no section about releases: ## Before a release is added at its end')
    // at least one empty line before it; empty lines that end the
    // file stay as they are, else one is added; an empty file gets
    // the heading as its first line
    lines = !lines.length ? ['## Before a release'] : lines.at(-1) === '' ? [...lines, '## Before a release'] : [...lines, '', '## Before a release']
    section = { line: lines.length - 1, level: 2 }
  }
  // exactly one empty line after the group: the empty lines that opened the
  // section give way to it
  const at = section.line + 1
  const rest = lines.slice(at)
  let skip = 0
  while (skip < rest.length && rest[skip] === '') skip++
  const tail = rest.slice(skip)
  return [...lines.slice(0, at), '', ...leveled(ours.lines, section.level), ...(tail.length ? ['', ...tail] : [])]
}

// insert puts the blocks into the text of AGENTS.md and returns
// the new text with the report: what was done and what people should know.
export function insert(text, blocks = OURS) {
  const report = []
  // \n only; the final newline stays as it was (an empty file gets one)
  if (text.includes('\r')) throw new Error(`line ${text.slice(0, text.indexOf('\r')).split('\n').length}: AGENTS.md has a CR character; convert it to LF first`)
  const trailing = text === '' || text.endsWith('\n')
  let lines = text === '' ? [] : (trailing ? text.slice(0, -1) : text).split('\n')
  for (const b of blocks) lines = ensure(lines, b, report)
  // outside the blocks, fenced code included, og.png
  // becomes thumb.png and the diff is shown; what else contradicts
  // thumb.png (a size, a check of the geometry) is only named
  const { blocks: held, headings } = scan(lines)
  const inside = (i) => held.some((b) => i >= b.start && i <= b.end)
  const OG = /\bog\.png\b/
  const touched = []
  lines = lines.map((l, i) => {
    if (inside(i) || !OG.test(l)) return l
    const now = l.replaceAll(/\bog\.png\b/g, 'thumb.png')
    report.push(`AGENTS.md:${i + 1}: og.png is thumb.png now, the picture the hubs read:\n- ${l}\n+ ${now}`)
    touched.push(i)
    return now
  })
  // in the section of a replaced line: a size, a ratio, an assert of the
  // picture's geometry
  const SIZE = /\b[0-9]{3,4} ?[x×] ?[0-9]{3,4}\b|\b(1\.91|aspect|geometry|width|height)\b|^\s*assert\b.*[0-9]{2,}/i
  const near = new Set()
  for (const i of touched) {
    const from = headings.filter((h) => h.line < i).at(-1)?.line ?? 0
    const to = headings.find((h) => h.line > i)?.line ?? lines.length
    for (let k = from; k < to; k++) near.add(k)
  }
  const named = [...near].sort((a, b) => a - b).filter((i) => !inside(i) && SIZE.test(lines[i]))
  if (named.length) report.push(`AGENTS.md: these lines may contradict docs/public/thumb.png (a 2400×1260 PNG); the skill does not edit them, the owner does:\n${named.map((i) => `  ${i + 1}: ${lines[i].trim()}`).join('\n')}`)
  const out = lines.join('\n') + (trailing ? '\n' : '')
  return { text: out, changed: out !== text, report }
}
