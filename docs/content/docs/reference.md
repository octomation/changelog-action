---
title: Inputs and outputs
description: The reference of changelog-action — every input and output of action.yml, command check before a release, the step summary, the exit codes, the commit, the tokens and the commands check, connect and preview of the package.
---

# Inputs and outputs

```yaml
- uses: octomation/changelog-action@v0.6.1
  with:
    token: ${{ steps.changelog.outputs.token }}
    catalog-repository: <owner>/<changelog repository>
    source-tag: ${{ inputs.tag || github.ref_name }}
```

## Inputs

| Input | Default | What it is |
|:--|:--|:--|
| `command` | `publish` | `publish` announces a published release; [`check`](#command-check) runs a pure, zero-network check of the note and the picture from explicit local JSON inputs before the release exists; [`link`](#command-link) gives the other channels of the release the link of the changelog channel. Use `vet` to check a showcase checkout |
| `path` | `.` | `vet` only. The root of the showcase to check. The check reads local records and writes nothing |
| `event-file` | `check` only | Path to a GitHub Actions event payload JSON file (e.g. `${{ github.event_path }}`) whose `.repository` supplies repository metadata. Mutually exclusive with `repository-file`; one of the two is required by `check`. Rejected by `publish` and `link`. |
| `repository-file` | `check` only | Path to a bare GitHub repository JSON object file (e.g. `gh api repos/<owner>/<name>`). Mutually exclusive with `event-file`; one of the two is required by `check`. Rejected by `publish` and `link`. |
| `token` | required by `publish` | Token with contents write access to the changelog repository; it also reads its `hugs.json` and the organization variable `PUB_CHANGELOG` that admits repositories to it by their id. Rejected by `check`. |
| `catalog-repository` | required by `publish` and `link` | The changelog repository to publish into, `owner/name`: a showcase whose `hugs.json` has type `changelog`. Rejected by `check`. |
| `project` | the repository name | The project's name in the changelog repository, kebab-case. |
| `tag` | none | The release tag, `vX.Y.Z`, as `cd.hub.yml` passes it; `source-tag` when empty. `publish` needs the release published on GitHub. |
| `source-tag` | `github.ref_name` | The release tag when `tag` is empty. |
| `note` | `docs/content/changelog/{tag}.md` | The release note at the tag, in the workspace for `check`; `{tag}` stands for the tag. |
| `thumb` | `docs/public/thumb.png` | The picture of the project at the tag, PNG of 2400x1260 or 1200x630, at most 2 MiB; empty for none. `publish` goes without a picture that fails, `check` fails. |
| `kind` | the repository: the Template flag or the topic `kind--<kind>`; else `action` for a repository named `*-action`, else none | The kind of the project: `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template` or `site`. |
| `notes-url` | none | Where the project's own site shows the release note, a plain https URL with a host; `{tag}` stands for the tag. Without it `links.notes` of the announcement and `notes` of the link are `null`. |
| `links` | none | `publish`: the links of the other channels of the release, the JSON array the jobs `link` of `cd.hub.yml` collect, each a link of the contract; kept as `neighbors`, less a link of any type to the changelog repository itself. Empty for none. |
| `link-file` | none | `link`: where it writes the link, relative to the workspace, `.hub-links/changelog.json` in `cd.hub.yml`; no link, no file. |
| `github-token` | `github.token` | `publish` and `link`: token that reads the project's repository and release; the workflow's own token by default. Ignored by `check`, which makes zero network calls. |
| `dry-run` | `false` | Build, check and log the announcement without writing it; `publish` only. |

## Outputs

| Output | What it is |
|:--|:--|
| `decision` | What the run did. `publish`: `publish` (wrote the announcement), `unchanged` (the changelog repository announces the release already; `changed` is true when the run claimed the name or rewrote a stale `owner/repo` label in `ownership.yml` in a commit of its own), `skip` (a prerelease). `check` and `vet`: `pass`, or `refuse` when the step fails on a refusal. `link`: `link`, or `none` when there is no link. |
| `changed` | Whether this run wrote a commit; `false` for `check` and `link`. |
| `commit` | A commit of the changelog repository that holds the announcement, the head of `main` when it was there already; empty in a dry run or a skip. |
| `path` | The path of the announcement in the changelog repository, `history/<project>/<day>-<tag>.json`. |
| `project` | The project's name in the changelog repository. |
| `title` | `check`: the heading of the release note, the title of the GitHub release. |
| `body-file` | `check`: a file under `RUNNER_TEMP` that holds the release note after its heading, the body of the GitHub release. |
| `link` | `link`: the link of the changelog channel, `#ChangelogRef`, one JSON object `{"type", "showcase", "name", "tag", "notes", "slogan"}`; empty when there is none. |

Every command sets `decision` and `changed`. `check` sets `project`, `title` and `body-file` too; `link` sets `link`; `publish` sets `commit`, `path` and `project`. A dry run that would publish sets `decision` to `publish` and `path` to where the announcement would be, with `changed` false. A refusal fails the step: `check` sets `decision` to `refuse` and `changed` to `false`, `publish` sets no output.

## command: check

Before the release exists, and before the tag is locked by it, a project checks what it can prepare with zero network calls: repository metadata from an explicit local JSON input (`event-file` or `repository-file`), and the note and the picture of the workspace. The action builds the announcement the release would get, without neighbours, validates it against the rules of a changelog repository and `#ChangelogVersion` in pure JavaScript (without downloading `cue`), and gives the title and the body of the release:

```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
  with: { persist-credentials: false }
- name: Check the note and the picture
  id: note
  uses: octomation/changelog-action@v0.6.1
  with:
    command: check
    event-file: ${{ github.event_path }}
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

Pass it the inputs the announcement gets (`project`, `note`, `thumb`, `kind`, `notes-url`), plus exactly one of `event-file` or `repository-file` (no implicit fallback to `GITHUB_EVENT_PATH`). `GITHUB_REPOSITORY` and `GITHUB_REPOSITORY_ID` are cross-checked when set. `check` rejects `catalog-repository`, `token`, `dry-run: true`, `links`, and `link-file` as usage errors (exit 2), and ignores `github-token`. Unlike a publication, a missing picture or one that fails fails the check. What only the release knows stands in with a value the contract takes: the commit of the tag when the workflow runs on it, else zeros, and the current time. It never reads a changelog repository or calls the GitHub API; `publish` enforces the signed tag, the published release, `PUB_CHANGELOG` admission, and `ownership.yml`.

## command: link

In the job `links` of `cd.hub.yml`, from a checkout of the tag, `link` gives the other channels of the release the link of the changelog channel, `#ChangelogRef`: the changelog repository, the project's name there, the tag, and the `links.notes` and `slogan` of the release's announcement. [The link for the neighbours](/hubs/) has the rules and the region:

```yaml
- name: Link changelog
  continue-on-error: true
  uses: octomation/changelog-action@v0.6.1
  with:
    command: link
    tag: ${{ needs.tag.outputs.tag }}
    catalog-repository: <owner>/<changelog repository>
    link-file: .hub-links/changelog.json
    notes-url: https://<project site>/changelog/{tag}/
```

It takes `tag`, `catalog-repository`, `project`, `notes-url`, `note`, `link-file` and `github-token`, and needs no token of a changelog repository: it never reads one. With no link it writes no file, sets an empty `link` and the step stays green.

## The step summary

```md
### Changelog

| Project | Release | Decision | Record |
|:--|:--|:--|:--|
| reminders | v0.1.1 | publish | history/reminders/2026-12-03-v0.1.1.json |
```

A dry run adds `(dry run)` to the decision; a skip has no record. `check` writes one row with the project, the release and `passes`; `link` one row with the release and the changelog repository and name of the link, or why there is none.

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
Written-by: octomation/changelog-action@v0.6.1
```

One commit on `main` of the changelog repository, signed by GitHub, with `history/<project>/<day>-<tag>.json` and, when there is a picture, `history/<project>/<day>-<tag>.png`. When the publication claims the name, or rewrites the label of its line, the commit writes `ownership.yml` too, and its body says so in a line before `Source:`.

## The tokens

- `token` writes the commit, reads `hugs.json` and `ownership.yml` and reads the organization variables shared with the changelog repository. Mint it from a GitHub App installed on the changelog repository with Contents: write and Variables: read, without `permission-*` inputs.
- `github-token` reads the project's repository, its tag and release, the release note and the picture. The workflow's own token is enough; the job needs `contents: read`.

## cue

The action checks the announcement and the input `links` with cue v0.18.0 and the package `dist/schema/hugs/`. It uses `cue` on `PATH` when it is that version; otherwise it downloads the release for Linux or macOS, on amd64 or arm64, and checks it against the pinned sha256. Other platforms are refused.

## changelog-action check

The package ships the check a changelog repository runs on its announcements; see [the changelog repository](/changelog-repository/#the-check).

```sh
npx changelog-action check [--root DIR]
```

| Flag | What it is |
|:--|:--|
| `--root DIR` | The root of the changelog repository: the announcements are under `DIR/history/`, the names in `DIR/ownership.yml`. The current directory by default. |

| Code | When |
|:--|:--|
| 0 | the announcements pass |
| 1 | a problem, each on its own line on stderr; or cue is not available |
| 2 | a usage error, an unknown flag such as the earlier `--gate` among them |

The check reads no organization variable: `PUB_CHANGELOG` admits a repository to publish, and only `publish` reads it.

## changelog-action connect

A publisher writes the region of the changelog into its `cd.hub.yml` with the package; see [the link for the neighbours](/hubs/).

```sh
npx github:octomation/changelog-action#v0.6.1 connect --catalog-repository OWNER/REPO [--root DIR] [--channel NAME] [--project NAME] [--notes-url URL] [--note PATH] [--pin SHA]
```

| Flag | What it is |
|:--|:--|
| `--root DIR` | The root of the project: the file is `DIR/.github/workflows/cd.hub.yml`. The current directory by default. |
| `--channel NAME` | The name of the channel, `[a-z0-9-]+`, `changelog` by default: the region `# hub:link:NAME v1` and the file `.hub-links/NAME.json`. A second name links a second changelog repository. Names of jobs outside the matching `# hub:publish:NAME v1` region and the channel types `install`, `brew`, `vanity`, `skills` are reserved. |
| `--catalog-repository OWNER/REPO` | The changelog repository of the link; the region's own by default, never taken from another workflow. Required when the region has none. |
| `--project NAME` | The `project` of the step, when the project's name in the changelog differs from the repository's; the region's own, or the one of the announcement step in the release workflow, by default. |
| `--notes-url URL` | The `notes-url` of the step; the region's own, or the one of the announcement step in the release workflow, by default. Without one the step goes without it. |
| `--note PATH` | The `note` of the step when it is not `docs/content/changelog/{tag}.md`. |
| `--pin SHA` | The commit of the action's release to pin, written as `@<sha> # vX.Y.Z`. Without it the step pins the commit of the tag of this version, read with `git ls-remote`; without the network, a commit the region pins already stays, else the tag is written with `# pin: sha after release` and a note. |

| Code | When |
|:--|:--|
| 0 | the region is added (with the skeleton of `cd.hub.yml` when there is none), replaced, up to date or newer |
| 2 | a usage error, or a file it will not change: the markers are not one pair, a region is not closed or is there twice, no changelog repository |

## changelog-action preview

A project checks the announcement of its next release from its working copy, before the tag, with zero network calls: `command: check` of the action from the command line. The skill of the action prints this command with the inputs of the connection.

```sh
gh api repos/<owner>/<name> | npx --yes github:octomation/changelog-action#v0.6.1 preview --repository-file - [--root DIR] [--tag vX.Y.Z] [--repository OWNER/NAME] [--project NAME] [--note PATH] [--thumb PATH] [--kind KIND] [--notes-url URL]
```

| Flag | What it is |
|:--|:--|
| `--event-file FILE\|-` | Path to a GitHub Actions event payload JSON file (with `.repository`), or `-` for stdin. Mutually exclusive with `--repository-file`; one of the two is required. |
| `--repository-file FILE\|-` | Path to a bare GitHub repository JSON object file, or `-` for stdin. Mutually exclusive with `--event-file`; one of the two is required. |
| `--root DIR` | The working copy of the project. The current directory by default. |
| `--tag vX.Y.Z` | The tag of the release; the newest stable note that `--note` finds by default. |
| `--repository OWNER/NAME` | Optional identity cross-check against `full_name` in the JSON input (`GITHUB_REPOSITORY` is also checked when set). |
| `--project`, `--note`, `--thumb`, `--kind`, `--notes-url` | The inputs of the announcement, with the defaults of the action: `docs/content/changelog/{tag}.md` and `docs/public/thumb.png`. |

`preview` rejects `--catalog-repository`, `--catalog`, and `--hub` with exit 2. It prints the announcement the release would get, with stand-ins for what only the release knows, and every warning on stderr.

| Code | When |
|:--|:--|
| 0 | the announcement passes, maybe with warnings |
| 1 | a refusal: no note for the tag, a note or a picture that fails, a repository identity mismatch, or an announcement that would not pass the contract |
| 2 | a usage error: missing or conflicting `--event-file`/`--repository-file`, malformed repository JSON, foreign flag, or no note to take the tag from |
