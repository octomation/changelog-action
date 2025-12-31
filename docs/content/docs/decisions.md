---
title: Why it works this way
description: The decisions behind changelog-action — a job after the release, a record instead of a hand-written entry, the contract of Hugs with facts only, a gate keyed on the repository id, a public log of a private repository, canonical bytes, frozen records and tags that never move.
---

# Why it works this way

## A job of its own, after the release

The announcement is a job of the release workflow that runs after the release is published. If the announcement fails, that job is rerun alone: the release stays as it is. A tag released before the job existed is announced by a dispatch from `main` with the tag.

## A record, not a hand-written entry

Nobody writes the announcement by hand. The record is built from what the project already keeps at the tag: the slogan from the heading of its release note, the description from its front matter, its picture, and its card from the description of the repository on GitHub. The changelog repository builds its feed from the records.

The body of the release note is not announced: the record links to the GitHub release, and to the note on the project's own site when `notes-url` says where.

## One schema, owned by the action

Until v0.2.1 the action owned the record format, `schema/changelog.cue`, the contract with every changelog repository and with every project. The action checked every record against it with cue itself before writing it, and a changelog repository ran the check the package ships, `changelog-action check`, at the version it pinned: the rules lived in one place, and what passed the action passed the changelog repository.

## The contract of Hugs, facts only

Since v0.2.2 the form is the contract of Hugs, number 1: one CUE package in `octolab/hugs` that every channel action and every showcase of the family share, kept unchanged in the action's `dist/schema/hugs/`. The contract changes in Hugs. An optional field keeps the number, so existing records remain valid. Older validators reject unknown keys, so upgrade readers before publishing a new field. The check the package ships still lives in one place, and what passes the action passes the changelog repository.

An announcement holds facts, never the address of a page or a command: the site of a showcase is written once, in its own `hugs.json`, and Hugs builds pages, commands and the links to neighbours from the facts. So an announcement is `history/<project>/<day>-<key>.json`, the layout every showcase shares, and it keeps the links of the other channels of the same release as `neighbors`, as the publisher passed them.

The action reads `hugs.json` of the changelog repository before it writes, and refuses a repository that is not a showcase of type `changelog` or accepts an older contract: it never writes a form the repository cannot read yet.

## A gate keyed on the repository id

A changelog repository admits a repository to publish by one organization variable, `PUB_CHANGELOG`, repository id to `owner/repo`, such as `{"1480960522": "octomation/changelog-action"}`. The id is the key and the whole check: a moved or renamed repository stays admitted, and the value is there for the people who read the variable. A refusal prints the command that admits the repository, and only an owner of the changelog repository's organization runs it, with their own `gh`.

A gate that cannot be read refuses too: the gate never publishes unchecked, and the job can be rerun. The gate is read on every attempt of a publication, at the head the commit goes on.

The gate admits and does nothing else; it holds no project names. A name in a changelog belongs to one repository, and that is the changelog repository's own rule, kept in a file of its own, `ownership.yml`, in git history like `CODEOWNERS`: one line per project, the repository id that holds it and its `owner/repo` for people. The first publication claims a name, a maintainer may reserve one by hand, and only removing the line frees it, so a name is never given to another repository by accident: not when its announcements are taken over or removed, not when a key leaves the gate. Reading the holder off the announcements would let a name go free with its last announcement, and would read every announcement on every publication. One repository may hold several projects. The check of the changelog repository refuses an announcement that disagrees with its line, and the action refuses a name whose line is another repository's before it writes. The check reads no variable, so the build of a changelog repository needs none.

The gate states intent and stops mistakes. It is not an access boundary: anyone who can mint a token for the changelog repository can write past it.

## A private changelog repository, a public log

A changelog repository may be private, while the log of a project's job is public. So the log carries only the announcement, which comes from the public project and its workflow, the decision with the path of this project's announcement and the commit id, and the errors of `cue vet`. The client of the changelog repository's API keeps response bodies out of its errors, and the gate's messages are fixed strings.

## Zero-network check before the release

`command: check` and `changelog-action preview` make zero network calls: they read repository metadata from an explicit local JSON input (`event-file` or `repository-file`), read the release note and picture from the working copy, and validate `#ChangelogVersion` in pure JavaScript without downloading `cue`. Keeping `check` pure and offline avoids shared-runner GitHub API rate limits and ensures PR checks never depend on a changelog repository's availability; `PUB_CHANGELOG` admission and `ownership.yml` stay enforced fail-closed in `publish` and `vet`.

## The same bytes on every run

The announcement's bytes are canonical: two runs of one release write the same bytes. A rerun finds its announcement on any day and changes nothing (except claiming a missing line or relabeling a stale `owner/repo` in `ownership.yml` in a commit of its own). An announcement that someone has edited by hand stays as it is, with a warning.

## Frozen records

An announcement of the tag from another commit or repository is frozen: the action refuses, and only the owner of the changelog repository edits it.

## Tags that never move

A release of the action is a signed tag `vX.Y.Z`, never moved or deleted, and there is no floating major tag. The `written_by` of an announcement is the action's own version from `package.json`, whatever ref a workflow pins.
