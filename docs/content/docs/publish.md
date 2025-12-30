---
title: What the action does
description: The steps of a changelog-action publication — the inputs and the neighbours, the release, the release note, the picture, the card, the contract and the check, hugs.json of the changelog repository, the gate and the line of the name in ownership.yml at each attempt, the decision against the changelog repository, the commit, a race on main, a dry run and the outputs.
---

# What the action does

One run announces one release of the repository that runs the workflow: it builds the announcement of the release from the project at the tag and the links of its neighbours, and writes it, with the picture, into `main` of the changelog repository. There is no clone and no branch: everything goes through the GitHub API. Every check comes before the first write; the order below is the order of `scripts/publish.mjs`.

## 1. The inputs

`token`, `catalog-repository` and the tag (`tag`, or `source-tag` when it is empty) are required, and `dry-run` is `true` or `false`. `catalog-repository` is `owner/name`. The project's name is the `project` input, or the repository's name in lower case, and must be kebab-case.

A prerelease tag, `vX.Y.Z-…`, ends the run here, before anything is read: the decision is `skip`, with a notice. Any other tag that isn't `vX.Y.Z` is a usage error, and so is a `kind` that isn't one of `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template` or `site`. A usage error exits 2.

Then the neighbours: `links`, the JSON array the jobs `link` of `cd.hub.yml` collect. A link of any type to the changelog repository itself is left out with a notice, once it passes the check of its form. Input that is not a JSON array of objects, two links of one type to one showcase, or a link that does not pass `#Neighbors` of the contract is a usage error, before any call. Empty `links` is no neighbour.

## 2. The release

With `github-token`, the action reads the repository and checks that its id is the id of the repository the workflow runs in. Then it checks the tag and the release:

- the tag exists and is annotated, not lightweight;
- the tag object names the same tag and points at a commit;
- its signature is verified by GitHub;
- when the workflow runs on the tag itself, the tag points at the commit the workflow runs on; a dispatch from `main` announces the tag as it is;
- the GitHub release of the tag is published, not a draft, and has a publication time.

A release marked as a prerelease on GitHub is skipped, with a notice. The publication time, to the second in UTC, is the announcement's `published_at`, and its day is the day in the file name.

## 3. The project at the tag

Everything else is read at the commit the verified tag points to, not at the tag: a tag that moves after the check cannot mix two releases in one announcement.

- **The release note**, the `note` input with `{tag}` replaced: the slogan from its first level-one heading and the description from its front matter. A missing note, or a note that breaks a rule, is refused; [What a project provides](/project/#the-release-note) lists the rules.
- **The picture**, the `thumb` input: a PNG of 2400×1260 or 1200×630, at most 2 MiB. A missing picture, or one that fails the check, is left out with a warning; an empty `thumb` asks for none.
- **The card**, from the description of the repository on GitHub: the emoji and the text. The repository's website becomes the project's `url` when it is a plain https URL with a host name, as the contract's `#URL` takes it and the URL parser reads it. The shared card rules normalize whitespace and report rejected fields. A leading token that fails the emoji rule remains part of the description, and the emoji field stays empty.
- **The kind**: the `kind` input; else the repository on GitHub as it is at the run, like the card, not at the tag: the Template flag (`template`) or the one topic `kind--<kind>`; else `action` for a repository named `*-action`; else none. See [the kind](/project/#the-kind).
- **The notes link**: `notes-url` with `{tag}` replaced, which must be a plain https URL with a host name; another one is a usage error.

## 4. The contract and the check

The announcement is checked before anything is written. First by the rules a changelog repository checks with [`changelog-action check`](/changelog-repository/#the-check), the same functions: the path and the picture. Then against `#ChangelogVersion` of `dist/schema/hugs/`, the package of the contract of Hugs, with cue v0.18.0:

```sh
cue vet -c -d '#ChangelogVersion' dist/schema/hugs/*.cue history/<project>/<day>-<tag>.json
```

The action uses the runner's `cue` when it is that version; otherwise it downloads the pinned release for Linux or macOS and checks it against its sha256. An announcement that fails is refused with the errors of `cue vet`.

## 5. The showcase and the gate

With `token`, the action first reads `hugs.json` at the root of the changelog repository, at the head of `main`. It refuses when there is none, when its `type` is not `changelog`, or when its `schema`, the newest contract the repository accepts, is older than the contract the action writes. [Troubleshooting](/troubleshooting/#the-showcase) quotes every refusal.

Then it reads the organization variables shared with the changelog repository and looks for `PUB_CHANGELOG`, a JSON object of repository id to `owner/repo`, such as `{"1480960522": "octomation/changelog-action"}`. The repository that runs the release is admitted when its id is a key, whatever project it announces. The value decides nothing: when it no longer names the repository, moved or renamed, the run goes on with a warning titled `PUB_CHANGELOG` and the command that brings the value up to date.

Anything else refuses: no such variable, a value that isn't such an object, a key that is not a repository id or a value that is not `owner/repo` (a gate of the earlier form, project name to id, among them), the id missing, or variables that can't be read. A refusal of an unknown repository ends with the command that admits it. [The changelog repository](/changelog-repository/#the-gate) explains the variable, and [Troubleshooting](/troubleshooting/#the-gate) quotes every refusal.

`hugs.json` and the gate are read on every attempt, at the head of `main` the commit will go on (see [a race on main](#8-a-race-on-main)): a key removed from the variable while a run retries is seen.

## 6. The decision

Then, at the same head of `main`, the action lists `history/<project>/`.

First the name. The action reads [`ownership.yml`](/changelog-repository/#ownershipyml) at the root of the changelog repository, at the same head, and fails closed: a file that is missing, not of its grammar or not readable refuses before any write.

| The line of the project | What happens |
|:--|:--|
| of another repository id | refused before any write: `<project> is held by <owner/repo> (repository <id>) in ownership.yml`; set the `project` input to another name, or a maintainer moves the line |
| of this repository, with its `owner/repo` | nothing to change |
| of this repository, with a label that no longer names it | the line is rewritten to the current `owner/repo` in the same commit, with a notice |
| none | the publication claims the name: its line is added, sorted, in the same commit as the announcement; a rerun of a release that is announced already claims it in a commit of its own, `chore(changelog): claim <project> in ownership.yml`, with the decision `unchanged` and `changed` true |

Before it claims a name, the action reads every announcement under `history/<project>/`, of every kind and by every writer: one of another `repository_id`, one it cannot parse, or a read that fails refuses, since the showcase would fail its own check. The messages are fixed; a failed read asks to rerun the job.

Then the announcement of the tag, a file `<day>-<tag>.json` of any day:

| The changelog repository holds | Decision | What happens |
|:--|:--|:--|
| no announcement of the project and tag | `publish` | one commit with the announcement and the picture |
| the announcement of the same release, the same bytes | `unchanged` | nothing; a notice |
| the announcement of the same release, other bytes | `unchanged` | nothing; a warning that it differs and stays as it is |
| an announcement of the tag from another commit or repository | refused | it is frozen: only the owner of the changelog repository edits it |
| two announcements of the project and tag, or one that is not readable | refused | the owner has to look at it |

The same release means the same `repository_id` and `sha`. When the decision is `unchanged`, the `commit` output is the head of `main`.

## 7. The commit

A `publish` writes one commit on `main` of the changelog repository through GitHub's `createCommitOnBranch`, so GitHub signs it:

```text
chore(changelog): announce <project> <tag>

<slogan>

Source: <owner>/<repo>@<sha>
Written-by: octomation/changelog-action@v0.5.0
```

It adds `history/<project>/<day>-<tag>.json` and, when the project has a picture, `history/<project>/<day>-<tag>.png` next to it. When it claims the name, or rewrites the label of its line, it writes `ownership.yml` in the same commit, and the body says so before `Source:`: `Claims <project> for <owner>/<repo> in ownership.yml.` or `Rewrites the label of <project> in ownership.yml to <owner>/<repo>.`

## 8. A race on main

The commit names the head it was built on. When `main` moved in between, the action reads it again and decides again, `hugs.json`, the gate and `ownership.yml` included, then retries, up to 5 attempts with a growing pause. After the fifth, it refuses and asks for a rerun. When GitHub returns GraphQL `FORBIDDEN` during the write, the action checks the head again. It retries only when the head has changed and reports the original error when the head is unchanged or cannot be read.

What the action checks at the head before the push is what it can see. It does not make two edits of the registry at once safe, nor a change of `PUB_CHANGELOG` while a release of that repository runs: the owner of the changelog repository follows [the procedures of the registry](/changelog-repository/#administer-the-registry).

## 9. A dry run

With `dry-run: true` the action does everything above except the commit: it reads the release, checks the contract, `hugs.json`, the gate and the line of the name, logs the announcement and decides. Before the release exists, a project checks its note and picture with [`command: check`](/reference/#command-check) instead. A dry run that would publish ends with the decision `publish`, `changed` false and an empty `commit`.

## 10. The log and the outputs

The log carries the decision, the announcement and the size of the picture, the path of the announcement and the commit id. It never carries the registry, `hugs.json`, the rest of `ownership.yml` and of the tree under `history/` or a response body of the changelog repository's API: the changelog repository may be private. Its errors carry the method, the path and the status only.

The outputs are `decision`, `changed`, `commit`, `path` and `project`, and the step summary has one row: the project, the release, the decision and the path of the announcement. Above it, when the run has warnings, comes the block `Needs attention`, one bullet per warning; see [where warnings show](/troubleshooting/#where-warnings-show). A refusal is one `::error::` line and exits 1; a usage error exits 2. See the [reference](/reference/).
