---
title: The link for the hubs
description: command link of changelog-action — the note of a release and its slogan for the hubs of OctoLab, the region hub:link:changelog of cd.hub.yml, and changelog-action connect, which writes it.
---

# The link for the hubs

The hubs of OctoLab (the Homebrew tap, install, skills, vanity) show the note of a release and its slogan next to the project when the publisher passes them the link of the changelog. `command: link` gives it, in the job `links` of the publisher's `.github/workflows/cd.hub.yml`, the file the hub actions' skills write:

```yaml
      # hub:link:changelog v1
      - name: Link changelog
        continue-on-error: true
        uses: octomation/changelog-action@v0.2.0
        with:
          command: link
          tag: ${{ needs.tag.outputs.tag }}
          link-file: .hub-links/changelog.json
          notes-url: https://<project site>/changelog/{tag}/
      # /hub:link:changelog
```

`npx github:octomation/changelog-action#v0.2.0 connect --notes-url https://<project site>/changelog/{tag}/` writes this region between `# hub:links begin` and `# hub:links end`, after the region of `brew` if there is one, else right after the begin marker. It takes `notes-url` and `note` from the region or from the announcement step of the release workflow when they are not given. The step pins the action by the commit of the tag of its own version, read with `git ls-remote` (an annotated tag peeled to its commit), as `@<sha> # vX.Y.Z`; `--pin <sha>` names the commit instead. Without the network it keeps a commit the region pins already, else writes the tag with `# pin: sha after release` and prints a note; the next run with the network pins the commit. A second run changes nothing. A changed region is replaced whole, a newer one is left. Without `cd.hub.yml` it writes the file from the skeleton the hub actions' skills share, with this region only; the job `hub` of the release workflow that calls it comes with the skill of the first hub. The changelog publishes nothing through `cd.hub.yml`: the announcement stays in the release workflow.

The link is one JSON object, `#Link` of the schema, the same `url` and `slogan` the record of the release has:

```json
{ "url": "https://reminders.octolab.org/changelog/v0.1.1/", "slogan": "Deadline windows for you and your agents" }
```

- **`url`** is the note of the release on the project's site: `notes-url` with `{tag}` replaced by the tag, the record's `links.notes`. It is required; there is no link without it.
- **`slogan`** is the slogan of the record (`#Slogan`): the heading `# vX.Y.Z — Slogan.` of the note at the tag, without the closing period. A slogan that a hub's line refuses, such as a lone period, is left out with a warning (`#LinkSlogan`); the `url` stays.
- **No link** means no file, an empty output and a green step. That happens when the tag is not a stable `vX.Y.Z` (a prerelease or a branch), when there is no `notes-url`, when the repository is not public, when the tag has no published release on GitHub or it is a draft or a prerelease there, or when there is no note for the tag: what `publish` would not announce gets no link either.
- **A failure** is a red step that `continue-on-error` keeps from stopping the publications. That happens when the note breaks the rules above, when `notes-url` is not a plain https URL, or when the repository cannot be read.
- `link` reads only the checkout of the tag, and the project's repository and the release of the tag on GitHub, with `github-token`. It never reads a changelog repository or a hub, and it does not ask whether the changelog repository has announced the release: the note on the project's site exists either way.

## In a hub's record

A hub keeps the link under `neighbors.changelog` of its record, as it was passed at the publication, and shows two things from it: the note of the release (`url`) and, when its own record has no slogan, “what's new” (`slogan`). The GitHub release is a link of its own, from the hub's record. No link means no block, and that is no error for the record, the build or the publication.

The link is the one the publication was given: a hub follows neither the project's site nor the changelog repository. A link that a later note or a new `notes-url` would change comes into the hub when the project publishes there again.
