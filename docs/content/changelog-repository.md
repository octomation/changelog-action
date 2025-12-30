---
title: The changelog repository
description: What a changelog repository provides to changelog-action — the branch main, hugs.json, ownership.yml that binds each project to one repository, the package pinned as an npm dependency and its check, the gate PUB_CHANGELOG that admits repositories by id, the command that admits one and the procedures of the registry, and the GitHub App whose token the projects mint.
---

# The changelog repository

A changelog repository receives the announcements. It is a showcase of type `changelog` of the Hugs family: Hugs checks it and builds its feed. The action commits to it; the repository and the action follow the contract of Hugs, number 1.

## Set up

In this order, by the owner of the changelog repository's organization:

1. Create a GitHub App with the repository permissions Contents: write and Variables: read, and install it on the changelog repository alone.
2. Give its client id and private key to the projects as organization secrets, such as `RELEASER_CLIENT_ID` and `RELEASER_KEY`; a project's changelog job [mints a token](/quick-start/#5-the-job) with them.
3. Add [`hugs.json`](#hugsjson) at the root of the repository, and [`ownership.yml`](#ownershipyml): empty for a new changelog, or one line for each project it already announces.
4. Pin the package and run its check in the repository's own build ([below](#the-check)).
5. Admit the first repository. This creates `PUB_CHANGELOG`, shared with the changelog repository alone; for a publishing repository `acme/tool` and a changelog repository `acme/changelog`:

   ```sh
   id="$(gh api repos/acme/tool -q .id)" && cid="$(gh api repos/acme/changelog -q .id)" && v="$(jq -cn --arg id "$id" --arg r acme/tool '{($id): $r}')" && gh api -X POST orgs/acme/actions/variables -f name=PUB_CHANGELOG -f value="$v" -f visibility=selected -F "selected_repository_ids[]=$cid" && gh variable get PUB_CHANGELOG --org acme | jq -e --arg id "$id" '.[$id] != null'
   ```

   It fails when the organization already has `PUB_CHANGELOG`, and never overwrites it: share that one with the changelog repository instead, `gh api -X PUT orgs/acme/actions/variables/PUB_CHANGELOG/repositories/$(gh api repos/acme/changelog -q .id)`. A repository that is refused before this step prints both commands in its error.

## The branch main

The action commits to the branch `main`, through the GitHub API. A push to it deploys whatever the repository serves.

## hugs.json

The configuration of the showcase, `#Showcase` of the contract, at the root of the repository:

```json
{ "schema": 1, "type": "changelog", "site": "https://changelog.example.org" }
```

`schema` is the newest contract the repository accepts, `site` its site, https and a host without a path. Before it writes, `publish` reads the file and refuses when there is none, when `type` is not `changelog`, or when `schema` is older than the contract the action writes; the repository then moves to a version of Hugs that reads that contract first. The repository itself is not written in the file: it is the one that holds it.

## ownership.yml

The names the changelog repository holds, at its root, in git history like `CODEOWNERS`: one line per project, the repository it belongs to by id, and that repository's `owner/repo` for the people who read it.

```yaml
reminders: {"1477481831": "tact-app/reminders"}
tool: {"123456789": "acme/tool"}
tool-service: {"123456789": "acme/tool"}
```

- **The key** is the project's name, the directory `history/<project>/`, kebab-case, written bare. **The id** decides: a decimal repository id. **The label** is `owner/repo` and decides nothing; a moved or renamed repository keeps its line.
- One repository may hold several projects; a project belongs to one repository.
- **The grammar** is the same in every action of the Hugs line: one line `<name>: {"<repository id>": "owner/repo"}` per name, sorted bytewise by name, each name once; nothing else, no comments, blank lines or indentation; LF line ends and a final newline. An empty file holds no names. It is valid YAML, but the actions read it by this line grammar, and a line that breaks it fails with its number.
- **Who writes it.** The first publication of a name claims it: `publish` adds its line, sorted, in the same commit as the announcement. A maintainer may add a line by hand to reserve a name for a repository before its first release. When the label of a line no longer names its repository, the next publication rewrites it in its commit, with a notice.
- **Freeing a name.** Only removing its line frees a name, by a maintainer's commit, together with the announcements of the name. Taking announcements over by hand, removing them, or removing a key from `PUB_CHANGELOG` frees nothing.
- **The check.** A project with announcements and no line fails [the check](#the-check) at once, and so does an announcement, hand-written ones included, whose `repository_id` is not the id of its project's line. A line with no announcements is a reservation.
- **The early check.** A project that passes `catalog-repository` to [`command: check`](/reference/#command-check) learns before its release whether its name is its own, free, or held by another repository, which fails the check.
- The gate `PUB_CHANGELOG` never reads or writes the file: it admits repositories, and the file holds the names.

To seed the file of a changelog that has announcements, write one line for each directory under `history/` with the `repository_id` its announcements carry and the `repository` of the newest one, sorted by name. A directory whose announcements carry two ids is a conflict the owner resolves first.

## The contract

Announcements follow `#ChangelogVersion` of the contract of Hugs, the package `schema/` of [octolab/hugs](https://github.com/octolab/hugs), which the action keeps unchanged in `dist/schema/hugs/`. Every key is required, `null` where the announcement has nothing to say; a URL is https with a host name and the plain characters only; an emoji holds no ASCII. An announcement holds facts only, never the address of a page or a command. [The announcement](/record/) has the fields.

## The check

The package of the action ships the check a changelog repository runs, so that the repository writes none of its rules itself. Pin the package as an npm dependency on a tag, which Dependabot bumps and whose commit the lockfile holds:

```json
"devDependencies": {
  "changelog-action": "github:octomation/changelog-action#v0.4.3"
}
```

It installs `bin/`, `schema/`, `scripts/` and `examples/`, and the command `changelog-action`. Run it before the build, in CI:

```yaml
- name: Check the changelog
  run: npx changelog-action check
```

`changelog-action check [--root DIR]` checks the announcements under `DIR/history/`, the current directory by default:

- each `history/<project>/<day>-<key>.json` against `#ChangelogVersion` of `dist/schema/hugs/`, with cue v0.18.0: the one on `PATH`, or the pinned release downloaded and checked by its sha256;
- `history/` holds a directory for each project, and a project directory holds announcements and their pictures, nothing else;
- the directory is `project.name`, the file name `<UTC day of published_at>-<key>`, the key being the tag, the milestone or `revived`;
- `thumb` is `<day>-<key>.png` exactly when the picture is there, and the picture is a PNG of 2400×1260 or 1200×630, at most 2 MiB;
- `ownership.yml` is there and of [its grammar](#ownershipyml), every project with announcements has its line, and every announcement, hand-written ones included, carries the `repository_id` of its project's line.

It reads no organization variable: the gate admits a repository to publish, and only `publish` reads it. The earlier flag `--gate` is an unknown option now, a usage error.

It prints `changelog: <n> records, <m> projects` and exits 0, or lists the problems on stderr and exits 1; a usage error exits 2. The action runs the same functions on the announcement it is about to write, so a publication that passes the action passes the check. `hugs.json`, the traces of the previous contract and the build of the site are the check and the build of Hugs.

`examples/changelog/` is a changelog as the action writes it, `hugs.json`, `ownership.yml`, a release with its picture and a hand-written milestone, kept current by the action's tests: a changelog repository can test its own build on it.

## Versions of the writers and of the check

A changelog repository's check must take everything a writer it still admits can write: a workflow lives in every old tag of a project and can run again years later, with the version of the action it pinned, for a release that was never announced. The gate admits repositories, not versions, but its form binds versions: v0.2.2 and older read only the earlier form, project name to id, and v0.3.0 and newer only the form of id to `owner/repo`. After the rewrite of the gate, an old tag whose workflow pins v0.2.2 or older is refused with `PUB_CHANGELOG holds a value that is not a repository id`, and announces only once its workflow moves to v0.3.0. The switch is one step: the owner rewrites the variable together with moving every publisher to v0.3.0 ([Troubleshooting](/troubleshooting/#the-variable-is-malformed) has the rewrite).

Hugs keeps the contract number when adding optional fields. The series and guide paths on project cards do not change the announcement format. Existing announcements need no edits.

A new required field or a change of meaning needs a new contract number. A changelog repository raises `schema` in its `hugs.json` only when its version of Hugs reads the new number, and the action refuses to write a contract newer than the one the repository accepts. An announcement of the previous contract, with `publisher` and the layout `changelog/<date>-<project>-<key>/`, fails the check; a project that announces with an action of the previous contract is refused by `publish` on `hugs.json` or fails the check, and moves to this version of the action.

## The gate

An organization variable `PUB_CHANGELOG` admits repositories to publish, and does nothing else. It is a JSON object of repository id to `owner/repo`, shared with the changelog repository alone (`visibility: selected`), for example:

```json
{"1480960522": "octomation/changelog-action"}
```

The action reads it with the token of the run, from the organization variables shared with the changelog repository, on every attempt of a publication. A repository is admitted when its id, as a decimal string, is a key: that is the whole check. One key admits a repository whatever project it announces; the gate holds no project names. The value names the repository for the people who read the variable and decides nothing: a moved or renamed repository keeps its id and stays admitted, and when the value no longer names it, the run notes it with the command that brings the value up to date.

The gate fails closed with a fixed message: no variable, a value that is not JSON or not an object, a key that is not a repository id, a value that is not an `owner/repo` string. A gate of the earlier form, project name to id, is refused with `PUB_CHANGELOG: a key is not a repository id; the gate is {"<repository id>": "owner/repo"}`.

A name in a changelog belongs to one repository by its line in [`ownership.yml`](#ownershipyml). That is the changelog repository's own rule, not the gate's: the action refuses to publish a name whose line is another repository's, even when both repositories are admitted. A new repository takes another name, or a maintainer moves the line.

The gate states intent and stops mistakes. It is not an access boundary: anyone who can mint a token for the changelog repository can write past it.

### Admit a repository

A refused repository gets the command that admits it, in the error of its run. The owner of the changelog repository's organization runs it with their own `gh`. For a publishing repository `acme/tool` and a changelog repository `acme/changelog`:

```sh
id="$(gh api repos/acme/tool -q .id)" && v="$(gh variable get PUB_CHANGELOG --org acme)" && v="$(printf '%s' "$v" | jq -ce --arg id "$id" --arg r acme/tool 'if type == "object" and (keys | all(test("^[1-9][0-9]*$"))) and all(.[]; type == "string") then . + {($id): $r} else error("PUB_CHANGELOG is not of the form {\"<repository id>\": \"owner/repo\"}, the earlier form perhaps; rewrite it first") end')" && gh api -X PATCH orgs/acme/actions/variables/PUB_CHANGELOG -f value="$v" && gh variable get PUB_CHANGELOG --org acme | jq -e --arg id "$id" '.[$id] != null'
```

It reads the registry, adds the pair of the id and `owner/repo`, writes the value back with `PATCH`, which leaves the repositories the variable is shared with as they are, and reads it again to show the key is there after the write. Run for a repository that is admitted already, it brings the value up to date. The read-back does not make two edits at once safe: GitHub has no conditional write of a variable, so one owner edits the registry at a time. Every step must succeed before the next, so an empty read never overwrites the registry. When the changelog repository has no `PUB_CHANGELOG` shared with it, the refusal prints two commands instead: one that shares the organization's variable with it, and one that creates the variable with the first repository when there is none.

Then rerun the failed job: `gh run rerun <run-id> --failed`.

### Administer the registry

The variable has no conditional write, and it decides admission alone: the names are in `ownership.yml`.

- One owner edits the registry at a time.
- To take a project out of the changelog, its announcements are taken over by hand, each with `written_by: "manual"`, or removed. Neither frees the name: only removing its line in `ownership.yml` does, in the same commit as its announcements. Either leaves the gate as it is: whether the repository stays admitted is the owner's separate decision.
- To stop a repository, remove its key: `id="$(gh api repos/acme/tool -q .id)" && v="$(gh variable get PUB_CHANGELOG --org acme)" && v="$(printf '%s' "$v" | jq -ce --arg id "$id" 'if type == "object" and (keys | all(test("^[1-9][0-9]*$"))) and all(.[]; type == "string") then del(.[$id]) else error("PUB_CHANGELOG is not of the form {\"<repository id>\": \"owner/repo\"}") end')" && gh api -X PATCH orgs/acme/actions/variables/PUB_CHANGELOG -f value="$v"`. It stops every announcement of that repository, whatever project it names, and frees none of its names: their lines stay in `ownership.yml`. The action reads the gate again on each attempt, so a publication that retries sees the removal.
- A name is never given to another repository while its line stands. A project directory with announcements and no line, or with an announcement that cannot be read, refuses the claim of a publication until the owner fixes it.

## The GitHub App

A GitHub App installed on the changelog repository, with the repository permissions Contents: write and Variables: read. Its key is available to the projects as secrets, and each project's changelog job mints a token of it for the changelog repository, without `permission-*` inputs, so that the token inherits Variables: read.

## Privacy

A changelog repository may be private. The log of a project's job is public, so it carries only the announcement, which comes from the public project and its workflow; the decision, with the path of this project's announcement and the commit id; and the errors of `cue vet`. A refusal for a name held by another repository quotes that name's line of `ownership.yml`: the label and the id of the repository that holds it. It never carries the registry, `hugs.json`, the rest of the tree under `history/` or a response body of the changelog repository's API, and the gate's messages are fixed strings.
