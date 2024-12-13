---
title: Why it works this way
description: The decisions behind changelog-action — a job after the release, a record instead of a hand-written entry, one schema the action owns, a gate keyed on the repository id, a public log of a private repository, canonical bytes, frozen records and tags that never move.
---

# Why it works this way

## A job of its own, after the release

The announcement is a job of the release workflow that runs after the release is published. If the announcement fails, that job is rerun alone: the release stays as it is. A tag released before the job existed is announced by a dispatch from `main` with the tag.

## A record, not a hand-written entry

Nobody writes the announcement by hand. The record is built from what the project already keeps at the tag: the slogan from the heading of its release note, the description from its front matter, its picture, and its card from the description of the repository on GitHub. The changelog repository builds its feed from the records.

The body of the release note is not announced: the record links to the GitHub release, and to the note on the project's own site when `notes-url` says where.

## One schema, owned by the action

The action owns the record format, `schema/changelog.cue`, the contract with every changelog repository and with every project. The action checks every record against it with cue itself before writing it, and a changelog repository runs the check the package ships, `changelog-action check`, at the version it pins: the rules live in one place, and what passes the action passes the changelog repository. A change that a changelog repository must follow is a new minor version before 1.0; v0.1.2, which made the schema stricter in place, is the one exception, see [the changelog repository](/changelog-repository/#versions-of-the-writers-and-of-the-check).

## A gate keyed on the repository id

A changelog repository admits a project by one organization variable, `PUB_CHANGELOG`, project name to repository id. Because it keys on the id, a moved or renamed repository stays admitted. A refusal prints the command that admits the project, and only an owner of the changelog repository's organization runs it, with their own `gh`.

A gate that cannot be read refuses too: the gate never publishes unchecked, and the job can be rerun. The gate is read on every attempt of a publication, at the head the commit goes on.

A name in a changelog belongs to one repository for good. The records keep the name, so it is never given to another repository while they stand; the action refuses a name whose records are of another repository before it writes.

The gate states intent and stops mistakes. It is not an access boundary: anyone who can mint a token for the changelog repository can write past it.

## A private changelog repository, a public log

A changelog repository may be private, while the log of a project's job is public. So the log carries only the record, which comes from the public project, the decision with the path of this project's record and the commit id, and the errors of `cue vet`. The client of the changelog repository's API keeps response bodies out of its errors, and the gate's messages are fixed strings.

## The same bytes on every run

The record's bytes are canonical: two runs of one release write the same bytes. A rerun finds its record on any day and changes nothing. A record that someone has edited by hand stays as it is, with a warning.

## Frozen records

A record of the tag from another commit or repository is frozen: the action refuses, and only the owner of the changelog repository edits it.

## Tags that never move

A release of the action is a signed tag `vX.Y.Z`, never moved or deleted, and there is no floating major tag. The `publisher` of a record is the action's own version from `package.json`, whatever ref a workflow pins.
