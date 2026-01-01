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
  version: "0.6.0"
  tool: changelog-action
  tool-version-range: ">=0.6.0 <0.7.0"
  summary: "Announces a project's releases in a changelog of Hugs: AGENTS.md blocks, the hub workflows and a preview of the announcement."
  platforms: macos linux
---

# changelog-action

This skill connects the repository in the working directory to a changelog,
the showcase of Hugs of the type `changelog` that the user names, such as
`octolab/changelog` behind changelog.octolab.org. On every stable release the
release workflow writes one announcement of the tag into it,
`history/<project>/<day>-<tag>.json` with the project's picture next to it,
built from the release note, the picture and the repository's card. Nothing
in the changelog is written by hand.

## 1. Connect

Run from the root of the project's repository:

```sh
node <this skill>/scripts/connect.mjs --catalog-repository <owner/name> --dry-run   # what would change
node <this skill>/scripts/connect.mjs --catalog-repository <owner/name> [--notes-url <https URL>]
```

`--catalog-repository` is required: the changelog the other hubs link to. The skill knows none of its
own: ask the user which one. The job `changelog` announces in every row of
its list, `strategy.matrix.include` in the release workflow, one
`- { owner: <owner>, repo: <name> }` per changelog: to announce in one more,
such as the changelog of the maker's own site, add its row; to stop, delete
it. Connect keeps the list as it is and makes sure it holds the changelog of
`--catalog-repository`: a run with another one adds its row and keeps the
row of the one before until a person deletes it. Inputs, only when needed: `--notes-url` (the page of the note
on the project's site, `{tag}` for the tag), `--project` (the name in the
changelog when it is not the repository name), `--note` (the note when it is
not `docs/content/changelog/{tag}.md`). A second run without them keeps the
values the region holds, or those of an announcement step of the workflows.
`--no-workflow` changes `AGENTS.md` only, and its block names the workflows
as they are: the rows of the job `changelog`, and the changelog the region
of `cd.hub.yml` links to, which the report names when `--catalog-repository`
differs; a job of pairs of steps keeps the block it has until a run with
the workflows makes it the matrix; `--repo <dir>` runs on another checkout.

The link region is written by the action's own command, `changelog-action
connect`, run with `npx` at the tag of this skill's version; `--action <dir>`
runs a checkout of `octomation/changelog-action` instead, needed before the
tag exists or without the network. It pins the action by the commit of its
tag, `@<sha> # vX.Y.Z`, and the job, the check and the `npx` command of the
block take the same pin. Without the network it keeps a commit already
pinned, else writes the tag marked `# pin: sha after release`; run connect
again with the network to pin the commit. A kept pin older than v0.6.0 has
no zero-network `preview` with `--repository-file`: the block and the printed command
then name it by the tag of this skill's version, and the script says so. A
kept pin older than v0.3.0 reads only the earlier form of `PUB_CHANGELOG`,
project name to id, and the gate of today refuses it: the script says so;
connect again with the network before the next release. In the action's own
repository everything calls it by path, `uses: ./`.

Everything is planned on a copy first: a refusal, such as markers that are
not one pair or a region met twice, writes nothing at all and exits with 1,
the reason told with its line.

The workflows are read for certain or not at all, and the script writes
what could compete only on proof that nothing competes. Two rules give
that proof, and neither rests on recognising a release command:

- The minimal `cd.yml` is written only when every workflow is read for
  certain and none can run on a push of a tag. A workflow can when it has
  `create`, `workflow_run`, or a `push` with no filter, with `tags` or
  `tags-ignore` of any content, or with paths only; only a `push` limited
  by `branches` or `branches-ignore` certainly cannot. A workflow whose
  `tags` take `vX.Y.Z` is the release workflow instead, and gets the jobs.
- The job `changelog` is added only when no workflow names the action
  outside steps read for certain as `command: check` (or `link` in
  `cd.hub.yml`), the command read from the step's `with:` as the action
  reads it: trimmed, empty or none being `publish`. Connect recognizes one
  managed `v1` publisher in either location: `# hub:publish:changelog v1`
  in `.github/workflows/cd.hub.yml` (with `links`, keeping its repo
  configuration in place) or `# hub:announce:changelog v1` in the release
  workflow (kept in place without automatic relocation). A step read for
  certain as `publish` in the release workflow is the project's own
  announcement: named, and left. Duplicate publishers (both `cd.hub.yml`
  and the release workflow, two regions, or two publish jobs), unmanaged
  publish steps in `cd.hub.yml` outside `# hub:publish:changelog v1`, any
  other mention (comments outside a managed region too), and any workflow
  it cannot read whole go to a person (or refuse on malformed/duplicate
  markers). The action's name is compared
  case aside. A step whose `catalog-repository` is exactly
  `${{ matrix.owner }}/${{ matrix.repo }}` announces in every row of its
  job's `strategy.matrix.include`: read only when the matrix holds nothing
  but `include`, a block list whose every row is `{ owner, repo }`, a value
  YAML would read as a number, a boolean or null quoted. Any other
  expression, a dynamic matrix, another axis or another row goes to a
  person.

A workflow is read whole or not at all: a carriage return without a line
feed, a control character, or anything the reader does not take, such as
a backslash in a double-quoted value, leaves the whole file unread, and
`cd.hub.yml` counts in the first rule like any other. Connect re-reads what
it is about to write; a file that does not come out well-formed is left
untouched and named.

Then, where `actionlint` is there (`CHANGELOG_ACTIONLINT`, else `PATH`;
an empty `CHANGELOG_ACTIONLINT` turns it off), connect lints the files it
would write, as planned and as they are, each set in a temporary git
repository with the workflows and local actions they call, `shellcheck`
and `pyflakes` only when they are on `PATH`; a diagnostic the planned
files have and the files as they are have not, by file, kind and message,
leaves the file untouched and named. A dry run lints too. When the report
says `workflows: not linted`, run actionlint on the workflows before the
commit and show the user what it finds.

What it cannot settle goes under `Needs a person`, each with its file and
line, and the script exits with 3. Show that list to the user; once it is
settled, run the script again. Exit 3 still writes the parts that do not
depend on what is left, in the same files too: the region of `cd.hub.yml`,
the block `hub:presentation`, the job `hub` and the region
`hub:release:changelog` of a release workflow whose job that releases is
found for certain, CI with its check, and a `ci.hub.yml` or `cd.yml` the
rules allow. It never writes the job `changelog` next to what it could not
settle, nor the block `hub:changelog` while the announcement is left to a
person, as that block names the job that announces. Well-formed means: read
for certain, no key twice, job ids and the step ids of a job unique case
aside, a job with one of `steps` and `uses`, a step with one of `run` and
`uses`, no cycle in the `needs` of the jobs, every job and step outside the regions of this skill kept with its
keys, every reference in the text the skill writes resolved with no
exemption, and no reference outside it left without its target more often
than before (`needs:` entries, `needs.<job>.outputs.<name>`, `steps.<id>`,
`inputs.<name>`, and `secrets.<NAME>` where `workflow_call` declares its
secrets, read from expressions only, `${{ }}` and a bare `if:`, never from
a script, a name or a comment); the output of a job that calls a local workflow is
one that workflow, as planned, declares in `on.workflow_call.outputs`, and
what cannot be told, such as the outputs of a remote workflow, does not
resolve. A region the project edited to add an id that
something else in the file names, anywhere and in any case, is left to a
person. What the skill writes relies on an interface the project may have
edited only as the planned files declare it: the job `hub` is added, and
a new call of `cd.hub.yml` written, only when the planned `cd.hub.yml`
runs on `workflow_call` with an input `tag` of type `string` and no other
required input (a default does not stand in for one), and its secrets are
undeclared or a mapping, which `secrets: inherit` passes whole; otherwise
the call is left to a person with the line of `cd.hub.yml`. Across the
workflows, two checks run when they apply: when
it writes a new `cd.yml`, no other workflow, as planned, can run on a push
of a tag; when it adds or replaces the job `changelog`, that job is the
one announcement. An existing release workflow and a project's own
announcement are left as they are, and are not checked that way. A new
file is never written over an existing one whose name differs only in
case. It changes:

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
- the release workflow (a push of tags), or a minimal `.github/workflows/cd.yml`
  ([templates/cd.yml](templates/cd.yml)) when there is none, whose job
  `release` checks the note (region `# hub:release:changelog v1`, brought to
  the pin and the inputs of every later run) and makes the GitHub release
  from it: the job
  `hub` after the job that releases ([templates/hub.job.yml](templates/hub.job.yml)),
  and, when `cd.hub.yml` does not already hold `# hub:publish:changelog v1`,
  the job `changelog` (region `# hub:announce:changelog v1`,
  [templates/announce.changelog.yml](templates/announce.changelog.yml)), which
  announces the release in every changelog of its list with a token of the
  GitHub App: the rows of `strategy.matrix.include`, `- { owner: <owner>,
  repo: <name> }` each, one job per row with `fail-fast: false`, so that one
  changelog that refuses stops no other and is rerun on its own. A person adds a
  row to announce in one more changelog and deletes one to stop. The row of
  the changelog the other hubs link to stays: to stop announcing there,
  connect with another `--catalog-repository` first, then delete it. A
  matrix needs a row: an empty list is left to a person, who puts a row
  back; connect
  keeps the rows, in their order and case aside once each, and adds the
  changelog of `--catalog-repository` at the end when it is missing. Only
  the rows of the job `changelog` count: a step of the region that names a
  changelog of its own instead of the row, or another job of the region
  that announces, is left to a person. A region
  whose job is a pair of steps per changelog, as v0.3 wrote it, becomes the
  matrix with the same changelogs. A
  workflow that takes a `tag` by hand on `workflow_dispatch` also announces
  that tag on a dispatch from `main`. The job that releases is the one job
  with a step of its own that makes the release (GoReleaser or a GitHub
  release), read with comment lines aside, and only when no other job of
  the workflow could publish instead: one that can write contents (its
  permissions, else the workflow's) and runs a script, a program or an
  action the skill does not know. Otherwise, or when a job calls a
  workflow that may release, the jobs are left to a person. An existing
  job that calls `./.github/workflows/cd.hub.yml`, under any id, is the job
  `hub`: it is kept, none is added, and one that calls it otherwise than
  the template is named for a person. Any other mention of `cd.hub.yml` in
  a workflow, comments and the rows of the job `changelog` aside (a
  changelog repository may bear the name), such as a call from a workflow
  the release calls, leaves the job `hub` to a person. A job that
  already announces with the action outside the region is the project's
  own: it is named, left as it is, and no second job is added; the block
  names that job and the changelogs it announces in. A boolean `dry-run` input of
  `workflow_dispatch` is passed to every announcement; a `dry-run` of
  another type leaves the job to a person. Job ids are compared case
  aside, as GitHub compares them.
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

The inputs `notes-url`, `project` and `note` are the same in the link, the
job, the check and the `preview` command of the block: connect takes them
from the link region. `--no-workflow` keeps the pin and the inputs of the
region as it is: when `cd.hub.yml` holds the link region, a `--project`,
`--notes-url` or `--note` that says otherwise is named in the report and
not taken. Show the user the
diff of every file it changed, and tell them what the script lists for
people: the secrets `OCTOLAB_RELEASER_CLIENT_ID` and `OCTOLAB_RELEASER_KEY` of
the GitHub App installed on each changelog with Contents: write and Variables:
read; the admission of the repository, by its id, in the gate `PUB_CHANGELOG`
of each changelog's organization by an owner: one key per repository,
`{"<repository id>": "owner/repo"}`, whatever projects it announces, none when
it is admitted already; and the project's name in each changelog's
`ownership.yml`, which the first announcement claims when it is free. Never
read, print or write the value of a secret or of `PUB_CHANGELOG`.

## 2. Preview the announcement

`connect.mjs` prints the command at its end, with the inputs of the
connection; run it with the tag of the next release once its note is written:

```sh
gh api repos/<owner>/<name> | npx --yes github:octomation/changelog-action#v0.6.0 preview --tag vX.Y.Z --repository-file - [--notes-url <https URL>] [--project <name>] [--note <path>]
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
Running the `Hubs` workflow by hand sends the link to the other hubs again; it
does not announce.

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

The class of what the skill cannot promise, first:

- It reads the workflows with its own reader, a subset of YAML, not with
  the reader of GitHub: what that reader takes and this one does not is
  left to a person, and some rare form both take differently may still
  pass.
- It writes only on positive proof, and checks what it is about to write
  against the invariants above; its own output is well-formed, or not
  written.
- Without actionlint the skill's own checks are all that stands between a
  region edited by hand and a workflow GitHub refuses.
- It cannot know what scripts and third-party actions do. It sees the
  release commands written in the workflow; a release made by a script it
  cannot see may get the wrong `needs`, unless the job that runs the
  script can write contents, in which case the jobs are left to a person.

In detail:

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
- The regions are written whole: a hand edit inside them, such as `thumb`
  or `kind` of the announcement, goes on the next run; the rows of the
  matrix of the job `changelog` are the one exception. Keep such inputs
  outside the markers.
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
- The announcement happens in the release workflow, not from here.
