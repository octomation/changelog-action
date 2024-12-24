// The neighbours of an announcement: the input links, the JSON array of the
// links that the jobs link of the publisher's cd.hub.yml gave, one #Neighbor
// of schema/hugs/ for each channel of the same release into another
// showcase. The announcement keeps them as they are, in their order, less
// the links to its own changelog repository; two links to one pair of type
// and showcase, or a link the package does not take, refuse the input.

import { UsageError } from './errors.mjs'
import { NEIGHBORS_DEFINITION, vet } from './schema.mjs'

// pairOf is what a link is told apart by: its type and its showcase, which
// GitHub reads in any case.
const pairOf = (link) => `${link.type} ${link.showcase.toLowerCase()}`

// neighborsOf parses the input links, checks each against #Neighbors of the
// package, and returns { neighbors, dropped }: dropped is the links to the
// changelog repository itself, of any type, left out. An empty input is no
// neighbour, and needs no cue. check replaces the vet in tests.
export async function neighborsOf(text, { catalog, cue, check = vet }) {
  const raw = String(text ?? '').trim()
  if (!raw) return { neighbors: [], dropped: [] }
  let links
  try {
    links = JSON.parse(raw)
  } catch {
    throw new UsageError('links is not JSON: give the JSON array that the jobs link of cd.hub.yml collect')
  }
  if (!Array.isArray(links)) throw new UsageError('links must be a JSON array of links, one for each channel of the release')
  for (const [i, link] of links.entries()) {
    if (!link || typeof link !== 'object' || Array.isArray(link)) throw new UsageError(`links[${i}] is not a JSON object`)
  }
  if (!links.length) return { neighbors: [], dropped: [] }
  // the form first, every link: a link of no known form is refused, the one
  // to the changelog repository itself too
  const problems = check(await cue(), JSON.stringify(links), NEIGHBORS_DEFINITION)
  if (problems.length) throw new UsageError(`links does not pass ${NEIGHBORS_DEFINITION} of schema/hugs/:\n${problems.join('\n')}`)
  const own = String(catalog).toLowerCase()
  const neighbors = []
  const dropped = []
  const seen = new Set()
  for (const link of links) {
    if (link.showcase.toLowerCase() === own) {
      dropped.push(link)
      continue
    }
    const pair = pairOf(link)
    if (seen.has(pair)) throw new UsageError(`links holds two links of type ${link.type} to ${link.showcase}; one channel of a type goes into one showcase`)
    seen.add(pair)
    neighbors.push(link)
  }
  return { neighbors, dropped }
}
