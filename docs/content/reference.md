---
title: Inputs and outputs
description: The reference of changelog-action — every input and output of action.yml, command check before a release, the step summary, the exit codes, the commit, the tokens and the command changelog-action check of the package.
---

# Inputs and outputs

```yaml
- uses: octomation/changelog-action@v0.1.2
  with:
    token: ${{ steps.changelog.outputs.token }}
    catalog-repository: <owner>/<changelog repository>
    source-tag: ${{ inputs.tag || github.ref_name }}
```

## Inputs

| Input | Default | What it is |
|:--|:--|:--|
| `command` | `publish` | `publish` announces a published release; [`check`](#command-check) checks the note and the picture of the workspace before the release exists. |
| `token` | required by `publish` | Token with contents write access to the changelog repository; it also reads the organization variable `PUB_CHANGELOG` that admits projects to it. |
| `catalog-repository` | required by `publish` | The changelog repository to publish into, `owner/name`. |
| `project` | the repository name | The project's name in the changelog repository, kebab-case. |
| `source-tag` | `github.ref_name` | The release tag, `vX.Y.Z`; `publish` needs the release published on GitHub. |
| `note` | `docs/content/changelog/{tag}.md` | The release note at the tag, in the workspace for `check`; `{tag}` stands for the tag. |
| `thumb` | `docs/public/thumb.png` | The picture of the project at the tag, PNG of 2400x1260 or 1200x630, at most 2 MiB; empty for none. `publish` goes without a picture that fails, `check` fails. |
| `kind` | `action` for a repository named `*-action`, else none | The kind of the project: `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template` or `site`. |
| `notes-url` | none | Where the project's own site shows the release note, a plain https URL with a host; `{tag}` stands for the tag. |
| `github-token` | `github.token` | Token that reads the project's repository and release; the workflow's own token by default. |
| `dry-run` | `false` | Build, check and log the record without writing it; `publish` only. |

## Outputs

| Output | What it is |
|:--|:--|
| `decision` | What the run did: `publish` (wrote the record), `unchanged` (the changelog repository announces the release already), `skip` (a prerelease). |
| `changed` | Whether this run wrote a commit. |
| `commit` | A commit of the changelog repository that holds the record, the head of `main` when it was there already; empty in a dry run or a skip. |
| `path` | The path of the record in the changelog repository. |
| `project` | The project's name in the changelog repository. |
| `title` | `check`: the heading of the release note, the title of the GitHub release. |
| `body-file` | `check`: a file under `RUNNER_TEMP` that holds the release note after its heading, the body of the GitHub release. |

`check` sets `project`, `title` and `body-file`; `publish` sets the other four and `project`. A dry run that would publish sets `decision` to `publish` and `path` to where the record would be, with `changed` false. A refusal fails the step and sets no output.

## command: check

Before the release exists, and before the tag is locked by it, a project checks what it can prepare: the note and the picture of the workspace, and the card of its repository on GitHub. The action builds from them the record the release would get, runs the rules of a changelog repository's check and the schema on it, and gives the title and the body of the release:

```yaml
- uses: actions/checkout@v7.0.1
  with: { persist-credentials: false }
- name: Check the note and the picture
  id: note
  uses: octomation/changelog-action@v0.1.2
  with:
    command: check
    source-tag: ${{ inputs.tag || github.ref_name }}
    notes-url: https://<project site>/changelog/{tag}/
- name: Publish the release
  env:
    GH_TOKEN: ${{ github.token }}
    TAG: ${{ inputs.tag || github.ref_name }}
    TITLE: ${{ steps.note.outputs.title }}
    BODY_FILE: ${{ steps.note.outputs.body-file }}
  run: gh release create "${TAG}" --verify-tag --title "${TITLE}" --notes-file "${BODY_FILE}"
```

Pass it the inputs the announcement gets (`project`, `note`, `thumb`, `kind`, `notes-url`), so that it checks the same record. It needs no `token` and no `catalog-repository`, and reads only the project's own repository, with `github-token`. Unlike a publication, a missing picture or one that fails fails the check. What only the release knows stands in with a value the schema takes: the commit of the tag when the workflow runs on it, else zeros, and the current time. It does not check the time of the release, the signature of the tag or the admission by the gate: `publish` does.

## The step summary

```md
### Changelog

| Project | Release | Decision | Record |
|:--|:--|:--|:--|
| reminders | v0.1.1 | publish | changelog/2026-12-03-reminders-v0.1.1/index.json |
```

A dry run adds `(dry run)` to the decision; a skip has no record. `check` writes one row with the project, the release and `passes`.

## Exit codes

| Code | When |
|:--|:--|
| 0 | published, unchanged or skipped; or `check` passes |
| 1 | refused, or an API failure |
| 2 | a usage error: a missing or malformed input |

## The commit

```text
chore(changelog): announce <project> <tag>

<slogan>

Source: <owner>/<repo>@<sha>
Publisher: octomation/changelog-action@v0.1.2
```

One commit on `main` of the changelog repository, signed by GitHub, with `changelog/<date>-<project>-<tag>/index.json` and, when there is a picture, `thumb.png`.

## The tokens

- `token` writes the commit and reads the organization variables shared with the changelog repository. Mint it from a GitHub App installed on the changelog repository with Contents: write and Variables: read, without `permission-*` inputs.
- `github-token` reads the project's repository, its tag and release, the release note and the picture. The workflow's own token is enough; the job needs `contents: read`.

## cue

The action checks the record with cue v0.18.0. It uses `cue` on `PATH` when it is that version; otherwise it downloads the release for Linux or macOS, on amd64 or arm64, and checks it against the pinned sha256. Other platforms are refused.

## changelog-action check

The package ships the check a changelog repository runs on its records; see [the changelog repository](/changelog-repository/#the-check).

```sh
npx changelog-action check [--root DIR] [--gate required]
```

| Flag | What it is |
|:--|:--|
| `--root DIR` | The root of the changelog repository: the records are under `DIR/changelog/`. The current directory by default. |
| `--gate required` | Fail when `PUB_CHANGELOG` is not in the environment. Without it, the admission is checked only when the variable is there. |

| Code | When |
|:--|:--|
| 0 | the records pass; a note on stderr when the admission was not checked |
| 1 | a problem, each on its own line on stderr; or cue is not available |
| 2 | a usage error |
