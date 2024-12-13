---
title: Inputs and outputs
description: The reference of changelog-action — every input and output of action.yml, the step summary, the exit codes, the commit and the tokens.
---

# Inputs and outputs

```yaml
- uses: octomation/changelog-action@v0.1.1
  with:
    token: ${{ steps.changelog.outputs.token }}
    catalog-repository: <owner>/<changelog repository>
    source-tag: ${{ inputs.tag || github.ref_name }}
```

## Inputs

| Input | Default | What it is |
|:--|:--|:--|
| `token` | required | Token with contents write access to the changelog repository; it also reads the organization variable `PUB_CHANGELOG` that admits projects to it. |
| `catalog-repository` | required | The changelog repository to publish into, `owner/name`. |
| `project` | the repository name | The project's name in the changelog repository, kebab-case. |
| `source-tag` | `github.ref_name` | The release tag, `vX.Y.Z`; the release must be published on GitHub. |
| `note` | `docs/content/changelog/{tag}.md` | The release note at the tag; `{tag}` stands for the tag. |
| `thumb` | `docs/public/thumb.png` | The picture of the project at the tag, PNG of 2400x1260 or 1200x630, at most 2 MiB; empty for none. |
| `kind` | `action` for a repository named `*-action`, else none | The kind of the project: `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template` or `site`. |
| `notes-url` | none | Where the project's own site shows the release note, https; `{tag}` stands for the tag. |
| `github-token` | `github.token` | Token that reads the project's repository and release; the workflow's own token by default. |
| `dry-run` | `false` | Build, check and log the record without writing it. |

## Outputs

| Output | What it is |
|:--|:--|
| `decision` | What the run did: `publish` (wrote the record), `unchanged` (the changelog repository announces the release already), `skip` (a prerelease). |
| `changed` | Whether this run wrote a commit. |
| `commit` | A commit of the changelog repository that holds the record, the head of `main` when it was there already; empty in a dry run or a skip. |
| `path` | The path of the record in the changelog repository. |
| `project` | The project's name in the changelog repository. |

A dry run that would publish sets `decision` to `publish` and `path` to where the record would be, with `changed` false. A refusal fails the step and sets no output.

## The step summary

```md
### Changelog

| Project | Release | Decision | Record |
|:--|:--|:--|:--|
| reminders | v0.1.1 | publish | changelog/2026-12-03-reminders-v0.1.1/index.json |
```

A dry run adds `(dry run)` to the decision; a skip has no record.

## Exit codes

| Code | When |
|:--|:--|
| 0 | published, unchanged or skipped |
| 1 | refused, or an API failure |
| 2 | a usage error: a missing or malformed input |

## The commit

```text
chore(changelog): announce <project> <tag>

<slogan>

Source: <owner>/<repo>@<sha>
Publisher: octomation/changelog-action@v0.1.1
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
