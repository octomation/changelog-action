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

### The changelog repository does not admit the repository

```text
acme/changelog does not admit acme/tool (repository 123456789). The owner admits it: id="$(gh api repos/acme/tool -q .id)" && v="$(gh variable get PUB_CHANGELOG --org acme)" && v="$(printf '%s' "$v" | jq -ce --arg id "$id" --arg r acme/tool 'if type == "object" and (keys | all(test("^[1-9][0-9]*$"))) and all(.[]; type == "string") then . + {($id): $r} else error("PUB_CHANGELOG is not of the form {\"<repository id>\": \"owner/repo\"}, the earlier form perhaps; rewrite it first") end')" && gh api -X PATCH orgs/acme/actions/variables/PUB_CHANGELOG -f value="$v" && gh variable get PUB_CHANGELOG --org acme | jq -e --arg id "$id" '.[$id] != null'. Then run the job again.
```

`PUB_CHANGELOG` has no key for the id of the repository that runs the release. The owner of the changelog repository's organization runs the printed command with their own `gh`: it adds the pair of the id and `acme/tool`, writes the value back with `PATCH`, which leaves the repositories the variable is shared with as they are, and reads the variable back to show the key is there after the write. One owner edits the registry at a time: the read-back does not make two edits at once safe. Then rerun the failed job.

### No PUB_CHANGELOG

```text
acme/changelog has no PUB_CHANGELOG shared with it, so it admits no repository. If acme has PUB_CHANGELOG, its owner shares it with the changelog repository: gh api -X PUT orgs/acme/actions/variables/PUB_CHANGELOG/repositories/$(gh api repos/acme/changelog -q .id). If it has none, the owner creates it with the first repository: id="$(gh api repos/acme/tool -q .id)" && cid="$(gh api repos/acme/changelog -q .id)" && v="$(jq -cn --arg id "$id" --arg r acme/tool '{($id): $r}')" && gh api -X POST orgs/acme/actions/variables -f name=PUB_CHANGELOG -f value="$v" -f visibility=selected -F "selected_repository_ids[]=$cid" && gh variable get PUB_CHANGELOG --org acme | jq -e --arg id "$id" '.[$id] != null'. Then run the job again.
```

The organization has no such variable, or it is not shared with the changelog repository. If it exists, the first command shares it with the changelog repository too, leaving the others it is shared with; then rerun the job, and if the repository is not in it yet, the next refusal prints the command that adds it. GitHub refuses the first command with 409 for a variable shared with all private repositories and not with selected ones: change its repository access to selected repositories in the organization's settings first. If it does not exist, the second command creates it with this repository, shared with the changelog repository alone; GitHub refuses it for a variable that exists, so it never overwrites one.

### The variable is malformed

```text
acme/changelog: PUB_CHANGELOG is not valid JSON; the owner fixes the variable
acme/changelog: PUB_CHANGELOG is not a JSON object; the gate is {"<repository id>": "owner/repo"}; the owner fixes the variable
acme/changelog: PUB_CHANGELOG: a key is not a repository id; the gate is {"<repository id>": "owner/repo"}; the owner fixes the variable
acme/changelog: PUB_CHANGELOG: a value is not an owner/repo string; the gate is {"<repository id>": "owner/repo"}; the owner fixes the variable
```

The owner fixes the value: a JSON object whose keys are repository ids, decimal without a leading zero, and whose values are `owner/repo` strings. A gate of the earlier form, project name to id, gives the message of the key. It is rewritten in one step, with every publisher moved to v0.3.0 together, since v0.2.2 and older refuse the new form with `PUB_CHANGELOG holds a value that is not a repository id`:

```sh-template
( set -e; v="$(gh variable get PUB_CHANGELOG --org acme)"; printf '%s' "$v" | jq -e 'type == "object" and all(.[]; type == "number")' >/dev/null; n="{}"; for id in $(printf '%s' "$v" | jq -r '[.[]] | unique | .[]'); do r="$(gh api repositories/$id -q .full_name)"; n="$(printf '%s' "$n" | jq -c --arg id "$id" --arg r "$r" '. + {($id): $r}')"; done; gh api -X PATCH orgs/acme/actions/variables/PUB_CHANGELOG -f value="$n"; gh variable get PUB_CHANGELOG --org acme | jq -e 'keys | all(test("^[1-9][0-9]*$"))' )
```

It runs in a subshell that stops at the first failure: it refuses a value that is not of the earlier form, takes each id of the earlier values once, writes its current `owner/repo` from `gh api repositories/<id> -q .full_name` as the value, writes the result back with `PATCH`, which keeps the sharing, and reads it again to show every key is an id. A repository that announced under two names gets one key. The command that admits a repository refuses to add to a gate of the earlier form: `PUB_CHANGELOG is not of the form {"<repository id>": "owner/repo"}, the earlier form perhaps; rewrite it first`. An id of a deleted repository stops it at `gh: Not Found (HTTP 404)` with nothing written: the owner drops that name from the old value first, then runs it again.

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
| `acme/changelog: tool is held by acme/other (repository 42) in ownership.yml; choose another name, or a maintainer moves the line` | The line of `tool` in [`ownership.yml`](/changelog-repository/#ownershipyml) gives the name to another repository id, a reservation or a name it published. The gate has no part in it: both repositories may be admitted. Set the `project` input to another name, or a maintainer of the changelog repository moves the line. |
| `acme/changelog: ownership.yml is missing; every showcase holds its names in it` | The changelog repository has no `ownership.yml`. Its owner adds it, seeded from the announcements ([how](/changelog-repository/#ownershipyml)); then rerun the job. |
| `acme/changelog: ownership.yml:3: expected <name>: {"<repository id>": "owner/repo"}` | Line 3 of `ownership.yml` is not of the grammar: a comment, a blank or indented line, a quoted or non-kebab-case name, an id with a leading zero, a label that is not `owner/repo`, or a last line without its newline. The owner fixes it. |
| `acme/changelog: ownership.yml:3: tool is out of order; lines are sorted by name` | The owner sorts the lines bytewise by name. |
| `acme/changelog: ownership.yml:3: tool appears twice` | The owner keeps one line of the name. |
| `acme/changelog: ownership.yml is not a file; the owner has to look at it` | `ownership.yml` is a directory or a link. |
| `acme/changelog: ownership.yml could not be read (500); run the job again` | Rerun the job. |
| `acme/changelog: history/tool/ holds announcements of another repository, but tool has no line in ownership.yml; the showcase is broken, and the owner fixes it first` | The name has no line, so the publication would claim it, but announcements of another repository id are already there: the changelog repository fails its own check. The owner adds the line of the repository that holds the name, or removes those announcements; then rerun the job. |
| `acme/changelog: history/tool/<day>-v1.0.0.json is not a readable announcement, and tool has no line in ownership.yml; the showcase is broken, and the owner fixes it first` | Before it claims a name, the action reads every announcement under `history/tool/`; this one is not JSON or has no repository id. The owner fixes or removes it, or adds the line; then rerun the job. |
| `acme/changelog: the announcements of tool could not be read (403); run the job again` | An announcement under `history/tool/` could not be read before the claim, by a rate limit or a failure of the API. Rerun the job. |
| `the announcement does not pass the check of a changelog repository: <problems>` | The announcement breaks a rule of [`changelog-action check`](/changelog-repository/#the-check); the problems name it. |
| `acme/changelog: no main branch, or the token can't read it` | Create `main`, or fix the token. |
| `acme/changelog: commit <sha> not found` | GitHub did not return the head of `main`; rerun the job. |
| `acme/changelog: history is not a directory; the owner has to look at it` | The owner fixes `history`; the same for `history/tool`. |
| `acme/changelog: history/ is too large to list; the owner has to look at it` | The GitHub API truncated the listing of `history/` or `history/tool/`. |
| `main of acme/changelog kept moving; 5 attempts failed, run it again` | Rerun the job. |

An API failure of the changelog repository carries the method, the path and the status only, never a response body.

## changelog-action check

The check of a changelog repository lists every problem, each on its own line. Those of `ownership.yml`:

| Message | Fix |
|:--|:--|
| `ownership.yml is missing; every showcase holds its names in it` | Add the file, seeded from the announcements: one line per project with the id its announcements carry. |
| `ownership.yml:3: expected <name>: {"<repository id>": "owner/repo"}`, `… is out of order; lines are sorted by name`, `… appears twice` | Fix the line, as for a publication above. |
| `tool has records but no line in ownership.yml` | Add the line of the repository whose id the announcements carry. |
| `history/tool/<day>-v1.0.0.json: repository 42 does not hold tool; ownership.yml gives it to acme/tool (123456789)` | The announcement, a hand-written one too, carries another id than the line of its project. Fix the announcement's `repository_id`, or the line. |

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
| `acme/changelog: tool: held by acme/other (repository 42)` | With `catalog-repository`: the line of the name in `ownership.yml` of the changelog repository is another repository's, so the publication would be refused. Set `project` to another name, or ask a maintainer to move the line. |
| `acme/changelog: ownership.yml:3: expected <name>: {"<repository id>": "owner/repo"}` | With `catalog-repository`: the changelog repository's `ownership.yml` breaks the grammar, so the publication would be refused; `… is out of order` and `… appears twice` as well. Tell the owner of the changelog repository, who fixes the line. |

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

## Where warnings show

A note that asks the owner or a maintainer to do something is a warning, `::warning title=<topic>::`: the topic is `PUB_CHANGELOG` for the gate and `changelog-action` otherwise. A note that only informs, such as a skipped prerelease, is a `::notice::`. Every warning of the run shows twice, even on a green run:

- as an annotation on the run page, above the logs;
- in the block `Needs attention`, first in the job summary, one bullet per warning with its command in a code span.

An agent reads them without the logs: `gh run view <run-id>` lists the annotations, and `gh api repos/<owner>/<repo>/check-runs/<check-run-id>/annotations` returns them as JSON.

## Warnings and notices

These don't fail the job.

| Message | Kind | What it means |
|:--|:--|:--|
| `acme/tool v1.2.3: no docs/public/thumb.png; the announcement goes without a picture` | warning | Commit the picture before the next release, or set `thumb` to empty for none. |
| `acme/tool v1.2.3: docs/public/thumb.png is not a file; the announcement goes without a picture` | warning | Point `thumb` at a file. |
| `acme/tool v1.2.3: docs/public/thumb.png: 1200x600 is not 2400x1260 or 1200x630; the announcement goes without a picture` | warning | Render the picture at 2400×1260. Other problems: `not a PNG`, `not a PNG (IHDR size out of range)`, `larger than 2 MiB`. |
| `acme/tool: the emoji ℹ️ of the description is not one the schema takes; the card goes without one` | warning | Use another emoji in the repository description. |
| `acme/tool: the description on GitHub does not start with an emoji; the card goes without one` | warning | Write the description as `<emoji> <what it is>`. |
| `acme/tool: the description on GitHub holds a control character; the card goes without it` | warning | Rewrite the description in plain text. |
| `acme/tool: project.kind: form error multiple-values (cli, service): the topics declare more than one kind (cli, service): keep one topic kind--<kind>; the announcement goes without a kind` | warning | Keep one topic `kind--<kind>`. The other forms: `empty-value`, `invalid-value` (lowercase words joined by single hyphens), `template-without-flag` (set the Template flag, or drop the topic), `kind-against-template-flag` (a template repository needs no kind topic). |
| `acme/tool: the website "<url>" is not a plain https URL with a host; the card goes without one` | warning | Set the website of the repository to such a URL; the name then leads to the website again. |
| `history/tool/<day>-v1.2.3.json differs from this run's announcement; it stays as it is` | warning | Someone edited the announcement by hand; nothing was written. |
| `acme/changelog already announces tool v1.2.3` | notice | The announcement is there; nothing was written, unless the name had no line, below. |
| `acme/changelog: tool has no line in ownership.yml; this publication claims it for acme/tool` | notice | The first publication of the name adds its line to `ownership.yml` in the commit of the announcement. Nothing to do. |
| `acme/changelog: tool has no line in ownership.yml; this run claims it for acme/tool in a commit of its own` | notice | A rerun of an announced release found no line for the name, and every announcement of it is this repository's: it adds the line in a commit of its own, so the changelog repository passes its check again. Nothing to do. |
| `ownership.yml of acme/changelog names acme/old-tool for tool; the line is rewritten to acme/tool in the same commit` | notice | The repository was moved or renamed: its id still holds the name, and the publication brings the label up to date. Nothing to do. |
| `not checked: ownership.yml of acme/changelog is not readable` | warning | `command: check` with `catalog-repository` could read the file neither in public nor with `github-token`: a private changelog repository, a missing file or no network. The publication checks it at its head. |
| `acme/changelog: ownership.yml is missing; every showcase holds its names in it` | warning | `command: check` with `catalog-repository` read the changelog repository, but it has no `ownership.yml`: the publication would refuse. Tell its owner, who adds the file. |
| `acme/changelog admits acme/tool by its id, but the value of its key in PUB_CHANGELOG does not name acme/tool; the owner may bring it up to date: <the command that admits it>` | warning | The repository was moved or renamed: the id still admits it. The owner may run the command, which writes the current `owner/repo` as the value. |
| `links: the link of type changelog to acme/changelog is the changelog repository itself; the announcement goes without it` | notice | The links of the release name this changelog repository; the announcement keeps the others. |
| `v1.2.3-rc.1 is a prerelease: only stable releases are announced` | notice | A prerelease tag; nothing was read or written. |
| `acme/tool v1.2.3 is a prerelease on GitHub: only stable releases are announced` | notice | The GitHub release is marked as a prerelease. |
