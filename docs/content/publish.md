---
title: What the action does
description: The steps of a changelog-action publication — the inputs, the release, the release note, the picture, the card, the schema and the check, the gate and the holder of the name at each attempt, the decision against the changelog repository, the commit, a race on main, a dry run and the outputs.
---

# What the action does

One run announces one release of the repository that runs the workflow: it builds the record of the release from the project at the tag and writes it, with the picture, into `main` of the changelog repository. There is no clone and no branch: everything goes through the GitHub API. Every check comes before the first write; the order below is the order of `scripts/publish.mjs`.

## 1. The inputs

`token`, `catalog-repository` and the tag (`tag`, or `source-tag` when it is empty) are required, and `dry-run` is `true` or `false`. `catalog-repository` is `owner/name`. The project's name is the `project` input, or the repository's name in lower case, and must be kebab-case.

A prerelease tag, `vX.Y.Z-…`, ends the run here, before anything is read: the decision is `skip`, with a notice. Any other tag that isn't `vX.Y.Z` is a usage error, and so is a `kind` that isn't one of `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template` or `site`. A usage error exits 2.

## 2. The release

With `github-token`, the action reads the repository and checks that its id is the id of the repository the workflow runs in. Then it checks the tag and the release:

- the tag exists and is annotated, not lightweight;
- the tag object names the same tag and points at a commit;
- its signature is verified by GitHub;
- when the workflow runs on the tag itself, the tag points at the commit the workflow runs on; a dispatch from `main` announces the tag as it is;
- the GitHub release of the tag is published, not a draft, and has a publication time.

A release marked as a prerelease on GitHub is skipped, with a notice. The publication time, to the second in UTC, is the record's `published_at`, and its day is the date in the path.

## 3. The project at the tag

Everything else is read at the commit the verified tag points to, not at the tag: a tag that moves after the check cannot mix two releases in one record.

- **The release note**, the `note` input with `{tag}` replaced: the slogan from its first level-one heading and the description from its front matter. A missing note, or a note that breaks a rule, is refused; [What a project provides](/project/#the-release-note) lists the rules.
- **The picture**, the `thumb` input: a PNG of 2400×1260 or 1200×630, at most 2 MiB. A missing picture, or one that fails the check, is left out with a warning; an empty `thumb` asks for none.
- **The card**, from the description of the repository on GitHub: the emoji and the text. The repository's website becomes the project's `url` when it is a plain https URL with a host name, as the schema's `#URL` takes it and the URL parser reads it. What the schema would refuse is left out with a warning, never refused: an emoji it does not take, a description with a control character, a website of another form.
- **The kind**: the `kind` input, or `action` for a repository named `*-action`, else none.
- **The notes link**: `notes-url` with `{tag}` replaced, which must be a plain https URL with a host name; another one is a usage error.

## 4. The schema and the check

The record is checked before anything is written. First by the rules a changelog repository checks with [`changelog-action check`](/changelog-repository/#the-check), the same functions: the directory, the files and the picture. Then against `#Release` of `schema/changelog.cue` with cue v0.18.0:

```sh
cue vet -c -d '#Release' schema/changelog.cue index.json
```

The action uses the runner's `cue` when it is that version; otherwise it downloads the pinned release for Linux or macOS and checks it against its sha256. A record that fails is refused with the errors of `cue vet`.

## 5. The gate

With `token`, the action reads the organization variables shared with the changelog repository and looks for `PUB_CHANGELOG`, a JSON object of project name to repository id. The project is admitted when its name maps to the id of the repository that runs the release.

Anything else refuses: no such variable, a value that isn't such an object, the name missing or mapped to another id, or variables that can't be read. A refusal of an unknown project ends with the command that admits it. [The changelog repository](/changelog-repository/#the-gate) explains the variable, and [Troubleshooting](/troubleshooting/#the-gate) quotes every refusal.

The gate is read on every attempt, at the head of `main` the commit will go on (see [a race on main](#8-a-race-on-main)): a name removed from the variable while a run retries is seen.

## 6. The decision

Then, at the same head of `main`, the action lists `changelog/`.

First the holder of the name. It reads the records whose directory starts with `<day>-<project>-`, of every type and by every publisher, hand-written ones too, until one has `project.name` equal to the project. When that record is of another `repository_id`, the run is refused before any write: a name in a changelog belongs to one repository for good, and the changelog repository's check would refuse the new record against the old one. A directory of a longer name, such as `reminders-web` for `reminders`, is read and passed over; a record that is missing or not JSON is passed over too. A read that fails refuses with a fixed message that names no other record; rerun the job.

Then the record of the tag, a directory `<date>-<project>-<tag>` on any day:

| The changelog repository holds | Decision | What happens |
|:--|:--|:--|
| no record of the project and tag | `publish` | one commit with the record and the picture |
| the record of the same release, the same bytes | `unchanged` | nothing; a notice |
| the record of the same release, other bytes | `unchanged` | nothing; a warning that the record differs and stays as it is |
| a record of the tag from another commit or repository | refused | the record is frozen: only the owner of the changelog repository edits it |
| two records of the project and tag, or one without a readable `index.json` | refused | the owner has to look at it |
| records of the name from another repository | refused | set the `project` input to another name |

The same release means the same `repository_id` and `sha`. When the decision is `unchanged`, the `commit` output is the head of `main`.

## 7. The commit

A `publish` writes one commit on `main` of the changelog repository through GitHub's `createCommitOnBranch`, so GitHub signs it:

```text
chore(changelog): announce <project> <tag>

<slogan>

Source: <owner>/<repo>@<sha>
Publisher: octomation/changelog-action@v0.2.1
```

It adds `changelog/<date>-<project>-<tag>/index.json` and, when the project has a picture, `thumb.png` next to it.

## 8. A race on main

The commit names the head it was built on. When `main` moved in between, the action reads it again and decides again, the gate and the holder of the name included, then retries, up to 5 attempts with a growing pause. After the fifth, it refuses and asks for a rerun.

What the action checks at the head before the push is what it can see. It does not make two edits of the registry at once safe, nor a change of `PUB_CHANGELOG` while a release of that project runs: the owner of the changelog repository follows [the procedures of the registry](/changelog-repository/#administer-the-registry).

## 9. A dry run

With `dry-run: true` the action does everything above except the commit: it reads the release, checks the schema, the gate and the holder of the name, logs the record and decides. Before the release exists, a project checks its note and picture with [`command: check`](/reference/#command-check) instead. A dry run that would publish ends with the decision `publish`, `changed` false and an empty `commit`.

## 10. The log and the outputs

The log carries the decision, the record and the size of the picture, the path of the record and the commit id. It never carries the registry, the rest of the tree under `changelog/` or a response body of the changelog repository's API: the changelog repository may be private. Its errors carry the method, the path and the status only.

The outputs are `decision`, `changed`, `commit`, `path` and `project`, and the step summary has one row: the project, the release, the decision and the record. A refusal is one `::error::` line and exits 1; a usage error exits 2. See the [reference](/reference/).
