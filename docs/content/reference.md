---
title: Inputs and outputs
description: The reference of changelog-action — every input and output of action.yml, command check before a release, the step summary, the exit codes, the commit, the tokens and the command changelog-action check of the package.
---

# Inputs and outputs

```yaml
- uses: octomation/changelog-action@v0.2.1
  with:
    token: ${{ steps.changelog.outputs.token }}
    catalog-repository: <owner>/<changelog repository>
    source-tag: ${{ inputs.tag || github.ref_name }}
```

## Inputs

| Input | Default | What it is |
|:--|:--|:--|
| `command` | `publish` | `publish` announces a published release; [`check`](#command-check) checks the note and the picture of the workspace before the release exists; [`link`](#command-link) gives the hubs the note of the release and its slogan. |
| `token` | required by `publish` | Token with contents write access to the changelog repository; it also reads the organization variable `PUB_CHANGELOG` that admits projects to it. |
| `catalog-repository` | required by `publish` | The changelog repository to publish into, `owner/name`. |
| `project` | the repository name | The project's name in the changelog repository, kebab-case. |
| `tag` | none | The release tag, `vX.Y.Z`, as `cd.hub.yml` passes it; `source-tag` when empty. `publish` needs the release published on GitHub. |
| `source-tag` | `github.ref_name` | The release tag when `tag` is empty. |
| `note` | `docs/content/changelog/{tag}.md` | The release note at the tag, in the workspace for `check`; `{tag}` stands for the tag. |
| `thumb` | `docs/public/thumb.png` | The picture of the project at the tag, PNG of 2400x1260 or 1200x630, at most 2 MiB; empty for none. `publish` goes without a picture that fails, `check` fails. |
| `kind` | `action` for a repository named `*-action`, else none | The kind of the project: `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template` or `site`. |
| `notes-url` | none | Where the project's own site shows the release note, a plain https URL with a host; `{tag}` stands for the tag. `link` gives no link without it. |
| `link-file` | none | `link`: where it writes the link, relative to the workspace, `.hub-links/changelog.json` in `cd.hub.yml`; no link, no file. |
| `github-token` | `github.token` | Token that reads the project's repository and release; the workflow's own token by default. |
| `dry-run` | `false` | Build, check and log the record without writing it; `publish` only. |

## Outputs

| Output | What it is |
|:--|:--|
| `decision` | What the run did. `publish`: `publish` (wrote the record), `unchanged` (the changelog repository announces the release already), `skip` (a prerelease). `check`: `pass`, or `refuse` when the step fails on a refusal. `link`: `link`, or `none` when there is no link. |
| `changed` | Whether this run wrote a commit; `false` for `check` and `link`. |
| `commit` | A commit of the changelog repository that holds the record, the head of `main` when it was there already; empty in a dry run or a skip. |
| `path` | The path of the record in the changelog repository. |
| `project` | The project's name in the changelog repository. |
| `title` | `check`: the heading of the release note, the title of the GitHub release. |
| `body-file` | `check`: a file under `RUNNER_TEMP` that holds the release note after its heading, the body of the GitHub release. |
| `link` | `link`: the link of the release for the hubs, one JSON object `{"url", "slogan"}`; empty when there is none. |

Every command sets `decision` and `changed`. `check` sets `project`, `title` and `body-file` too; `link` sets `link`; `publish` sets `commit`, `path` and `project`. A dry run that would publish sets `decision` to `publish` and `path` to where the record would be, with `changed` false. A refusal fails the step: `check` sets `decision` to `refuse` and `changed` to `false`, `publish` sets no output.

## command: check

Before the release exists, and before the tag is locked by it, a project checks what it can prepare: the note and the picture of the workspace, and the card of its repository on GitHub. The action builds from them the record the release would get, runs the rules of a changelog repository's check and the schema on it, and gives the title and the body of the release:

```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
  with: { persist-credentials: false }
- name: Check the note and the picture
  id: note
  uses: octomation/changelog-action@v0.2.1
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

## command: link

In the job `links` of `cd.hub.yml`, from a checkout of the tag, `link` gives the hubs the note of the release on the project's site and its slogan, the `links.notes` and `slogan` of the release's record. [The link for the hubs](/hubs/) has the rules and the region:

```yaml
- name: Link changelog
  continue-on-error: true
  uses: octomation/changelog-action@v0.2.1
  with:
    command: link
    tag: ${{ needs.tag.outputs.tag }}
    link-file: .hub-links/changelog.json
    notes-url: https://<project site>/changelog/{tag}/
```

It takes `tag`, `notes-url`, `note`, `link-file` and `github-token`, and needs no token of a changelog repository. With no link it writes no file, sets an empty `link` and the step stays green.

## The step summary

```md
### Changelog

| Project | Release | Decision | Record |
|:--|:--|:--|:--|
| reminders | v0.1.1 | publish | changelog/2026-12-03-reminders-v0.1.1/index.json |
```

A dry run adds `(dry run)` to the decision; a skip has no record. `check` writes one row with the project, the release and `passes`; `link` one row with the release and the note, or why there is none.

## Exit codes

| Code | When |
|:--|:--|
| 0 | published, unchanged or skipped; `check` passes; `link` gives a link or none |
| 1 | refused, or an API failure |
| 2 | a usage error: a missing or malformed input |

## The commit

```text
chore(changelog): announce <project> <tag>

<slogan>

Source: <owner>/<repo>@<sha>
Publisher: octomation/changelog-action@v0.2.1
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

## changelog-action connect

A publisher writes the region of the changelog into its `cd.hub.yml` with the package; see [the link for the hubs](/hubs/).

```sh
npx github:octomation/changelog-action#v0.2.1 connect [--root DIR] [--notes-url URL] [--note PATH] [--pin SHA]
```

| Flag | What it is |
|:--|:--|
| `--root DIR` | The root of the project: the file is `DIR/.github/workflows/cd.hub.yml`. The current directory by default. |
| `--notes-url URL` | The `notes-url` of the step; the region's own, or the one of the announcement step in the release workflow, by default. |
| `--note PATH` | The `note` of the step when it is not `docs/content/changelog/{tag}.md`. |
| `--pin SHA` | The commit of the action's release to pin, written as `@<sha> # vX.Y.Z`. Without it the step pins the commit of the tag of this version, read with `git ls-remote`; without the network, a commit the region pins already stays, else the tag is written with `# pin: sha after release` and a note. |

| Code | When |
|:--|:--|
| 0 | the region is added (with the skeleton of `cd.hub.yml` when there is none), replaced, up to date or newer |
| 2 | a usage error, or a file it will not change: the markers are not one pair, a region is not closed or is there twice, no `notes-url` |
