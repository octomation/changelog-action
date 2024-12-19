---
title: The changelog repository
description: What a changelog repository provides to changelog-action — the branch main, the package pinned as an npm dependency and its check, the gate PUB_CHANGELOG, the command that admits a project and the procedures of the registry, and the GitHub App whose token the projects mint.
---

# The changelog repository

A changelog repository receives the records and builds its feed from them. The action commits to it; the repository follows the action's schema.

## Set up

In this order, by the owner of the changelog repository's organization:

1. Create a GitHub App with the repository permissions Contents: write and Variables: read, and install it on the changelog repository alone.
2. Give its client id and private key to the projects as organization secrets, such as `RELEASER_CLIENT_ID` and `RELEASER_KEY`; a project's changelog job [mints a token](/quick-start/#5-the-job) with them.
3. Pin the package and run its check in the repository's own build ([below](#the-check)).
4. Admit the first project. This creates `PUB_CHANGELOG`, shared with the changelog repository alone; for a project `tool` of `acme/tool` and a changelog repository `acme/changelog`:

   ```sh
   id="$(gh api repos/acme/tool -q .id)" && cid="$(gh api repos/acme/changelog -q .id)" && v="$(jq -cn --arg p tool --argjson id "$id" '{($p): $id}')" && gh api -X POST orgs/acme/actions/variables -f name=PUB_CHANGELOG -f value="$v" -f visibility=selected -F "selected_repository_ids[]=$cid" && gh variable get PUB_CHANGELOG --org acme | jq -e --arg p tool --argjson id "$id" '.[$p] == $id'
   ```

   It fails when the organization already has `PUB_CHANGELOG`, and never overwrites it: share that one with the changelog repository instead, `gh api -X PUT orgs/acme/actions/variables/PUB_CHANGELOG/repositories/$(gh api repos/acme/changelog -q .id)`. A project that is refused before this step prints both commands in its error.

## The branch main

The action commits to the branch `main`, through the GitHub API. A push to it deploys whatever the repository serves.

## The schema

Records follow `schema/changelog.cue` of the action version the repository pins. Every key of a record is required, `null` where the record has nothing to say; a URL is https with a host name and the plain characters only; an emoji holds no ASCII. [The record](/record/) has the fields.

## The check

The package of the action ships the check a changelog repository runs, so that the repository writes none of its rules itself. Pin the package as an npm dependency on a tag, which Dependabot bumps and whose commit the lockfile holds:

```json
"devDependencies": {
  "changelog-action": "github:octomation/changelog-action#v0.2.1"
}
```

It installs `bin/`, `schema/`, `scripts/` and `examples/`, and the command `changelog-action`. Run it before the build, in CI with the variable:

```yaml
- name: Check the changelog
  env:
    PUB_CHANGELOG: ${{ vars.PUB_CHANGELOG }}
  run: npx changelog-action check --gate required
```

`changelog-action check [--root DIR] [--gate required]` checks the records under `DIR/changelog/`, the current directory by default:

- each `index.json` against the definition of its type, `#Release`, `#Milestone` or `#Revival`, with cue v0.18.0: the one on `PATH`, or the pinned release downloaded and checked by its sha256;
- a record directory holds `index.json` and an optional `thumb.png`, nothing else, and `changelog/` holds only record directories;
- the directory is `<UTC day of published_at>-<project.name>-<key>`, the key being the tag, the milestone or `revived`;
- `thumb` is `thumb.png` exactly when the picture is there, and the picture is a PNG of 2400×1260 or 1200×630, at most 2 MiB;
- one `project.name` belongs to one `repository_id`, across all records;
- with `PUB_CHANGELOG` in the environment, every record whose publisher is not `manual` is admitted for its `repository_id`. Without the variable the admission is not checked, with a note; `--gate required` makes that a failure, as it should be in CI.

It prints `changelog: <n> records, <m> projects` and exits 0, or lists the problems on stderr and exits 1; a usage error exits 2. The action runs the same functions on the record it is about to write, so a publication that passes the action passes the check.

`examples/changelog/` is a changelog as the action writes it, a release with its picture and a hand-written milestone, kept current by the action's tests: a changelog repository can test its own build on it.

## Versions of the writers and of the check

A changelog repository's check must take everything a writer it still admits can write: a workflow lives in every old tag of a project and can run again years later, with the version of the action it pinned, for a release that was never announced. The registry admits repositories, not versions.

- A rule that a writer still admitted can break comes with a new `schema` number, never inside an existing one; the check of a version takes each record by its number. The changelog repository moves to the version whose check takes both numbers first, and only then a project moves to the version that writes the new one.
- A rule no writer can break, such as a key every version writes, may be required in place, after every record the changelog repository holds is checked against it.
- Before 1.0, a change that a changelog repository must follow, such as a new required field, a narrower rule or a new type, is a new minor version of the action.

v0.1.2 is the one exception: it made `schema: 1` stricter in place, in a patch, while the action was used by one changelog repository and two projects. What v0.1.2 writes passes the schema of v0.1.0, and what v0.1.0 or v0.1.1 writes passes the schema of v0.1.2 as long as the project's website and its `notes-url` are plain https URLs with a host name. A late announcement from an old tag after the website changed to another form would fail the check; that record is then fixed by hand.

## The gate

An organization variable `PUB_CHANGELOG` holds a JSON object of project name to repository id. It is shared with the changelog repository alone (`visibility: selected`), for example:

```json
{"tool":123456789}
```

The action reads it with the token of the run, from the organization variables shared with the changelog repository, on every attempt of a publication. A project is admitted when its name maps to the id of the repository that runs the release. Because the gate keys on the id, a moved or renamed repository stays admitted.

A name in a changelog belongs to one repository for good. Its records keep it: the check refuses one name of two repositories, and the action refuses to publish a name whose records are of another repository. A new repository takes another name.

The gate states intent and stops mistakes. It is not an access boundary: anyone who can mint a token for the changelog repository can write past it.

### Admit a project

A refused project gets the command that admits it, in the error of its run. The owner of the changelog repository's organization runs it with their own `gh`. For a project `tool` of `acme/tool` and a changelog repository `acme/changelog`:

```sh
id="$(gh api repos/acme/tool -q .id)" && v="$(gh variable get PUB_CHANGELOG --org acme)" && v="$(printf '%s' "$v" | jq -ce --arg p tool --argjson id "$id" '. + {($p): $id}')" && gh api -X PATCH orgs/acme/actions/variables/PUB_CHANGELOG -f value="$v" && gh variable get PUB_CHANGELOG --org acme | jq -e --arg p tool --argjson id "$id" '.[$p] == $id'
```

It reads the registry, adds the pair, writes the value back with `PATCH`, which leaves the repositories the variable is shared with as they are, and reads it again to show the pair is there after the write. The read-back does not make two edits at once safe: GitHub has no conditional write of a variable, so one owner edits the registry at a time. Every step must succeed before the next, so an empty read never overwrites the registry. When the changelog repository has no `PUB_CHANGELOG` shared with it, the refusal prints two commands instead: one that shares the organization's variable with it, and one that creates the variable with the first project when there is none.

Then rerun the failed job: `gh run rerun <run-id> --failed`.

### Administer the registry

A variable and a commit cannot change together, and the variable has no conditional write. The check of the changelog repository holds only when the registry is changed this way:

- One owner edits the registry at a time.
- The registry is changed only while no publication of the names it changes runs and none can start: the owner sees that the project's release workflows are idle and, for a project they do not run themselves, takes the Releaser credentials from it first. The action reads the gate again on each attempt, which narrows what a slip can do and does not replace the rule.
- To end a publisher, in this order: stop and drain its publications as above; a commit that takes its records over, each with `publisher: "manual"`; `changelog-action check --gate required` on `main` with the candidate value of the variable in the environment; then the removal of the name from the variable.
- A name is never given to another repository while its records stand.

If a publication slips between these steps, the check fails on its record until that record is taken over too. The procedure prevents it; nothing in the code can.

## The GitHub App

A GitHub App installed on the changelog repository, with the repository permissions Contents: write and Variables: read. Its key is available to the projects as secrets, and each project's changelog job mints a token of it for the changelog repository, without `permission-*` inputs, so that the token inherits Variables: read.

## Privacy

A changelog repository may be private. The log of a project's job is public, so it carries only the record, which comes from the public project; the decision, with the path of this project's record and the commit id; and the errors of `cue vet`. A refusal for a name held by another repository names neither that repository nor its record. It never carries the registry, the rest of the tree under `changelog/` or a response body of the changelog repository's API, and the gate's messages are fixed strings.
