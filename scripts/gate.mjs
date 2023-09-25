// The gate of a changelog repository: one organization variable,
// PUB_CHANGELOG, a JSON object of project name to repository id, shared with
// the changelog repository alone (visibility "selected"). A project is
// admitted when its name maps to the id of the repository that runs the
// release. A moved or renamed repository keeps its id and stays admitted.
//
// The gate states intent and stops mistakes; it is not a boundary: anyone
// who can mint a token for the changelog repository writes past it.

export const VARIABLE = 'PUB_CHANGELOG'

// registryOf parses the value of the variable: { registry } or { error }.
export function registryOf(value) {
  // the messages are fixed: the registry may be private, and a parser
  // message or a name from it would reach the public log
  let registry
  try {
    registry = JSON.parse(value)
  } catch {
    return { error: `${VARIABLE} is not valid JSON` }
  }
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) return { error: `${VARIABLE} is not a JSON object of project name to repository id` }
  if (Object.values(registry).some((id) => !Number.isSafeInteger(id) || id <= 0)) return { error: `${VARIABLE} holds a value that is not a repository id` }
  return { registry }
}

// decide answers from the registry: admitted, or refused with the reason.
export function decide(registry, { project, repositoryId }) {
  if (!Object.hasOwn(registry, project)) return { admitted: false, why: 'unknown' }
  if (registry[project] !== repositoryId) return { admitted: false, why: 'taken' }
  return { admitted: true }
}

// registration is the command that admits a project: read the registry, add
// the pair, write it back, and read it again to see the pair survived a
// concurrent edit. Every step must succeed before the next: an empty read
// never overwrites the registry. first starts the registry with the pair.
export function registration({ catalog, project, repository, first = false }) {
  const [org, repo] = catalog.split('/')
  const read = first ? `v='{}'` : `v="$(gh variable get ${VARIABLE} --org ${org})"`
  return (
    `id="$(gh api repos/${repository} -q .id)" && ${read} ` +
    `&& v="$(printf '%s' "$v" | jq -ce --arg p ${project} --argjson id "$id" '. + {($p): $id}')" ` +
    `&& gh variable set ${VARIABLE} --org ${org} --visibility selected --repos ${repo} --body "$v" ` +
    `&& gh variable get ${VARIABLE} --org ${org} | jq -e --arg p ${project} --argjson id "$id" '.[$p] == $id'`
  )
}

// admitted reads the organization variables shared with the changelog
// repository with its token (the App needs Variables: read) and decides:
// admitted or refused. A failure to read them refuses too: the job is
// rerunnable, and nothing unchecked is written. Only the decision is logged,
// never the registry: the changelog repository may be private.
export async function admitted({ rest, catalog, project, repository, repositoryId }) {
  let found = null
  try {
    for (let page = 1; page <= 50 && found === null; page++) {
      const res = await rest('GET', `/repos/${catalog}/actions/organization-variables?per_page=30&page=${page}`)
      if (!res) return { status: 'refused', reason: `${catalog}: the organization variables are not readable (404); install the App on it, then run the job again` }
      const vars = res.variables ?? []
      found = vars.find((v) => v.name === VARIABLE) ?? null
      if (!vars.length || page * 30 >= (res.total_count ?? 0)) break
    }
  } catch (err) {
    const status = Number(err?.status ?? 0)
    if (status === 401 || status === 403) {
      return {
        status: 'refused',
        reason: `${catalog}: the token cannot read the organization variables shared with it (${status}); grant the App the repository permission Variables: read and mint the token without permission-* inputs, or wait out a rate limit, then run the job again`,
      }
    }
    return { status: 'refused', reason: `${catalog}: the organization variables could not be read (${status || 'no response'}); run the job again` }
  }
  const command = registration({ catalog, project, repository })
  if (!found) {
    return {
      status: 'refused',
      reason: `${catalog} has no ${VARIABLE} shared with it, so it admits no project. The owner of ${catalog.split('/')[0]} creates it with the first project: ` +
        registration({ catalog, project, repository, first: true }),
    }
  }
  const parsed = registryOf(found.value)
  if (parsed.error) return { status: 'refused', reason: `${catalog}: ${parsed.error}; the owner fixes the variable` }
  const d = decide(parsed.registry, { project, repositoryId })
  if (d.admitted) return { status: 'admitted' }
  if (d.why === 'taken') {
    return { status: 'refused', reason: `${catalog} admits ${project} for another repository, not ${repository}; set the project input to another name, or the owner moves the name` }
  }
  return { status: 'refused', reason: `${catalog} does not admit ${project} from ${repository}. The owner admits it: ${command}. Then run the job again.` }
}
