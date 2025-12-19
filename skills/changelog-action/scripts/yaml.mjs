// A reader of the parts of a workflow the skill acts on: the value of the
// top-level on:, and jobs:, every job read whole. It reads a small, certain
// subset of YAML and throws Unsure on anything else, so that the planner
// never acts on a guess:
//
// - block mappings with plain or quoted keys, block sequences (indentless
//   under a key too), comments and blank lines;
// - one-line flow collections ([…], {…}) of plain and quoted scalars;
// - plain scalars, over several lines too, 'single' quoted scalars, and
//   "double" quoted ones without a backslash;
// - under jobs: literal and folded block scalars (| and >, a chomping
//   indicator allowed).
//
// Anchors, aliases, tags, merge keys, escapes, multi-line flow and quoted
// scalars, complex keys, duplicate keys and tabs in the indentation are
// Unsure. where maps every block mapping and sequence read to its lines.
//
// No dependencies.

export class Unsure extends Error {
  constructor(line, why) {
    super(why)
    this.line = line
  }
}

// where: a block mapping → { n, end, keys: Map(key → line) }, a block
// sequence → { n, end, indent, items: [line of each dash] }; n and end are
// its first and last line of content.
export const where = new WeakMap()

const indentOf = (line) => /^ */.exec(line)[0].length

// content drops a trailing comment outside quotes, and the trailing spaces.
export function content(line) {
  let quote = null
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quote) {
      if (c === quote) {
        if (quote === "'" && line[i + 1] === "'") i++
        else quote = null
      } else if (quote === '"' && c === '\\') i++
    } else if (c === "'" || c === '"') {
      // a quote opens a scalar only at its start
      if (i === 0 || /[\s[{,:-]/.test(line[i - 1])) quote = c
    } else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i).trimEnd()
  }
  return line.trimEnd()
}

// a value that is a block scalar: the indicator alone after a key or a dash
const BLOCK = /^(?:-\s+)*(?:(?:[A-Za-z0-9_][A-Za-z0-9_.-]*|'(?:[^']|'')*'|"[^"\\]*")\s*:\s+)?([|>])([+-]?)$/
const BLOCKISH = /(?:^|:\s+|-\s+)[|>][0-9+-]*$/

// items are the lines of a slice that carry content: { n (line index), last
// (its last line: the body of a block scalar too), indent, text, block (the
// body of a block scalar) } with comments dropped. Block scalars are read
// only when blocks is true.
export function items(lines, from, to, blocks = false) {
  const out = []
  for (let n = from; n < to; n++) {
    const raw = lines[n]
    if (/^ *\t/.test(raw)) throw new Unsure(n, 'a tab in the indentation')
    const text = content(raw).trim()
    if (!text) continue
    const it = { n, last: n, indent: indentOf(raw), text }
    out.push(it)
    if (!BLOCKISH.test(text)) continue
    const m = BLOCK.exec(text)
    if (!blocks || !m) throw new Unsure(n, `a block scalar YAML may read otherwise: ${text}`)
    // the body: the lines below, blank or indented past the key
    const parent = it.indent + (/^(?:-\s+)*/.exec(text)[0].length)
    const body = []
    let k = n + 1
    while (k < to && (!lines[k].trim() || indentOf(lines[k]) > parent)) body.push(lines[k++])
    while (body.length && !body.at(-1).trim()) body.pop()
    const at = body.find((l) => l.trim())
    const ind = at === undefined ? 0 : indentOf(at)
    if (body.some((l) => l.trim() && indentOf(l) < ind)) throw new Unsure(n, 'a block scalar indented less than its first line')
    const textOf = body.map((l) => l.slice(ind)).join('\n')
    it.block = m[1] === '>' ? textOf.replace(/([^\n])\n(?=[^\n ])/g, '$1 ') : textOf
    it.last = n + body.length
    n = it.last
  }
  return out
}

const KEY = /^(?:([A-Za-z0-9_][A-Za-z0-9_.-]*)|'((?:[^']|'')*)'|"([^"\\]*)")\s*:(?:\s+(.*))?$/

function keyOf(text, n) {
  if (/^"[^"]*\\/.test(text)) throw new Unsure(n, `an escape in a double-quoted key: ${text}`)
  const m = KEY.exec(text)
  if (!m) return null
  const key = m[1] ?? (m[2] !== undefined ? m[2].replaceAll("''", "'") : m[3])
  if (key === '<<') throw new Unsure(n, 'a merge key')
  // a key that a JavaScript object takes for its prototype
  if (key === '__proto__') throw new Unsure(n, 'a key __proto__')
  return { key, rest: (m[4] ?? '').trim() }
}

// scalar reads a quoted or plain scalar, the whole text.
function scalar(text, n) {
  let m
  if ((m = /^'((?:[^']|'')*)'$/.exec(text))) return m[1].replaceAll("''", "'")
  if ((m = /^"([^"\\]*)"$/.exec(text))) return m[1]
  if (/^[&*!|>%@`'"[\]{},#]/.test(text) || /^[?:-](\s|$)/.test(text)) throw new Unsure(n, `a value YAML may read otherwise: ${text}`)
  if (/:\s|\s#/.test(text)) throw new Unsure(n, `a value YAML may read otherwise: ${text}`)
  if (/^(null|~)$/i.test(text)) return null
  return text
}

// flow reads a one-line flow collection or a scalar.
function flow(text, n) {
  let i = 0
  const ws = () => {
    while (text[i] === ' ') i++
  }
  const value = (inFlow) => {
    ws()
    if (text[i] === '[') {
      i++
      const out = []
      ws()
      if (text[i] === ']') return i++, out
      for (;;) {
        out.push(value(true))
        ws()
        if (text[i] === ',') {
          i++
          ws()
          if (text[i] === ']') return i++, out
          continue
        }
        if (text[i] === ']') return i++, out
        throw new Unsure(n, `a flow sequence YAML may read otherwise: ${text}`)
      }
    }
    if (text[i] === '{') {
      i++
      const out = {}
      ws()
      if (text[i] === '}') return i++, out
      for (;;) {
        const k = value(true)
        ws()
        if (typeof k !== 'string' || text[i] !== ':') throw new Unsure(n, `a flow mapping YAML may read otherwise: ${text}`)
        if (k === '__proto__') throw new Unsure(n, 'a key __proto__')
        i++
        if (Object.hasOwn(out, k)) throw new Unsure(n, `the key ${k} twice`)
        ws()
        out[k] = text[i] === ',' || text[i] === '}' ? null : value(true)
        ws()
        if (text[i] === ',') {
          i++
          ws()
          if (text[i] === '}') return i++, out
          continue
        }
        if (text[i] === '}') return i++, out
        throw new Unsure(n, `a flow mapping YAML may read otherwise: ${text}`)
      }
    }
    // a scalar: quoted, or plain up to an indicator of the flow
    const rest = text.slice(i)
    let m = /^'(?:[^']|'')*'|^"[^"\\]*"/.exec(rest)
    if (!m) m = inFlow ? /^[^,[\]{}:]+(?::(?!\s|$|[,\]}])[^,[\]{}:]*)*/.exec(rest) : /^.+/.exec(rest)
    if (!m) throw new Unsure(n, `a value YAML may read otherwise: ${text}`)
    i += m[0].length
    return scalar(m[0].trim(), n)
  }
  const v = value(false)
  ws()
  if (i !== text.length) throw new Unsure(n, `a value YAML may read otherwise: ${text}`)
  return v
}

// value reads the text after a key or a dash: a block scalar, or a plain
// scalar continued on the lines below indented past indent, or a one-line
// flow value. Returns { value, k (the next item) }.
function inline(its, k, indent, rest) {
  const it = its[k - 1]
  if (it.block !== undefined) return { value: it.block, k }
  const more = []
  while (k < its.length && its[k].indent > indent) more.push(its[k++])
  if (!more.length) return { value: flow(rest, it.n), k }
  if (/^['"[{]/.test(rest)) throw new Unsure(more[0].n, 'a quoted or flow value over several lines')
  it.last = more.at(-1).last
  return { value: scalar([rest, ...more.map((m) => m.text)].join(' '), it.n), k }
}

// node reads the block node whose first item is at k: { value, k (the next
// item) }.
function node(its, k) {
  const first = its[k]
  if (first.text === '-' || first.text.startsWith('- ')) return sequence(its, k, first.indent)
  return mapping(its, k, first.indent)
}

function sequence(its, k, indent) {
  const out = []
  const pos = { n: its[k].n, end: its[k].n, indent, items: [] }
  while (k < its.length && its[k].indent === indent && (its[k].text === '-' || its[k].text.startsWith('- '))) {
    const it = its[k]
    pos.items.push(it.n)
    const rest = it.text.slice(1).trim()
    if (!rest) {
      if (k + 1 < its.length && its[k + 1].indent > indent) {
        const r = node(its, k + 1)
        out.push(r.value)
        k = r.k
      } else {
        out.push(null)
        k++
      }
    } else if (keyOf(rest, it.n)) {
      // a compact mapping: its keys stand at the column of the first one
      const after = it.text.slice(1)
      const col = it.indent + 1 + (after.length - after.trimStart().length)
      its[k] = { ...it, indent: col, text: rest }
      const r = mapping(its, k, col)
      out.push(r.value)
      k = r.k
    } else {
      const r = inline(its, k + 1, indent, rest)
      out.push(r.value)
      k = r.k
    }
    pos.end = its[k - 1].last
  }
  where.set(out, pos)
  return { value: out, k }
}

function mapping(its, k, indent) {
  const out = {}
  const pos = { n: its[k].n, end: its[k].n, keys: new Map() }
  while (k < its.length && its[k].indent === indent) {
    const it = its[k]
    const kv = keyOf(it.text, it.n)
    if (!kv) throw new Unsure(it.n, `a line YAML may read otherwise: ${it.text}`)
    if (Object.hasOwn(out, kv.key)) throw new Unsure(it.n, `the key ${kv.key} twice`)
    pos.keys.set(kv.key, it.n)
    k++
    if (kv.rest) {
      const r = inline(its, k, indent, kv.rest)
      out[kv.key] = r.value
      k = r.k
    } else if (k < its.length && its[k].indent > indent) {
      const r = node(its, k)
      out[kv.key] = r.value
      k = r.k
    } else if (k < its.length && its[k].indent === indent && (its[k].text === '-' || its[k].text.startsWith('- '))) {
      const r = sequence(its, k, indent)
      out[kv.key] = r.value
      k = r.k
    } else out[kv.key] = null
    pos.end = its[k - 1].last
  }
  if (k < its.length && its[k].indent > indent) throw new Unsure(its[k].n, 'an indentation YAML may read otherwise')
  where.set(out, pos)
  return { value: out, k }
}

// topKeys lists the top-level keys: { key, n }. A top-level line that is not
// a plain or quoted key, other than an item of an indentless sequence, is
// Unsure.
function topKeys(lines) {
  const keys = []
  lines.forEach((l, n) => {
    if (!l.length || l[0] === ' ' || l[0] === '#') return
    if (l[0] === '\t') throw new Unsure(n, 'a tab in the indentation')
    const text = content(l)
    if (!text) return
    if (text === '-' || text.startsWith('- ')) return
    if (text === '---' && n === 0) return
    const kv = keyOf(text, n)
    if (!kv) throw new Unsure(n, `a top-level line YAML may read otherwise: ${text}`)
    keys.push({ key: kv.key, n })
  })
  return keys
}

// block is the slice of the top-level key at n: its line and the lines up to
// the next top-level key.
function block(lines, keys, key) {
  const found = keys.filter((k) => k.key === key)
  if (found.length > 1) throw new Unsure(found[1].n, `${key}: twice`)
  if (!found.length) return null
  const at = keys.indexOf(found[0])
  return { start: found[0].n, end: keys[at + 1]?.n ?? lines.length }
}

// readOn reads the value of on:: a string, an array or an object; undefined
// when there is no on:.
export function readOn(lines) {
  const keys = topKeys(lines)
  const on = block(lines, keys, 'on')
  if (!on) return undefined
  const head = keyOf(content(lines[on.start]), on.start)
  const its = items(lines, on.start + 1, on.end)
  if (head.rest) {
    if (its.length) throw new Unsure(its[0].n, 'on: has a value on its line and lines under it')
    return flow(head.rest, on.start)
  }
  if (!its.length) return null
  const r = node(its, 0)
  if (r.k !== its.length) throw new Unsure(its[r.k].n, 'an indentation YAML may read otherwise')
  return r.value
}

// jobsLayout reads jobs:: { start (its line), end (after its last line of
// content), indent (of the job keys), jobs: [{ name, start, end, body, value
// }] }. A job is a plain key with a block mapping, read whole; anything else
// under jobs: is Unsure, and so are two jobs whose ids differ only in case,
// as GitHub reads them as one. A jobs: with no jobs takes the indent 2.
export function jobsLayout(lines) {
  const keys = topKeys(lines)
  const b = block(lines, keys, 'jobs')
  if (!b) throw new Unsure(0, 'no jobs:')
  const head = keyOf(content(lines[b.start]), b.start)
  if (head.rest) throw new Unsure(b.start, 'jobs: has a value on its line')
  const its = items(lines, b.start + 1, b.end, true)
  if (!its.length) return { start: b.start, end: b.start + 1, indent: 2, jobs: [] }
  const indent = its[0].indent
  if (indent === 0) throw new Unsure(its[0].n, 'a job at the left margin')
  const heads = its.filter((it) => it.indent === indent)
  for (const it of heads) {
    if (!/^[A-Za-z_][A-Za-z0-9_-]*:$/.test(it.text)) throw new Unsure(it.n, `a job that is not a plain key with a block value: ${it.text}`)
  }
  const r = mapping(its, 0, indent)
  if (r.k !== its.length) throw new Unsure(its[r.k].n, 'an indentation YAML may read otherwise')
  const ids = new Set()
  for (const it of heads) {
    const name = it.text.slice(0, -1)
    if (ids.has(name.toLowerCase())) throw new Unsure(it.n, `the job ${name} twice, case aside`)
    ids.add(name.toLowerCase())
    const v = r.value[name]
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Unsure(it.n, `the job ${name} is not a block mapping`)
  }
  // the block ends after its last line that is not blank, comments too
  let last = b.end - 1
  while (last > b.start && !lines[last].trim()) last--
  // the lines of a job run up to the next job, comments and blank lines
  // before it included
  const jobs = heads.map((h, k) => {
    const name = h.text.slice(0, -1)
    const end = (heads[k + 1]?.n ?? last + 1) - 1
    return { name, start: h.n, end, body: lines.slice(h.n, end + 1).join('\n'), value: r.value[name] }
  })
  return { start: b.start, end: last + 1, indent, jobs, items: its }
}

// readDocument reads a whole workflow for certain, every top-level key
// with it: { on, layout (jobsLayout) }; it throws Unsure otherwise. A
// workflow it reads has no anchor, escape, tab of indentation or duplicate
// key anywhere outside its block scalars.
export function readDocument(lines) {
  const from = lines[0] === '---' ? 1 : 0
  const its = items(lines, from, lines.length, true)
  let value = {}
  if (its.length) {
    if (its[0].indent !== 0) throw new Unsure(its[0].n, 'an indentation YAML may read otherwise')
    const r = mapping(its, 0, 0)
    if (r.k !== its.length) throw new Unsure(its[r.k].n, 'a line YAML may read otherwise')
    value = r.value
  }
  return { value, on: readOn(lines), layout: jobsLayout(lines) }
}

// shift indents every line of content of text by d spaces, or takes -d
// spaces away; Unsure when a line has not so many.
export function shift(text, d) {
  return text
    .split('\n')
    .map((l) => {
      if (!l.trim() || !d) return l
      if (d > 0) return ' '.repeat(d) + l
      if (indentOf(l) < -d) throw new Unsure(0, `a text the skill writes cannot stand ${-d} spaces to the left`)
      return l.slice(-d)
    })
    .join('\n')
}
