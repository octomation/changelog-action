// An in-memory GitHub for the tests: the project's repository with its tag,
// release and files, and the changelog repository with its main, its
// hugs.json, its tree under history/ and its organization variables. rest
// and graphql answer the calls the action makes and record the writes.

import { Buffer } from 'node:buffer'

export const CALLER = 'tact-app/reminders'
export const CALLER_ID = 1477481831
export const CATALOG = 'octolab/changelog'
export const SHA = '0123456789abcdef0123456789abcdef01234567'
export const TAG = 'v0.1.1'

// GATE is PUB_CHANGELOG that admits the caller: repository id to owner/repo.
export const GATE = { [CALLER_ID]: CALLER }

// OWNERSHIP is ownership.yml of the changelog repository: the name of the
// caller is its own.
export const OWNERSHIP = `reminders: {"${CALLER_ID}": "${CALLER}"}\n`

// SHOWCASE is the hugs.json of the changelog repository.
export const SHOWCASE = { schema: 1, type: 'changelog', site: 'https://changelog.example.org' }

// png makes the header of a PNG of the given size, padded to bytes.
export function png(width, height, bytes = 64) {
  const b = Buffer.alloc(Math.max(bytes, 33))
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12, 'ascii')
  b.writeUInt32BE(width, 16)
  b.writeUInt32BE(height, 20)
  return b
}

export const NOTE = `---
title: v0.1.1 — Deadline windows for you and your agents.
description: Track active deadlines in a local Markdown vault.
---

# v0.1.1 — Deadline windows for you and your agents.

The body is not announced.
`

export function world(over = {}) {
  const w = {
    repo: { id: CALLER_ID, full_name: CALLER, description: '📅 AI-native reminders in an Obsidian vault.', homepage: 'https://reminders.octolab.org/', private: false, visibility: 'public' },
    tagRef: { object: { type: 'tag', sha: 'tagobj' } },
    tagObj: { tag: TAG, object: { type: 'commit', sha: SHA }, verification: { verified: true } },
    release: { draft: false, prerelease: false, published_at: '2026-12-03T09:12:44Z' },
    files: { 'docs/content/changelog/v0.1.1.md': Buffer.from(NOTE), 'docs/public/thumb.png': png(2400, 1260) },
    variables: [{ name: 'PUB_CHANGELOG', value: JSON.stringify(GATE) }],
    variablesError: null,
    head: 'head0',
    // hugs.json of the changelog repository: an object, or null for none
    showcase: SHOWCASE,
    showcaseError: null,
    // project directory under history/ → { '<day>-<key>.json': Buffer }
    records: {},
    // the text of ownership.yml, null for none; ownershipError fails its read
    ownership: OWNERSHIP,
    ownershipError: null,
    stale: 0,
    commits: [],
    ...over,
  }
  return w
}

const err = (status, message) => Object.assign(new Error(message), { status })

export function clients(w) {
  const source = {
    rest: async (method, path) => {
      const p = decodeURIComponent(path)
      if (p === `/repos/${CALLER}`) return w.repo
      if (p === `/repos/${CALLER}/git/ref/tags/${TAG}`) return w.tagRef
      if (p === `/repos/${CALLER}/git/tags/tagobj`) return w.tagObj
      if (p === `/repos/${CALLER}/releases/tags/${TAG}`) return w.release
      const m = /^\/repos\/[^/]+\/[^/]+\/contents\/(.+)\?ref=(.+)$/.exec(p)
      if (m) {
        // the project's files are read at the verified commit only
        if (m[2] !== SHA) throw new Error(`source: read at ${m[2]}, not at the verified commit`)
        const bytes = w.files[m[1]]
        return bytes ? { type: 'file', encoding: 'base64', content: bytes.toString('base64') } : null
      }
      throw new Error(`source: unexpected ${method} ${path}`)
    },
  }
  const catalog = {
    rest: async (method, path) => {
      const p = decodeURIComponent(path)
      if (p.startsWith(`/repos/${CATALOG}/actions/organization-variables`)) {
        if (w.variablesError) throw w.variablesError
        if (w.variables === null) return null
        // pages of 30, as the API answers
        const page = Number(/[?&]page=(\d+)/.exec(p)?.[1] ?? 1)
        return { total_count: w.variables.length, variables: w.variables.slice((page - 1) * 30, page * 30) }
      }
      if (p === `/repos/${CATALOG}/git/ref/heads/main`) {
        if (w.headError) throw w.headError
        return { object: { sha: w.head } }
      }
      if (p === `/repos/${CATALOG}/git/commits/${w.head}`) return { tree: { sha: 'root' } }
      if (p === `/repos/${CATALOG}/git/trees/root`) return { tree: Object.keys(w.records).length ? [{ path: 'history', type: 'tree', sha: 'history' }] : [] }
      if (p === `/repos/${CATALOG}/git/trees/history`) return { truncated: Boolean(w.truncated), tree: Object.keys(w.records).map((d) => ({ path: d, type: 'tree', sha: `project:${d}` })) }
      const t = /^\/repos\/[^/]+\/[^/]+\/git\/trees\/project:(.+)$/.exec(p)
      if (t) return { tree: Object.keys(w.records[t[1]] ?? {}).map((f) => ({ path: f, type: 'blob' })) }
      if (p.startsWith(`/repos/${CATALOG}/contents/hugs.json?ref=`)) {
        if (w.showcaseError) throw w.showcaseError
        if (w.showcase === null) return null
        const bytes = Buffer.from(typeof w.showcase === 'string' ? w.showcase : JSON.stringify(w.showcase))
        return { type: 'file', encoding: 'base64', content: bytes.toString('base64') }
      }
      if (p.startsWith(`/repos/${CATALOG}/contents/ownership.yml?ref=`)) {
        if (w.ownershipError) throw w.ownershipError
        if (w.ownership === null) return null
        return { type: 'file', encoding: 'base64', content: Buffer.from(w.ownership).toString('base64') }
      }
      const m = /^\/repos\/[^/]+\/[^/]+\/contents\/history\/([^/]+)\/(.+)\?ref=/.exec(p)
      if (m) {
        if (w.recordError?.[m[1]]) throw w.recordError[m[1]]
        const bytes = w.records[m[1]]?.[m[2]]
        return bytes ? { type: 'file', encoding: 'base64', content: bytes.toString('base64') } : null
      }
      throw new Error(`catalog: unexpected ${method} ${path}`)
    },
    graphql: async (_query, { input }) => {
      if (w.graphqlError) throw w.graphqlError
      if (input.expectedHeadOid !== w.head || w.stale > 0) {
        w.stale = Math.max(0, w.stale - 1)
        w.head = `${w.head}+`
        // what another writer changed while main moved
        w.onStale?.(w)
        throw w.staleError ?? Object.assign(new Error('stale'), { graphql: [{ type: 'STALE_DATA' }] })
      }
      w.commits.push(input)
      // the commit lands: ownership.yml as the commit wrote it
      const own = input.fileChanges.additions.find((a) => a.path === 'ownership.yml')
      if (own) w.ownership = Buffer.from(own.contents, 'base64').toString('utf8')
      w.head = `commit${w.commits.length}`
      return { createCommitOnBranch: { commit: { oid: w.head, url: `https://github.com/${CATALOG}/commit/${w.head}` } } }
    },
  }
  return { sourceClient: source, catalogClient: catalog }
}

export const forbidden = () => err(403, 'GET organization-variables: 403')

// solidPNG makes a whole PNG of one colour, small and valid for any decoder:
// the picture of the example changelog.
export async function solidPNG(width, height, [r, g, b]) {
  const { crc32, deflateSync } = await import('node:zlib')
  const chunk = (type, data) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // truecolour
  const row = Buffer.alloc(1 + width * 3)
  for (let x = 0; x < width; x++) row.set([r, g, b], 1 + x * 3)
  const raw = Buffer.concat(Array.from({ length: height }, () => row))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
