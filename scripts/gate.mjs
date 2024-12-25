// The gate of a changelog repository: one organization variable,
// PUB_CHANGELOG, a JSON object of repository id to owner/repo, shared with the
// changelog repository alone (visibility "selected"), for example
// {"1480960522": "octomation/changelog-action"}. A repository is admitted to
// publish when its id is a key: that is the whole check. The value is for
// the people who read the variable and decides nothing: a repository that is
// moved or renamed keeps its id and stays admitted, and a value that no
// longer names it brings a warning titled PUB_CHANGELOG with the command
// that brings it up to date. The gate holds no project names: one
// key admits a repository, whatever it announces. Which repository a name
// belongs to is the rule of the changelog repository, kept in its
// ownership.yml (scripts/ownership.mjs), which the gate never reads.
//
// The gate states intent and stops mistakes; it is not a boundary: anyone
// who can mint a token for the changelog repository writes past it.

export const VARIABLE = 'PUB_CHANGELOG'

// FORM is the form of the gate, as the messages name it.
export const FORM = '{"<repository id>": "owner/repo"}'

const ID = /^[1-9][0-9]*$/
const OWNER_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

// isId tells whether a key of the gate is a repository id: decimal, no
// leading zero, a safe integer.
export const isId = (key) => ID.test(key) && Number.isSafeInteger(Number(key))

// registryOf parses the value of the variable: { registry } or { error }.
// It fails closed: anything but an object of id to owner/repo is an error.
export function registryOf(value) {
  // the messages are fixed: the registry may be private, and a parser
  // message, a key or a value from it would reach the public log
  let registry
  try {
    registry = JSON.parse(value)
  } catch {
    return { error: `${VARIABLE} is not valid JSON` }
  }
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) return { error: `${VARIABLE} is not a JSON object; the gate is ${FORM}` }
  // the keys first: a gate of the earlier form, project name to id, fails here
  if (!Object.keys(registry).every(isId)) return { error: `${VARIABLE}: a key is not a repository id; the gate is ${FORM}` }
  if (!Object.values(registry).every((v) => typeof v === 'string' && OWNER_REPO.test(v))) {
    return { error: `${VARIABLE}: a value is not an owner/repo string; the gate is ${FORM}` }
  }
  return { registry }
}

// decide answers from the registry: { admitted }, and stale when the value
// of the key does not name the repository as it is now. Only the id decides.
export function decide(registry, { repositoryId, repository }) {
  const key = String(repositoryId)
  if (!Object.hasOwn(registry, key)) return { admitted: false }
  return { admitted: true, stale: registry[key].toLowerCase() !== String(repository).toLowerCase() }
}

// orgOf is the organization of a changelog repository: its variable lives there.
const orgOf = (catalog) => catalog.split('/')[0]

// MERGE is the jq filter of the command that admits a repository: it adds
// the pair id → owner/repo, and fails unless the registry is an object whose
// every key is a repository id, so that the command never writes a gate
// with keys of the earlier form, project names, next to ids.
export const MERGE =
  'if type == "object" and (keys | all(test("^[1-9][0-9]*$"))) and all(.[]; type == "string") then . + {($id): $r} ' +
  'else error("PUB_CHANGELOG is not of the form {\\"<repository id>\\": \\"owner/repo\\"}, the earlier form perhaps; rewrite it first") end'

// registration is the command that admits a repository: read the registry,
// add the pair id → owner/repo with MERGE, write the value back, and read it again to
// show the key is there after the write. Run for a repository that is
// admitted already, it brings the value up to date. The read-back does not
// make two edits at once safe: GitHub has no conditional write, so one owner
// edits the registry at a time. Every step must succeed before the next: an
// empty read never overwrites the registry. The value goes back with PATCH,
// which keeps the repositories the variable is shared with. first creates the
// variable with the pair, shared with the changelog repository alone: POST,
// which GitHub refuses for a variable that exists, so it never overwrites one.
export function registration({ catalog, repository, first = false }) {
  const org = orgOf(catalog)
  const id = `id="$(gh api repos/${repository} -q .id)"`
  const check = `gh variable get ${VARIABLE} --org ${org} | jq -e --arg id "$id" '.[$id] != null'`
  if (first) {
    return (
      `${id} && cid="$(gh api repos/${catalog} -q .id)" ` +
      `&& v="$(jq -cn --arg id "$id" --arg r ${repository} '{($id): $r}')" ` +
      `&& gh api -X POST orgs/${org}/actions/variables -f name=${VARIABLE} -f value="$v" -f visibility=selected -F "selected_repository_ids[]=$cid" ` +
      `&& ${check}`
    )
  }
  return (
    `${id} && v="$(gh variable get ${VARIABLE} --org ${org})" ` +
    `&& v="$(printf '%s' "$v" | jq -ce --arg id "$id" --arg r ${repository} '${MERGE}')" ` +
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
// { status: 'admitted', notice, command } or { status: 'refused', reason }:
// the notice asks the owner to run the command. A failure
// to read them refuses too: the job is rerunnable, and nothing unchecked is
// written. Only the decision is logged, never a key or a value of the
// registry: the changelog repository may be private.
export async function admitted({ rest, catalog, repository, repositoryId }) {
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
  const command = registration({ catalog, repository })
  if (!found) {
    const org = orgOf(catalog)
    return {
      status: 'refused',
      reason: `${catalog} has no ${VARIABLE} shared with it, so it admits no repository. If ${org} has ${VARIABLE}, its owner shares it with the changelog repository: ` +
        `${sharing(catalog)}. If it has none, the owner creates it with the first repository: ` +
        `${registration({ catalog, repository, first: true })}. Then run the job again.`,
    }
  }
  const parsed = registryOf(found.value)
  if (parsed.error) return { status: 'refused', reason: `${catalog}: ${parsed.error}; the owner fixes the variable` }
  const d = decide(parsed.registry, { repositoryId, repository })
  if (!d.admitted) {
    return { status: 'refused', reason: `${catalog} does not admit ${repository} (repository ${repositoryId}). The owner admits it: ${command}. Then run the job again.` }
  }
  return {
    status: 'admitted',
    notice: d.stale ? `${catalog} admits ${repository} by its id, but the value of its key in ${VARIABLE} does not name ${repository}; the owner may bring it up to date: ${command}` : null,
    command: d.stale ? command : null,
  }
}
