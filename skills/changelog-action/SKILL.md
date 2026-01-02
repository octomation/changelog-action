---
name: changelog-action
description: >-
  Connects a project to one or more changelog showcases of Hugs, such as
  octolab/changelog, with octomation/changelog-action: keeps the hub blocks of AGENTS.md (the common
  block hub:presentation word for word and the block hub:changelog), writes the
  changelog link into .github/workflows/cd.hub.yml with the action's own
  connect, adds the job that announces the release and the job hub to the
  release workflow and the check of the note to CI, and runs preview to show
  what the announcement still lacks. Use when a project's releases should be
  announced in a changelog, when AGENTS.md lacks the hub:changelog block, before
  a tag to see the announcement it would get, or when an announcement of
  changelog-action was refused.
license: MIT
compatibility: >-
  Requires Node.js 22 or later and git. connect runs the action with npx and
  reads the commit of its tag from GitHub, unless a checkout of
  changelog-action is given; preview and command: check run locally with zero
  network calls from explicit JSON inputs (--event-file or --repository-file).
metadata:
  author: octomation
  version: "0.6.1"
  tool: changelog-action
  tool-version-range: ">=0.6.1 <0.7.0"
  summary: "Announces a project's releases in a changelog of Hugs: AGENTS.md blocks, the hub workflows and a preview of the announcement."
  platforms: macos linux
---

# changelog-action

Connect the current project to a Hugs changelog the user names, such as
`octolab/changelog`. On each stable release the workflow writes
`history/<project>/<day>-<tag>.json` and the project's picture to that
repository. Leave the changelog itself to the workflow.

## 1. Connect

Run from the root of the project's repository:

```sh
node <this skill>/scripts/connect.mjs --catalog-repository <owner/name> --dry-run   # what would change
node <this skill>/scripts/connect.mjs --catalog-repository <owner/name> [--notes-url <https URL>]
```

Ask the user for `--catalog-repository` if missing. This is the changelog
the other hubs link to. Connect adds it to `strategy.matrix.include` of the
job `changelog` and keeps earlier destinations. To switch, connect the new
one first, then remove the old row. Use `--repo <dir>` for another checkout.

Optional inputs are `--notes-url` (note URL with `{tag}`), `--project` (defaults
to the repository name) and `--note` (defaults to
`docs/content/changelog/{tag}.md`). If omitted, connect keeps values from
the link region or an existing announcement step. `--no-workflow` updates
only `AGENTS.md` to describe the actual workflows. It reports conflicting
inputs and keeps the existing block for a legacy job with paired steps
until the next run without `--no-workflow` migrates it to a matrix.

### Pins

The skill runs `changelog-action connect` via `npx` at this skill's version
to write the link region. Before the tag exists or offline, pass
`--action <dir>` for a checkout of `octomation/changelog-action`. In the
action's own repository, workflows use `uses: ./`.

The job, check and preview command share the link's pin to the tag commit
(`@<sha> # vX.Y.Z`). Offline, connect keeps a pinned commit or writes the
tag with `# pin: sha after release`. Run it online again before release.
Pins older than v0.6.0 lack offline `preview --repository-file`, so preview
uses the skill's tag instead. Pins older than v0.3.0 also require the old
project-to-id gate and fail with today's `PUB_CHANGELOG`.

### Review the plan

Connect plans on a copy. Invalid or duplicate markers can cause a refusal
(exit 1) with a line number and no writes. Exit 3 means it wrote independent
changes and listed the rest under `Needs a person`. Show the user each file
and line, resolve the issues and rerun. Independent changes can include the
link, `hub:presentation`, job `hub`, a release check and CI, even in the same
files. An unresolved announcement blocks a competing job and the
`hub:changelog` block that describes it.

- Connect creates a minimal `cd.yml` only if it can read every workflow,
  including `cd.hub.yml`, and none can run on a tag push. It treats
  `create`, `workflow_run` and every `push` except a branches-only push as
  possible triggers. A workflow whose tags take `vX.Y.Z` is a release
  workflow.
- Connect adds a publisher only if every mention of the action is a
  verified `command: check` or a `link` in `cd.hub.yml`. The name is
  case-insensitive. Trimmed empty or missing commands mean `publish`.
  It keeps a single managed publisher in place. Duplicate publishers,
  unmanaged publication in `cd.hub.yml`, ambiguous mentions (even comments
  outside managed regions) and unreadable workflows need a person.
- A destination of `${{ matrix.owner }}/${{ matrix.repo }}` requires a
  matrix with only `include`, a block list of `{ owner, repo }` pairs.
  Quote values YAML treats as numbers, booleans or null. Other expressions,
  dynamic matrices, extra axes or other row shapes need a person.

Connect re-reads each planned workflow and leaves a failing file untouched.
It requires unique keys and case-insensitively unique job and step ids,
acyclic `needs`, exactly one of `steps` or `uses` per job and one of `run`
or `uses` per step. It keeps existing jobs, steps and their keys outside
managed regions. It flags hand-added ids referenced elsewhere in the file
in any case and avoids new filenames differing only in case.

New references must resolve and existing ones must lose no targets. Checks
cover `needs:`, job outputs, steps, inputs and declared `workflow_call`
secrets in expressions (`${{ }}` and bare `if:`). Local workflow outputs
come from the planned `on.workflow_call.outputs`. Unknown outputs, including
remote ones, cannot resolve. A new call of `cd.hub.yml` requires a
`workflow_call` string input `tag`, no other required input even with a
default, and undeclared secrets or a mapping for `secrets: inherit`. Connect
rechecks the plan for competing tag triggers when creating `cd.yml` and for
competing announcements when adding or replacing the job.

Connect runs `actionlint` on existing and planned files in temporary git
repositories with local actions, even on a dry run. It uses
`CHANGELOG_ACTIONLINT` or `PATH` (empty variable disables it), and
`shellcheck` and `pyflakes` when available. A new diagnostic by file, kind
and message leaves that file untouched. If the report says
`workflows: not linted`, run actionlint before committing and show the
user its findings.

### What changes

- `.github/workflows/cd.hub.yml`, the workflow of all hubs, from the skeleton
  of the hubs when there is none: the step `Link changelog` (region
  `# hub:link:changelog v1`) between `# hub:links begin`/`end`, in the order
  of the channels. It gives the other hubs the facts of the announcement in
  `.hub-links/changelog.json`. The step `Merge the links` of an earlier
  skeleton is brought to the shared one, with its diff; a step of another
  form refuses. When `cd.hub.yml` already holds a managed
  `# hub:publish:changelog v1` region with job `changelog`, connect
  recognizes it as the single changelog publisher (adding no duplicate
  `# hub:announce:changelog v1` job to the release workflow) and preserves
  its configuration in place (`needs: [ tag, links ]` or `needs: links`
  with `inputs.tag`, `if:` conditions, destination rows, `notes-url`,
  local `./` self-use, and custom inputs such as `kind`, `thumb`, or
  `dry-run`), syncing only the action pin, explicitly changed shared
  inputs, and any missing `--catalog-repository` row.
- In the release workflow, [job `hub`](templates/hub.job.yml) follows the
  release. Without a managed publisher in `cd.hub.yml`, connect adds the
  [`changelog` job](templates/announce.changelog.yml) in
  `# hub:announce:changelog v1`. If no release workflow exists and the
  checks above pass, [templates/cd.yml](templates/cd.yml) checks the note
  in `# hub:release:changelog v1` and creates the GitHub release from it.
  Later runs update the check's pin and inputs.
- The announcement uses a GitHub App token for each matrix row
  (`- { owner: <owner>, repo: <name> }`). With `fail-fast: false`, jobs
  run and retry independently. Connect migrates v0.3's paired steps to
  the matrix, keeps destinations in order once each (case-insensitive)
  and appends a missing linked changelog. Restore a row if the matrix is
  empty. A step bypassing the row or a second publisher needs a person.
  A manual `workflow_dispatch` from `main` with a `tag` also announces it.
  A boolean `dry-run` input passes through to each announcement. Other
  types need a person.
- Connect must find one job that creates a release directly (GoReleaser
  or GitHub release, ignoring comments). A called workflow that might
  release, or another job with contents write access that runs a script,
  program or unknown action, leaves the jobs to a person. Permissions
  come from the job or, by default, its workflow.
- An existing call to `./.github/workflows/cd.hub.yml` under any job id
  stays in place. Connect flags calls that differ from the template and
  other mentions of `cd.hub.yml` (except comments and destination rows).
  A project's own announcement outside the managed region in the release
  workflow stays in place too. The block names that job and its destinations.
- The announcement asks of the tag what the minimal `cd.yml` does not check:
  an annotated tag `vX.Y.Z`, signed with a key GitHub verifies, on the
  commit the workflow runs on. A release made from a lightweight or
  unverified tag is published, but its announcement is refused, and an
  immutable release keeps that tag: tell the user to tag with
  `git tag -s vX.Y.Z`.
- CI (a workflow on `pull_request`; an existing `ci.hub.yml` that runs on
  none is named and never overwritten): the job `hub-check`, or the job of
  another id that holds `# hub:check begin … end`, and the region
  `# hub:check:changelog v1` ([templates/check.changelog.yml](templates/check.changelog.yml)),
  which runs zero-network `command: check` on the newest release note using
  `event-file: ${{ github.event_path }}` (no `catalog-repository`); no CI:
  [templates/ci.hub.yml](templates/ci.hub.yml). When that workflow has a
  paths filter, the script names it: the check runs only when it matches.
- `AGENTS.md`: the blocks `hub:presentation` (the same text in every hub
  skill: never edit it) and `hub:changelog`, [blocks/presentation.md](blocks/presentation.md)
  and [blocks/changelog.md](blocks/changelog.md) with the changelog named. A
  block of another version, or edited by hand, is replaced whole and told.
  Outside the blocks `og.png` becomes `thumb.png`, shown as a diff; a size or
  check of the picture that disagrees is named, never changed.

Check that the link, job, CI and preview share `notes-url`, `project` and
`note` from the link region. Show the user every diff and what remains
for people to arrange.

- Install the GitHub App on each changelog with Contents write and
  Variables read. It needs `OCTOLAB_RELEASER_CLIENT_ID` and
  `OCTOLAB_RELEASER_KEY`.
- An owner of each changelog's organization admits the repository once
  in `PUB_CHANGELOG`, keyed by id (`{"<repository id>": "owner/repo"}`)
  for all its projects. The first announcement claims a free name in
  each changelog's `ownership.yml`.

Never read, print or write the value of a secret or of `PUB_CHANGELOG`.

## 2. Preview the announcement

`connect.mjs` prints the command at its end, with the inputs of the
connection; run it with the tag of the next release once its note is written:

```sh
gh api repos/<owner>/<name> | npx --yes github:octomation/changelog-action#v0.6.1 preview --tag vX.Y.Z --repository-file - [--notes-url <https URL>] [--project <name>] [--note <path>]
```

Without `--tag` it takes the newest stable note. It runs `command: check` of
the action on the working copy with zero network calls: repository metadata
from `--repository-file` (or `--event-file` for a GitHub Actions event
payload; pass `-` for stdin), the note and the picture of the workspace, and
the announcement they make, checked against `#ChangelogVersion` and the rules
of a changelog in pure JS without downloading `cue`. It prints the
announcement and the warnings. It does not read a changelog repository or
accept `--catalog-repository`; what only the publication can check stays in
`publish`: the signed tag, the published release, admission by `PUB_CHANGELOG`
and `ownership.yml`. Unlike `publish`, it refuses a missing or failing picture
that the publication would leave out.

A refusal is something to fix before the tag:

| Refusal or warning | What to do |
| --- | --- |
| `no release note for vX.Y.Z` | write `docs/content/changelog/vX.Y.Z.md` |
| the heading, the slogan, `title` or `description` | the first heading `# vX.Y.Z — Slogan.`, a slogan of at most 48 characters; `title` equal to the heading, `description` one line of at most 400 characters |
| `docs/public/thumb.png` | a PNG of 2400×1260 or 1200×630, at most 2 MiB |
| the description does not start with an emoji | the repository description: `<emoji> <what it is>.` |
| the website is not a plain https URL | the repository's website, or none |
| `<repo> does not match repository ...` or `has id ..., but the workflow runs in repository ...` | pass the JSON payload for the matching repository |

## 3. If the announcement is refused

The message of a refusal by the gate, `<changelog> does not admit
<owner/repo> (repository <id>)`, ends with the command that adds the
repository's id with its `owner/repo` to `PUB_CHANGELOG`, for an owner of the
changelog's organization. Print it; run it only with the owner's OK. Then
rerun the failed job: `gh run rerun <run-id> --failed`.

- `PUB_CHANGELOG: a key is not a repository id; the gate is
  {"<repository id>": "owner/repo"}`: the gate is of the form before v0.3.0,
  project name to id. The project changes nothing; the owner of the
  changelog rewrites the variable (the troubleshooting page of the action
  has the command), and the command that admits a repository refuses to add
  to a gate of that form.
- `<project> is held by <owner/repo> (repository <id>) in ownership.yml`:
  the name belongs to another repository in the changelog; set `project` to
  another name, in the link, the job and the check, or ask a maintainer of
  the changelog to move the line.
- `ownership.yml is missing`, or a line of it out of its grammar: the
  changelog is not ready for this version of the action. Tell the user; the
  owner of the changelog fixes it.
- `has no hugs.json`, `is a showcase of type …` or `accepts contract …`: the
  changelog is not ready for this version of the action, or
  `catalog-repository` names another kind of showcase. Tell the user; the
  owner of the changelog fixes it.
- `links: not a link of the contract`: a link step of another hub in
  `cd.hub.yml` is of an older action; run that hub's skill again.

A warning is not a refusal and the job stays green: a note that asks the
owner or a maintainer to act, such as a value of `PUB_CHANGELOG` that no
longer names the repository, is a `::warning title=PUB_CHANGELOG::` or
`::warning title=changelog-action::` annotation and a bullet of the block
`Needs attention`, first in the job summary, with its command. Read it after
every release (`gh run view <run-id>` lists the annotations) and pass it on.

An announcement is written once: a rerun of the same release leaves its
bytes as they are (`decision: unchanged`), and a prerelease is skipped
(`decision: skip`). A rerun writes a commit only when the changelog holds the
announcement but its `ownership.yml` has no line for the name (claiming it in
a commit of its own) or names an earlier `owner/repo` for this repository's id
(rewriting the label in a commit of its own, `decision: unchanged`,
`changed: true`).
A manual `Hubs` run sends the link again. It also announces the release
when `cd.hub.yml` holds the publisher and its conditions allow the run.

## 4. Promises and trade-offs

Say them to the user when they matter:

1. The changelog does not follow the repository: the card of an announcement
   is the repository's description and website at the time of the release,
   and an announcement already written stays as it is.
2. An announcement holds facts, never the address of a page or a command:
   the changelog makes its pages from them and from its own `hugs.json`.
3. In standalone release workflows (`# hub:announce:changelog v1`), the jobs
   `hub` and `changelog` both follow the job that releases and may run at
   the same time; the job `changelog` passes no `links`, so its announcement
   has no neighbours, while `links` of `cd.hub.yml` gives the other hubs the
   link of the changelog. In multi-channel `cd.hub.yml` workflows
   (`# hub:publish:changelog v1`), the job `changelog` waits for `links` and
   passes `needs.links.outputs.links` so its announcement keeps the links of
   the other channels as neighbours; when `links` fails, it skips announcing
   so an announcement is not written without links, while a single link step
   with `continue-on-error: true` leaves only its own link out.
4. A name belongs to one repository by its line in the changelog's
   `ownership.yml`: the first announcement claims a free name, and the
   changelog refuses an announcement of that name from another repository.
   Only a maintainer's removal of the line frees it; the gate holds no
   names.
5. The App token of the job `changelog` is minted without `permission-*` and
   gets all the permissions of the App installation: it needs them to read
   the admission variable `PUB_CHANGELOG`. The risk is accepted: every
   publisher is in the owner's own organizations.

## 5. Revoke

The action has no command that revokes a project, and this skill has no
script for it: an announcement stays in the changelog. Taking a project out
is the procedure of the changelog's owner, by hand: its announcements are
taken over as `written_by: "manual"`, or removed; the name stays held until a
maintainer removes its line in `ownership.yml`, in the same commit as its
announcements. Whether the repository stays admitted is a separate decision:
removing its key from `PUB_CHANGELOG` stops every announcement of it and
frees none of its names.

## Limits

Connect sees release commands in workflows. A script or third-party action
can hide a release and lead to the wrong `needs`. A script with permission
to write contents leaves the jobs to a person. The YAML reader can differ
from GitHub's, and without actionlint only connect's own checks run.

- The workflows are read with a small subset of YAML: block mappings and
  sequences, one-line flow collections, plain values (over several lines
  too), single-quoted values and double-quoted ones without a backslash,
  and block scalars in jobs. Anchors, aliases, tags, escapes, block scalars
  in `on:`, multi-line flow and quoted values, a job in flow style, mixed
  CRLF and LF and tabs in the indentation are not read: such a file is left
  to a person (exit 3), never guessed at.
- A CI that runs on every push, `on: push` or `on: [push, pull_request]`,
  can run on a tag: next to it no `cd.yml` is written. Limit its push to
  `branches`, or name the release tags in the release workflow.
- The jobs go into the one workflow whose tags take `vX.Y.Z` and that has
  one job that releases; with several, none, or a release in a called
  workflow, the script names the jobs to add by hand.
- An announcement in a workflow other than the one that releases, such as
  one on `release: published`, stops the job `changelog` from being added
  and is named for a person: move it, or add the job by hand.
- The markers `# hub:check begin`/`end` and the region
  `hub:release:changelog` are written into only when they stand between
  the steps of a job, at the column of its dashes.
- Hand edits inside regenerated regions are lost on the next run, except
  for matrix rows. Keep custom inputs outside those regions. Connect edits
  an existing `hub:publish:changelog` job in place as described above.
- A matrix holds at most 256 jobs: the job `changelog` announces in at most
  256 changelogs; with more rows it is left to a person.
- A workflow the skill writes keeps CRLF line ends, the new lines too;
  `cd.hub.yml` is the exception: the action's connect writes it with LF
  only, so one with a carriage return is left to a person. Jobs added to a
  workflow take the indentation of its own jobs.
- Every `run` step the skill writes sets `shell: bash` and
  `working-directory: .`, so defaults of the workflow or the job do not
  reach them.
- The job `hub` sets no `permissions:`; under a caller with
  `permissions: {}` give it `contents: read`.
- The check of CI finds the newest note with a bash glob; `{tag}` stands in
  one segment of the path of `note`.
- The other hub skills do not know the block `hub:changelog`: it goes after
  their blocks, so the order is the same whichever skill runs first.
- `preview` and `command: check` make zero network calls and validate the
  announcement in pure JS from explicit local JSON inputs (`--event-file` or
  `--repository-file`).

## Rules

- Change nothing outside `AGENTS.md` and the workflow files
  (`.github/workflows/*.yml`) without the user's word, and never the files of
  a changelog repository.
- Running the script again changes nothing; that is the way to see if the
  blocks and the regions are current.
- Let the project's release or hub workflow announce the release.
