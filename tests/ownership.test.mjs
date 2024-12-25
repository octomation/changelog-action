// ownership.yml, the names a changelog repository holds: the line grammar,
// the serializer that writes it back, and the answers the check, publish and
// command check build on it.

import assert from 'node:assert/strict'
import { test } from 'node:test'

import { line, parse, readShowcaseFile, recordProblem, serialize, standing } from '../scripts/ownership.mjs'

const EXPECTED = 'expected <name>: {"<repository id>": "owner/repo"}'

test('a file of the grammar parses to its names, in order', () => {
  const text = 'alpha: {"5": "acme/alpha"}\nreminders: {"1477481831": "tact-app/reminders"}\nreminders-web: {"1477481831": "tact-app/reminders"}\n'
  const { names, error } = parse(text)
  assert.equal(error, undefined)
  assert.deepEqual([...names], [
    ['alpha', { id: 5, label: 'acme/alpha' }],
    ['reminders', { id: 1477481831, label: 'tact-app/reminders' }],
    ['reminders-web', { id: 1477481831, label: 'tact-app/reminders' }],
  ])
})

test('an empty file holds no names', () => {
  assert.deepEqual(parse(''), { names: new Map() })
})

test('each malformed line refuses with its number and the expected form', () => {
  const ok = 'alpha: {"5": "acme/alpha"}\n'
  const cases = [
    '# a comment',
    '',
    '  beta: {"6": "acme/beta"}',
    'beta: {"6": "acme/beta"} ',
    'beta:  {"6": "acme/beta"}',
    'beta: {"6":"acme/beta"}',
    'beta: {6: "acme/beta"}',
    'beta: {"06": "acme/beta"}',
    'beta: {"0": "acme/beta"}',
    'beta: {"9007199254740993": "acme/beta"}',
    'beta: {"6": "acme"}',
    'beta: {"6": "acme/beta/x"}',
    'beta: {"6": "acme beta/x"}',
    'beta: {"6": "acme/beta", "7": "acme/gamma"}',
    '"beta": {"6": "acme/beta"}',
    'Beta: {"6": "acme/beta"}',
    'beta_x: {"6": "acme/beta"}',
    'beta-: {"6": "acme/beta"}',
    'beta: 6',
    'beta:',
    'other: x',
    'beta: {"6": "acme/beta"}\r',
  ]
  for (const bad of cases) assert.deepEqual(parse(`${ok}${bad}\n`), { error: `ownership.yml:2: ${EXPECTED}` }, JSON.stringify(bad))
})

test('a file without its final newline refuses on its last line', () => {
  assert.deepEqual(parse('alpha: {"5": "acme/alpha"}'), { error: `ownership.yml:1: ${EXPECTED}` })
  assert.deepEqual(parse('alpha: {"5": "acme/alpha"}\nbeta: {"6": "acme/beta"}'), { error: `ownership.yml:2: ${EXPECTED}` })
  assert.deepEqual(parse('\n'), { error: `ownership.yml:1: ${EXPECTED}` })
})

test('lines out of order, or a name twice, refuse', () => {
  assert.deepEqual(parse('beta: {"6": "acme/beta"}\nalpha: {"5": "acme/alpha"}\n'), { error: 'ownership.yml:2: alpha is out of order; lines are sorted by name' })
  // bytewise: "-" sorts before letters, and a name before its longer names
  assert.deepEqual(parse('a-b: {"5": "acme/a"}\na: {"5": "acme/a"}\n'), { error: 'ownership.yml:2: a is out of order; lines are sorted by name' })
  assert.deepEqual(parse('a: {"5": "acme/a"}\na-b: {"5": "acme/a"}\nab: {"5": "acme/a"}\n').error, undefined)
  assert.deepEqual(parse('alpha: {"5": "acme/alpha"}\nalpha: {"6": "acme/other"}\n'), { error: 'ownership.yml:2: alpha appears twice' })
})

test('the serializer writes the grammar, sorted, and parses back to itself', () => {
  const names = new Map([
    ['zeta', { id: 9, label: 'acme/zeta' }],
    ['a-b', { id: 1477481831, label: 'tact-app/reminders' }],
    ['a', { id: 5, label: 'acme/A.b_c-d' }],
  ])
  const text = serialize(names)
  assert.equal(text, 'a: {"5": "acme/A.b_c-d"}\na-b: {"1477481831": "tact-app/reminders"}\nzeta: {"9": "acme/zeta"}\n')
  const back = parse(text)
  assert.equal(back.error, undefined)
  assert.equal(serialize(back.names), text)
  assert.equal(serialize(new Map()), '')
  assert.equal(line('x', { id: 1, label: 'o/r' }), 'x: {"1": "o/r"}')
})

test('a record agrees with its line, or says why not', () => {
  const { names } = parse('reminders: {"1477481831": "tact-app/reminders"}\n')
  assert.equal(recordProblem(names, 'reminders', 1477481831), null)
  assert.equal(recordProblem(names, 'reminders', 7), 'repository 7 does not hold reminders; ownership.yml gives it to tact-app/reminders (1477481831)')
  assert.equal(recordProblem(names, 'other', 7), 'other has records but no line in ownership.yml')
})

test('the standing of a name: yours, free or held', () => {
  const { names } = parse('reminders: {"1477481831": "tact-app/reminders"}\n')
  assert.deepEqual(standing(names, { name: 'reminders', id: 1477481831 }), { status: 'yours', message: 'reminders: yours' })
  assert.deepEqual(standing(names, { name: 'other', id: 1477481831 }), { status: 'free', message: 'other: free, claimed by the first publication; a maintainer can reserve it now' })
  assert.deepEqual(standing(names, { name: 'reminders', id: 7 }), { status: 'held', message: 'reminders: held by tact-app/reminders (repository 1477481831)' })
})

test('the file of a showcase is read in public first, then through the API, else said to be unreadable', async () => {
  const ok = (text) => async () => ({ ok: true, status: 200, text: async () => text })
  const missing = async () => ({ ok: false, status: 404, text: async () => '404: Not Found' })
  const fail = async () => {
    throw new Error('no network')
  }
  const api = (text) => async () => ({ type: 'file', encoding: 'base64', content: Buffer.from(text).toString('base64') })
  assert.deepEqual(await readShowcaseFile('o/c', { fetch: ok('x\n'), rest: fail }), { text: 'x\n' })
  assert.deepEqual(await readShowcaseFile('o/c', { fetch: missing, rest: api('y\n') }), { text: 'y\n' })
  assert.deepEqual(await readShowcaseFile('o/c', { fetch: fail, rest: api('') }), { text: '' })
  const unreadable = { unreadable: 'not checked: ownership.yml of o/c is not readable' }
  assert.deepEqual(await readShowcaseFile('o/c', { fetch: missing, rest: async () => null }), unreadable)
  // a readable showcase without the file: missing, not unreadable
  const readable = async (_m, path) => (path === '/repos/o/c' ? { id: 1 } : null)
  assert.deepEqual(await readShowcaseFile('o/c', { fetch: missing, rest: readable }), { missing: 'o/c: ownership.yml is missing; every showcase holds its names in it' })
  assert.deepEqual(await readShowcaseFile('o/c', { fetch: fail, rest: fail }), unreadable)
  assert.deepEqual(await readShowcaseFile('o/c', { fetch: missing }), unreadable)
  assert.deepEqual(await readShowcaseFile('o/c', { fetch: missing, rest: async () => [{ type: 'file' }] }), unreadable)
})
