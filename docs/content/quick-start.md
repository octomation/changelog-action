---
title: Get started
description: Announce a project's stable releases with changelog-action — the release note, the picture, the card, the admission to the changelog repository, the changelog job and the first announcement.
---

# Get started

A project announces its releases with one job of its release workflow, after the release. The job calls the action, and the action writes one announcement of the release, `history/<project>/<day>-<tag>.json` with the project's picture next to it, into a changelog repository that the caller names: a showcase of the Hugs family, with `hugs.json` of type `changelog`. Hugs builds its feed from the announcements.

This page sets a project up. [What a project provides](/project/) has every rule of the note, the picture and the card; [the changelog repository](/changelog-repository/) is the other side.

## 1. The release note

Write the note of each release at `docs/content/changelog/vX.Y.Z.md`, or wherever the `note` input points. Its first level-one heading is the tag and the slogan:

```md
---
title: v0.1.1 — Deadline windows for you and your agents.
description: Track active deadlines in a local Markdown vault.
---

# v0.1.1 — Deadline windows for you and your agents.

What changes for the users.
```

The slogan is at most 48 characters; the announcement keeps it without the closing period. Front matter is optional: the action reads only `title`, which must equal the heading, and `description`, one line of at most 400 characters. The body is not announced: the announcement links to the GitHub release, and to the note on the project's site when `notes-url` is set.

## 2. The picture

Render `docs/public/thumb.png`, a PNG of exactly 2400×1260 (or 1200×630), at most 2 MiB. The same file is the `og:image` of the project's site. Without it, the announcement goes out without a picture and with a warning.

## 3. The card

Set the description of the repository on GitHub to `<emoji> <what it is>`, such as `📣 Publishes the announcement of a release.`. The emoji and the text become the project's card, and the website of the repository, a plain https URL with a host name, becomes its link.

## 4. The admission

The changelog repository admits a repository by an organization variable, `PUB_CHANGELOG`, a JSON object of repository id to `owner/repo`, such as `{"1480960522": "octomation/changelog-action"}`. Ask its owner to add your repository. If you skip this step, the first run is refused and prints the command the owner runs; see [A changelog repository refused the announcement](/troubleshooting/#the-changelog-repository-does-not-admit-the-repository).

The project also needs the key of the GitHub App that is installed on the changelog repository, as two secrets: here `RELEASER_CLIENT_ID` and `RELEASER_KEY`. The owner of the changelog repository provides them, usually as organization secrets; see [Set up](/changelog-repository/#set-up).

## 5. The job

Add a job of its own after the release. If the announcement fails, rerun this job alone:

```yaml
on:
  push:
    tags: [ 'v*' ]
  workflow_dispatch:
    inputs:
      tag:
        description: The tag to announce, vX.Y.Z.
        type: string
        required: true

jobs:
  # release: … the job that publishes the GitHub release

  changelog:
    name: Announcing the release
    needs: [ release ]
    # after the release of a tag, or on a dispatch from main with the tag to
    # announce, when the release job is skipped or does nothing
    if: ${{ !cancelled() && ((startsWith(github.ref, 'refs/tags/v') && needs.release.result == 'success') || (github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main')) }}
    runs-on: ubuntu-24.04
    permissions:
      contents: read

    steps:
      # no permission-* inputs: the token inherits Variables: read, which
      # the gate needs to read PUB_CHANGELOG
      - name: Mint the changelog token
        id: changelog
        uses: actions/create-github-app-token@f418cff399f7aef4c2f0ad47e25ca7a6abbdd6fc # v3.4.0
        with:
          client-id: ${{ secrets.RELEASER_CLIENT_ID }}
          private-key: ${{ secrets.RELEASER_KEY }}
          owner: <owner of the changelog repository>
          repositories: <its name>
      - name: Announce the release
        uses: octomation/changelog-action@v0.4.1
        with:
          token: ${{ steps.changelog.outputs.token }}
          catalog-repository: <owner>/<changelog repository>
          source-tag: ${{ inputs.tag || github.ref_name }}
          notes-url: https://<project site>/changelog/{tag}/
```

`release` stands for the job that publishes the GitHub release. `notes-url` is optional: it is where the project's own site shows the release note, and `{tag}` stands for the tag. The other inputs are in the [reference](/reference/).

To announce a tag later, for example one released before the job existed, dispatch the workflow from `main` with the tag: `gh workflow run <workflow> -f tag=vX.Y.Z`. The job above passes it as `source-tag`, and runs even when the release job is skipped on a dispatch.

## 6. The first release

Tag and release as usual: an annotated tag, signed and verified by GitHub, and a published, stable GitHub release. The changelog job then writes the announcement in one commit to `main` of the changelog repository, and the step summary shows the decision and the path of the announcement.

To see the announcement without writing it, run the job once with `dry-run: true`: the action builds, checks and logs it, and writes nothing.

A prerelease is skipped by the action itself, so the job needs no condition of its own for it.
