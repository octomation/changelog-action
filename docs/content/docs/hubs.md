---
title: The link for the neighbours
description: command link of changelog-action — the link of the changelog channel for the other channels of a release, #ChangelogRef of the Hugs contract, the region hub:link:changelog of cd.hub.yml, and changelog-action connect, which writes it.
---

# The link for the neighbours

A release may go into several showcases of the Hugs family at once: install, brew, vanity, skills and changelog. Each channel tells the others what it publishes, and each announcement and card keeps those links as `neighbors`; Hugs makes the pages and the commands from them. `command: link` gives the link of the changelog channel, in the job `links` of the publisher's `.github/workflows/cd.hub.yml`, the file the hub actions' skills write:

```yaml
      # hub:link:changelog v1
      - name: Link changelog
        continue-on-error: true
        uses: octomation/changelog-action@<sha> # v0.6.1
        with:
          command: link
          tag: ${{ needs.tag.outputs.tag }}
          catalog-repository: <owner>/<changelog repository>
          link-file: .hub-links/changelog.json
          notes-url: https://<project site>/changelog/{tag}/
      # /hub:link:changelog
```

The job collects the files of all channels into one JSON array with the step `Merge the links` that every action of the line shares (`jq -c -s '.'` over `.hub-links/*.json`; no file gives `[]`, a broken file fails the step), and passes it to every publication as the input `links`.

`npx github:octomation/changelog-action#v0.6.1 connect --catalog-repository <owner>/<changelog repository> --notes-url https://<project site>/changelog/{tag}/` writes this region between `# hub:links begin` and `# hub:links end`, after the region of `brew` if there is one, else right after the begin marker. The changelog repository is named by whoever connects: the region keeps it, and connect never takes it from another workflow. `--project` names the project when its name in the changelog differs from the repository's. It takes `notes-url`, `project` and `note` from the region or from the announcement step of the release workflow when they are not given; without `notes-url` the region goes without it. The step pins the action by the commit of the tag of its own version, read with `git ls-remote` (an annotated tag peeled to its commit), as `@<sha> # vX.Y.Z`; `--pin <sha>` names the commit instead. Without the network it keeps a commit the region pins already, else writes the tag with `# pin: sha after release` and prints a note; the next run with the network pins the commit. A second run changes nothing. A changed region is replaced whole, a newer one is left. Without `cd.hub.yml` it writes the file from the skeleton the hub actions' skills share, with this region only; the job `hub` of the release workflow that calls it comes with the skill of the first hub. A project may announce either through `# hub:publish:changelog v1` in `cd.hub.yml` (with `links` as neighbours) or through `# hub:announce:changelog v1` in the release workflow. `--channel <name>` names the channel, `changelog` by default: the region `# hub:link:<name> v1` and the file `.hub-links/<name>.json`, so that one project links two changelog repositories; the names of other jobs of the workflow (outside `# hub:publish:<name> v1`) and of the other types (`install`, `brew`, `vanity`, `skills`) are refused. connect also brings the step `Merge the links` of the job `links` to the shared one: the earlier step, which collected an object by channel name, is replaced and the message says so; a step of another form is refused with its line.

The link is one JSON object, `#ChangelogRef` of the contract:

```json
{
  "type": "changelog",
  "showcase": "octolab/changelog",
  "name": "reminders",
  "tag": "v0.1.1",
  "notes": "https://reminders.octolab.org/changelog/v0.1.1/",
  "slogan": "Deadline windows for you and your agents"
}
```

- **`showcase`** is `catalog-repository`, the changelog repository the channel publishes into; **`name`** is the project's name there, `project` or the repository name; **`tag`** is the release.
- **`notes`** is the note of the release on the project's site: `notes-url` with `{tag}` replaced by the tag, the announcement's `links.notes`; `null` without `notes-url`.
- **`slogan`** is the slogan of the announcement: the heading `# vX.Y.Z — Slogan.` of the note at the tag, without the closing period. A slogan that a neighbour's line refuses, such as a lone period, is `null`, with a warning (`#ChangelogLinkSlogan`).
- **No link** means no file, an empty output and a green step. That happens when the tag is not a stable `vX.Y.Z` (a prerelease or a branch), when the repository is not public, when the tag has no published release on GitHub or it is a draft or a prerelease there, or when there is no note for the tag: what `publish` would not announce gets no link either.
- **A failure** is a red step that `continue-on-error` keeps from stopping the publications. That happens when the note breaks the rules above, when `notes-url` is not a plain https URL, when `catalog-repository` or `project` is missing or malformed, or when the repository cannot be read.
- `link` reads only the checkout of the tag, and the project's repository and the release of the tag on GitHub, with `github-token`. It never reads a changelog repository, and it does not ask whether the changelog repository has announced the release.

## In a neighbour's record

Every card and announcement of the same release keeps the links it was given under `neighbors`, a list, in the order the publisher passed them, without a link to its own showcase. A link holds facts only, never the address of a page or a command: Hugs builds those from the link and the site of its showcase in the lock of the family. A link whose showcase is not in the lock is not shown.

A link says the publisher declared that channel for this release; it does not prove the other showcase has accepted it. A link that a later note or a new `notes-url` would change comes into a record when the project publishes there again.
