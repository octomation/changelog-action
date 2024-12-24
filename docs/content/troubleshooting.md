---
title: Troubleshooting
description: Every refusal, warning and notice of changelog-action, quoted, with what causes it and how to fix it.
---

# Troubleshooting

A refusal is one `::error::` line, and the step exits 1; a usage error exits 2. Nothing is written to the changelog repository before the last check has passed, so after a fix, rerun the failed job: `gh run rerun <run-id> --failed`. The messages below use a project `tool` of `acme/tool`, a tag `v1.2.3` and a changelog repository `acme/changelog`.

## The showcase

Before the gate, `publish` reads `hugs.json` of the changelog repository at the head of `main`, on every attempt:

| Message | Fix |
|:--|:--|
| `acme/changelog has no hugs.json: it is not a showcase of the Hugs contract; its owner adds hugs.json of type changelog first` | The owner adds `hugs.json` (see [the changelog repository](/changelog-repository/#hugsjson)), or `catalog-repository` names the wrong repository. |
| `acme/changelog is a showcase of type brew, not changelog; set catalog-repository to a changelog repository` | `catalog-repository` names a showcase of another type; a value outside the five types reads `of no known type`. |
| `acme/changelog accepts contract 0, older than contract 1 this action writes; the changelog repository moves to a version of Hugs that reads contract 1 first` | The owner moves the repository to a version of Hugs that reads the contract, then raises `schema`. |
| `acme/changelog: the schema of hugs.json is not a contract number; the owner has to look at it` | `schema` in `hugs.json` must be a whole number, the newest contract the repository accepts. |
| `acme/changelog: hugs.json is not JSON; the owner has to look at it` | The owner fixes the file; `is not a file` when it is a directory. |
| `acme/changelog: hugs.json could not be read (500); run the job again` | Rerun the job. |

## The gate

### The changelog repository does not admit the project

```text
acme/changelog does not admit tool from acme/tool. The owner admits it: id="$(gh api repos/acme/tool -q .id)" && v="$(gh variable get PUB_CHANGELOG --org acme)" && v="$(printf '%s' "$v" | jq -ce --arg p tool --argjson id "$id" '. + {($p): $id}')" && gh api -X PATCH orgs/acme/actions/variables/PUB_CHANGELOG -f value="$v" && gh variable get PUB_CHANGELOG --org acme | jq -e --arg p tool --argjson id "$id" '.[$p] == $id'. Then run the job again.
```

`PUB_CHANGELOG` has no entry for the project. The owner of the changelog repository's organization runs the printed command with their own `gh`: it adds the project, writes the value back with `PATCH`, which leaves the repositories the variable is shared with as they are, and reads the variable back to show the entry is there after the write. One owner edits the registry at a time: the read-back does not make two edits at once safe. Then rerun the failed job.

### No PUB_CHANGELOG

```text
acme/changelog has no PUB_CHANGELOG shared with it, so it admits no project. If acme has PUB_CHANGELOG, its owner shares it with the changelog repository: gh api -X PUT orgs/acme/actions/variables/PUB_CHANGELOG/repositories/$(gh api repos/acme/changelog -q .id). If it has none, the owner creates it with the first project: id="$(gh api repos/acme/tool -q .id)" && cid="$(gh api repos/acme/changelog -q .id)" && v="$(jq -cn --arg p tool --argjson id "$id" '{($p): $id}')" && gh api -X POST orgs/acme/actions/variables -f name=PUB_CHANGELOG -f value="$v" -f visibility=selected -F "selected_repository_ids[]=$cid" && gh variable get PUB_CHANGELOG --org acme | jq -e --arg p tool --argjson id "$id" '.[$p] == $id'. Then run the job again.
```

The organization has no such variable, or it is not shared with the changelog repository. If it exists, the first command shares it with the changelog repository too, leaving the others it is shared with; then rerun the job, and if the project is not in it yet, the next refusal prints the command that adds it. GitHub refuses the first command with 409 for a variable shared with all private repositories and not with selected ones: change its repository access to selected repositories in the organization's settings first. If it does not exist, the second command creates it with this project, shared with the changelog repository alone; GitHub refuses it for a variable that exists, so it never overwrites one.

### The name belongs to another repository

```text
acme/changelog admits tool for another repository, not acme/tool; a name in a changelog belongs to one repository for good: set the project input to another name
```

The name maps to another repository id. A name in a changelog belongs to one repository for good, so set the `project` input to another name.

### The variable is malformed

```text
acme/changelog: PUB_CHANGELOG is not valid JSON; the owner fixes the variable
acme/changelog: PUB_CHANGELOG is not a JSON object of project name to repository id; the owner fixes the variable
acme/changelog: PUB_CHANGELOG holds a value that is not a repository id; the owner fixes the variable
```

The owner fixes the value: a JSON object whose values are positive integers.

### The variables cannot be read

```text
acme/changelog: the token cannot read the organization variables shared with it (403); grant the App the repository permission Variables: read and mint the token without permission-* inputs, or wait out a rate limit, then run the job again
acme/changelog: the organization variables are not readable (404); install the App on it, then run the job again
acme/changelog: the organization variables could not be read (500); run the job again
```

The gate never publishes unchecked. A 401 or 403: the App lacks Variables: read, or the token step narrows the token with a `permission-*` input, or a rate limit. A 404: the App is not installed on the changelog repository. Fix it, or wait, and rerun.

## The release

| Message | Fix |
|:--|:--|
| `acme/tool: no tag v1.2.3` | Push the tag, or pass the right `source-tag`. |
| `acme/tool v1.2.3: a lightweight tag; release tags must be annotated and signed` | Release from an annotated, signed tag. |
| `acme/tool v1.2.3: the tag signature is not verified (unsigned); release tags must be signed` | Sign the tag with a key GitHub verifies; the reason in brackets is GitHub's. |
| `acme/tool v1.2.3: the ref points at the tag object of v1.2.2` | The tag object names another tag; tag again. |
| `acme/tool v1.2.3: the tag object <sha> not found` | GitHub did not return the tag object the ref points at; rerun the job. |
| `acme/tool v1.2.3: the tag must point at a commit` | Tag a commit. |
| `acme/tool v1.2.3 points at <sha>, but the workflow runs on <sha>` | The tag points at another commit than the one the workflow runs on; announce it by a dispatch from `main`, which announces the tag as it is. |
| `acme/tool: no published release v1.2.3; run the changelog job after the release is published` | Put the job after the job that publishes the release (`needs`). |
| `acme/tool v1.2.3: the release is a draft; publish it first` | Publish the release, then rerun. |
| `acme/tool v1.2.3: the release has no publication time` | Publish the release, then rerun. |
| `acme/tool: the repository is not readable with the github-token` | Pass a `github-token` that reads the repository. |
| `acme/tool has id <id>, but the workflow runs in repository <id>` | Run the action in the repository whose release it announces. |

## The release note

| Message | Fix |
|:--|:--|
| `acme/tool v1.2.3: no release note docs/content/changelog/v1.2.3.md; set the note input to where the project keeps it` | Commit the note before the tag, or set `note`. |
| `acme/tool v1.2.3: docs/content/changelog/v1.2.3.md is not a file` | Point `note` at a file. |
| `acme/tool: blob <sha> of docs/content/changelog/v1.2.3.md not found` | GitHub did not return a file over 1 MB, the note or the picture; rerun the job. |
| `…: no heading; the note starts with "# v1.2.3 — Slogan."` | Add the heading. |
| `…: the heading "<heading>" is not "v1.2.3 — Slogan."` | Start the heading with the tag and a dash. |
| `…: the heading has no slogan after "v1.2.3 —"` | Write the slogan. |
| `…: the slogan "<slogan>" is <n> characters, the limit is 48` | Shorten the slogan. |
| `…: the title "<title>" of the front matter differs from the heading "<heading>"` | Make `title` equal the heading, or drop it. |
| `…: the description is <n> characters, the limit is 400` | Shorten the description. |
| `…: description must be a plain one-line value, not <value>` | No block scalars (`>`, `\|`), lists, `null` or `~`; write one line. |
| `…: description is not a valid double-quoted string; use single quotes or escape it` | Fix the quotes. |
| `…: description holds a control character` | Remove it. |

`…` stands for `acme/tool v1.2.3 docs/content/changelog/v1.2.3.md`; the last three hold for `title` as well.

The note is read at the commit of the tag, so check it before you tag: a project's own release check can refuse a slogan over 48 characters.

## The contract

```text
the announcement does not pass #ChangelogVersion of schema/hugs/:
<the errors of cue vet>
```

The announcement broke a rule that the checks above do not cover; the errors of `cue vet` name the field.

```text
cue v0.18.0 has no pinned build for <platform>/<arch>; run the job on Linux or macOS
```

Run the job on Linux or macOS. When the runner has no cue v0.18.0, the action downloads it, and refuses a download that fails or does not match its pinned sha256:

```text
downloading cue_v0.18.0_linux_amd64.tar.gz: <status>
cue_v0.18.0_linux_amd64.tar.gz: sha256 <sum> is not the pinned <sum>
```

Rerun the job; if the sum keeps differing, the release archive of cue changed, and the action's pin needs a look.

## The changelog repository

| Message | Fix |
|:--|:--|
| `acme/changelog already announces tool v1.2.3 in history/tool/<day>-v1.2.3.json, from another release; the announcement is frozen, the owner edits it by hand` | The announcement names another commit or repository. Only the owner of the changelog repository edits it. |
| `acme/changelog holds 2 announcements of tool v1.2.3; the owner has to look at it` | The owner keeps one. |
| `acme/changelog: history/tool/<day>-v1.2.3.json is not a readable announcement; the owner has to look at it` | The owner fixes or removes the file. |
| `acme/changelog holds announcements of tool from another repository, not acme/tool; a name in a changelog belongs to one repository for good: set the project input to another name` | An announcement of any kind, a hand-written one too, gives the name to another repository id. Set the `project` input to another name. |
| `acme/changelog: the announcements of the name tool could not be read (403); run the job again` | An announcement under `history/tool/` could not be read, by a rate limit or a failure of the API. Rerun the job. |
| `the announcement does not pass the check of a changelog repository: <problems>` | The announcement breaks a rule of [`changelog-action check`](/changelog-repository/#the-check); the problems name it. |
| `acme/changelog: no main branch, or the token can't read it` | Create `main`, or fix the token. |
| `acme/changelog: commit <sha> not found` | GitHub did not return the head of `main`; rerun the job. |
| `acme/changelog: history is not a directory; the owner has to look at it` | The owner fixes `history`; the same for `history/tool`. |
| `acme/changelog: history/ is too large to list; the owner has to look at it` | The GitHub API truncated the listing of `history/` or `history/tool/`. |
| `main of acme/changelog kept moving; 5 attempts failed, run it again` | Rerun the job. |

An API failure of the changelog repository carries the method, the path and the status only, never a response body.

## Usage errors

| Message | Fix |
|:--|:--|
| `the action needs the input(s): token, catalog-repository` | Pass the inputs. |
| `command must be publish or check or link, not announce` | Use `publish` or `check`. |
| `the caller repository acme is not owner/name` | `GITHUB_REPOSITORY` is not `owner/name`; run the action in a GitHub Actions workflow. |
| `dry-run must be true or false, not yes` | Use `true` or `false`. |
| `catalog-repository acme-changelog is not owner/name` | Write `owner/name`. |
| `project Tool_X is not kebab-case; set the project input` | Set `project` to a kebab-case name. |
| `tag main: release tags look like vX.Y.Z` | On a dispatch from `main`, pass the tag as the input `tag`. |
| `kind tool is not one of cli, app, action, service, library, research, catalog, template, site` | Use one of the kinds. |
| `notes-url http://example.com/v1.2.3/ is not a plain https URL with a host` | Use https, a host name and the plain characters: no quotes, angle brackets, backslashes, spaces or user info. |
| `links is not JSON: give the JSON array that the jobs link of cd.hub.yml collect` | Pass the array, or nothing. |
| `links must be a JSON array of links, one for each channel of the release` | Pass an array; `links[0] is not a JSON object` names an item that is not an object. |
| `links holds two links of type brew to acme/homebrew-tap; one channel of a type goes into one showcase` | Keep one link for each type and showcase. |
| `links does not pass #Neighbors of schema/hugs/: <the errors of cue vet>` | A link of no form the contract knows, or with an address or a command in it; the errors name the field. |
| `catalog-repository https://changelog.example.org is not owner/name; link names the changelog repository the channel publishes into` | `link` needs `catalog-repository` as `owner/name`. |

## command: check

`command: check` refuses what a release would be refused for, and what it would announce without:

| Message | Fix |
|:--|:--|
| `docs/content/changelog/v1.2.3.md: no release note for v1.2.3` | Write the note in the workspace, or set `note`. |
| `docs/public/thumb.png: no picture; set the thumb input to where the project keeps it, or to empty for none` | Commit the picture, or set `thumb` to empty. |
| `docs/public/thumb.png: 1200x600 is not 2400x1260 or 1200x630` | Render the picture at 2400×1260. |
| `tag main: check takes a stable release tag, vX.Y.Z` | Pass the tag. |
| `the record of v1.2.3 would not pass #ChangelogVersion of schema/hugs/: <the errors of cue vet>` | The errors name the field. |

The rules of the note and the usage errors are those of a publication, above. A card that the contract would refuse is a warning here too, as in a publication.

## command: link

`link` says in its log why it gives no link, and the step stays green:

| Message | What to do |
|:--|:--|
| `changelog link: none, v1.2.3-rc.1 is not a stable release tag, vX.Y.Z` | A prerelease or a branch: the neighbours get no link for it. |
| `changelog link: none, acme/tool is not public` | A private or internal repository gives the neighbours nothing. |
| `changelog link: none, acme/tool has no published release v1.2.3` | `link` runs after the release; a draft or a prerelease on GitHub gives no link either. |
| `changelog link: none, docs/content/changelog/v1.2.3.md: no release note for v1.2.3` | Write the note before the tag, or point `note` at it. |
| `docs/content/changelog/v1.2.3.md: the slogan "." … the link goes without it` | A warning: the link has `slogan: null`. Give the heading a slogan. |

Without `notes-url` the link still comes, with `notes: null`. A note that breaks [the rules](/project/#the-release-note), a `notes-url` of another form, a missing or malformed `catalog-repository` or `project`, or a repository the `github-token` cannot read fail the step with the same messages as `check`; `continue-on-error` keeps the publications going without the link.

`changelog-action connect` refuses to change a `cd.hub.yml` whose markers `# hub:links begin` and `# hub:links end` are not one pair, whose region is not closed or is there twice, or when it has no changelog repository: `--catalog-repository` names it, or the region keeps it. It names the problem and changes nothing.

## Warnings and notices

These don't fail the job.

| Message | What it means |
|:--|:--|
| `acme/tool v1.2.3: no docs/public/thumb.png; the announcement goes without a picture` | Commit the picture before the next release, or set `thumb` to empty for none. |
| `acme/tool v1.2.3: docs/public/thumb.png is not a file; the announcement goes without a picture` | Point `thumb` at a file. |
| `acme/tool v1.2.3: docs/public/thumb.png: 1200x600 is not 2400x1260 or 1200x630; the announcement goes without a picture` | Render the picture at 2400×1260. Other problems: `not a PNG`, `not a PNG (IHDR size out of range)`, `larger than 2 MiB`. |
| `acme/tool: the emoji ℹ️ of the description is not one the schema takes; the card goes without one` | Use another emoji in the repository description. |
| `acme/tool: the description on GitHub does not start with an emoji; the card goes without one` | Write the description as `<emoji> <what it is>`. |
| `acme/tool: the description on GitHub holds a control character; the card goes without it` | Rewrite the description in plain text. |
| `acme/tool: the website "<url>" is not a plain https URL with a host; the card goes without one` | Set the website of the repository to such a URL; the name then leads to the website again. |
| `history/tool/<day>-v1.2.3.json differs from this run's announcement; it stays as it is` | Someone edited the announcement by hand; nothing was written. |
| `acme/changelog already announces tool v1.2.3` | The announcement is there; nothing was written. |
| `links: the link of type changelog to acme/changelog is the changelog repository itself; the announcement goes without it` | The links of the release name this changelog repository; the announcement keeps the others. |
| `v1.2.3-rc.1 is a prerelease: only stable releases are announced` | A prerelease tag; nothing was read or written. |
| `acme/tool v1.2.3 is a prerelease on GitHub: only stable releases are announced` | The GitHub release is marked as a prerelease. |
