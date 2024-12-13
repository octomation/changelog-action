// The gate of a changelog repository: one organization variable,
// PUB_CHANGELOG, a JSON object of project name to repository id, shared with
// the changelog repository alone (visibility "selected"). A project is
// admitted when its name maps to the id of the repository that runs the
// release. A moved or renamed repository keeps its id and stays admitted.
// A name belongs to one repository for good: the records of a changelog keep
// it, so the owner never gives a name to another repository while they stand.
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

// orgOf is the organization of a changelog repository: its variable lives there.
const orgOf = (catalog) => catalog.split('/')[0]

// registration is the command that admits a project: read the registry, add
// the pair, write the value back, and read it again to show the pair is there
// after the write. The read-back does not make two edits at once safe: GitHub
// has no conditional write, so one owner edits the registry at a time. Every
// step must succeed before the next: an empty read never overwrites the
// registry. The value goes back with PATCH, which keeps
// the repositories the variable is shared with. first creates the variable
// with the pair, shared with the changelog repository alone: POST, which
// GitHub refuses for a variable that exists, so it never overwrites one.
export function registration({ catalog, project, repository, first = false }) {
  const org = orgOf(catalog)
  const id = `id="$(gh api repos/${repository} -q .id)"`
  const check = `gh variable get ${VARIABLE} --org ${org} | jq -e --arg p ${project} --argjson id "$id" '.[$p] == $id'`
  if (first) {
    return (
      `${id} && cid="$(gh api repos/${catalog} -q .id)" ` +
      `&& v="$(jq -cn --arg p ${project} --argjson id "$id" '{($p): $id}')" ` +
      `&& gh api -X POST orgs/${org}/actions/variables -f name=${VARIABLE} -f value="$v" -f visibility=selected -F "selected_repository_ids[]=$cid" ` +
      `&& ${check}`
    )
  }
  return (
    `${id} && v="$(gh variable get ${VARIABLE} --org ${org})" ` +
    `&& v="$(printf '%s' "$v" | jq -ce --arg p ${project} --argjson id "$id" '. + {($p): $id}')" ` +
    `&& gh api -X PATCH orgs/${org}/actions/variables/${VARIABLE} -f value="$v" ` +
    `&& ${check}`
  )
}

// sharing is the command that shares the organization's variable with the
// changelog repository too, leaving the others it is shared with. GitHub
// refuses it (409) unless the variable is shared with selected repositories.
export const sharing = (catalog) =>
  `gh api -X PUT orgs/${orgOf(catalog)}/actions/variables/${VARIABLE}/repositories/$(gh api repos/${catalog} -q .id)`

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
    const org = orgOf(catalog)
    return {
      status: 'refused',
      reason: `${catalog} has no ${VARIABLE} shared with it, so it admits no project. If ${org} has ${VARIABLE}, its owner shares it with the changelog repository: ` +
        `${sharing(catalog)}. If it has none, the owner creates it with the first project: ` +
        `${registration({ catalog, project, repository, first: true })}. Then run the job again.`,
    }
  }
  const parsed = registryOf(found.value)
  if (parsed.error) return { status: 'refused', reason: `${catalog}: ${parsed.error}; the owner fixes the variable` }
  const d = decide(parsed.registry, { project, repositoryId })
  if (d.admitted) return { status: 'admitted' }
  if (d.why === 'taken') {
    return { status: 'refused', reason: `${catalog} admits ${project} for another repository, not ${repository}; a name in a changelog belongs to one repository for good: set the project input to another name` }
  }
  return { status: 'refused', reason: `${catalog} does not admit ${project} from ${repository}. The owner admits it: ${command}. Then run the job again.` }
}
