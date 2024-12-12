---
title: The changelog repository
description: What a changelog repository provides to changelog-action — the branch main, the schema pinned as an npm dependency, the gate PUB_CHANGELOG and the command that admits a project, and the GitHub App whose token the projects mint.
---

# The changelog repository

A changelog repository receives the records and builds its feed from them. The action commits to it; the repository follows the action's schema.

## Set up

In this order, by the owner of the changelog repository's organization:

1. Create a GitHub App with the repository permissions Contents: write and Variables: read, and install it on the changelog repository alone.
2. Give its client id and private key to the projects as organization secrets, such as `RELEASER_CLIENT_ID` and `RELEASER_KEY`; a project's changelog job [mints a token](/quick-start/#5-the-job) with them.
3. Pin the schema and vet the records in the repository's own build ([below](#the-schema)).
4. Admit the first project. This creates `PUB_CHANGELOG`, shared with the changelog repository alone; for a project `tool` of `acme/tool` and a changelog repository `acme/changelog`:

   ```sh
   id="$(gh api repos/acme/tool -q .id)" && cid="$(gh api repos/acme/changelog -q .id)" && v="$(jq -cn --arg p tool --argjson id "$id" '{($p): $id}')" && gh api -X POST orgs/acme/actions/variables -f name=PUB_CHANGELOG -f value="$v" -f visibility=selected -F "selected_repository_ids[]=$cid" && gh variable get PUB_CHANGELOG --org acme | jq -e --arg p tool --argjson id "$id" '.[$p] == $id'
   ```

   It fails when the organization already has `PUB_CHANGELOG`, and never overwrites it: share that one with the changelog repository instead, `gh api -X PUT orgs/acme/actions/variables/PUB_CHANGELOG/repositories/$(gh api repos/acme/changelog -q .id)`. A project that is refused before this step prints both commands in its error.

## The branch main

The action commits to the branch `main`, through the GitHub API. A push to it deploys whatever the repository serves.

## The schema

Records follow `schema/changelog.cue` of the action version the repository pins. One way to pin it is an npm dependency on a tag, `"changelog-action": "github:octomation/changelog-action#v0.1.1"`, which installs `schema/` alone and which Dependabot bumps; the lockfile holds the commit.

The repository vets every record with the definition of its type (`#Release`, `#Milestone` or `#Revival`, see [the record](/record/#vet-a-record)) and checks what CUE cannot see:

- the directory name matches the record;
- one project name belongs to one repository id;
- a record whose publisher is not `manual` is admitted by `PUB_CHANGELOG`.

A change of the schema that a changelog repository must follow, such as a new required field, a narrower rule or a new type, is a new minor version of the action before 1.0.

## The gate

An organization variable `PUB_CHANGELOG` holds a JSON object of project name to repository id. It is shared with the changelog repository alone (`visibility: selected`), for example:

```json
{"tool":123456789}
```

The action reads it with the token of the run, from the organization variables shared with the changelog repository. A project is admitted when its name maps to the id of the repository that runs the release. Because the gate keys on the id, a moved or renamed repository stays admitted.

The gate states intent and stops mistakes. It is not an access boundary: anyone who can mint a token for the changelog repository can write past it.

### Admit a project

A refused project gets the command that admits it, in the error of its run. The owner of the changelog repository's organization runs it with their own `gh`. For a project `tool` of `acme/tool` and a changelog repository `acme/changelog`:

```sh
id="$(gh api repos/acme/tool -q .id)" && v="$(gh variable get PUB_CHANGELOG --org acme)" && v="$(printf '%s' "$v" | jq -ce --arg p tool --argjson id "$id" '. + {($p): $id}')" && gh api -X PATCH orgs/acme/actions/variables/PUB_CHANGELOG -f value="$v" && gh variable get PUB_CHANGELOG --org acme | jq -e --arg p tool --argjson id "$id" '.[$p] == $id'
```

It reads the registry, adds the pair, writes the value back with `PATCH`, which leaves the repositories the variable is shared with as they are, and reads it again to confirm the entry survived a concurrent edit. Every step must succeed before the next, so an empty read never overwrites the registry. When the changelog repository has no `PUB_CHANGELOG` shared with it, the refusal prints two commands instead: one that shares the organization's variable with it, and one that creates the variable with the first project when there is none.

Then rerun the failed job: `gh run rerun <run-id> --failed`.

## The GitHub App

A GitHub App installed on the changelog repository, with the repository permissions Contents: write and Variables: read. Its key is available to the projects as secrets, and each project's changelog job mints a token of it for the changelog repository, without `permission-*` inputs, so that the token inherits Variables: read.

## Privacy

A changelog repository may be private. The log of a project's job is public, so it carries only the record, which comes from the public project; the decision, with the path of this project's record and the commit id; and the errors of `cue vet`. It never carries the registry, the rest of the tree under `changelog/` or a response body of the changelog repository's API, and the gate's messages are fixed strings.
