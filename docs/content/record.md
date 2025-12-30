---
title: The announcement
description: The announcement changelog-action writes — its path, its fields, its canonical bytes, the three kinds of #ChangelogVersion (release, milestone, revival), its neighbours, and how to vet it.
---

# The announcement

One announcement is one file, `history/<project>/<day>-<key>.json` in a changelog repository, with its picture `<day>-<key>.png` next to it. The form is the contract of Hugs, number 1: the package `schema/` of [octolab/hugs](https://github.com/octolab/hugs), kept unchanged in the action's [`dist/schema/hugs/`](https://github.com/octomation/changelog-action/tree/main/dist/schema/hugs). The action checks every announcement against `#ChangelogVersion` before writing it. An announcement holds facts only, never the address of a page or a command.

## A release

A sample announcement, byte for byte as the action writes it:

```json
{
  "schema": 1,
  "type": "changelog",
  "kind": "release",
  "project": {
    "name": "reminders",
    "emoji": "📅",
    "about": "AI-native reminders.",
    "url": "https://reminders.octolab.org/",
    "kind": "service"
  },
  "repository": "tact-app/reminders",
  "repository_id": 1477481831,
  "tag": "v0.1.1",
  "sha": "3f9c2e1a8b7d6c5e4f3a2b1c0d9e8f7a6b5c4d3e",
  "milestone": null,
  "published_at": "2026-12-03T09:12:44Z",
  "slogan": "Deadline windows for you and your agents",
  "description": "Track active deadlines in a local Markdown vault.",
  "links": {
    "release": "https://github.com/tact-app/reminders/releases/tag/v0.1.1",
    "notes": "https://reminders.octolab.org/changelog/v0.1.1/",
    "page": null
  },
  "thumb": "2026-12-03-v0.1.1.png",
  "written_by": "octomation/changelog-action@v0.4.3",
  "neighbors": [
    {
      "type": "brew",
      "showcase": "octolab/homebrew-tap",
      "name": "reminders",
      "tag": "v0.1.1",
      "package": "formula",
      "service": false
    }
  ]
}
```

| Field | What it is | From |
|:--|:--|:--|
| `schema` | `1`, the number of the contract | |
| `type` | `changelog`, the type of the showcase | |
| `kind` | `release` | |
| `project.name` | the name in the path of the changelog repository, kebab-case, held by one repository by its line in `ownership.yml` | the `project` input, or the repository's name |
| `project.emoji` | one emoji, or `null` | the description of the repository |
| `project.about` | what the project is, one line, or `null` | the description of the repository |
| `project.url` | the https homepage of the repository, or `null`: the name then leads to the repository | the repository on GitHub |
| `project.kind` | a kind below, or `null` | the `kind` input, else the Template flag or the topic `kind--<kind>`, else `action` for `*-action` |
| `repository` | `owner/name`, as it was named then | the repository on GitHub |
| `repository_id` | its GitHub id, which survives a transfer or a rename | the repository on GitHub |
| `tag` | the stable tag `vX.Y.Z`; the key of the announcement in its path | `tag` or `source-tag` |
| `sha` | the commit the tag points to | the tag |
| `milestone` | `null` for a release | |
| `published_at` | when the release was published, in UTC to the second | the GitHub release |
| `slogan` | the headline in the feed, at most 48 characters, without a closing period | the heading of the release note |
| `description` | one line of at most 400 characters, or `null` | the front matter of the release note |
| `links.release` | `https://github.com/<repository>/releases/tag/<tag>` | |
| `links.notes` | the release note on the project's own site, or `null` | `notes-url` |
| `links.page` | `null` for a release | |
| `thumb` | `<day>-<key>.png` when the picture is next to the announcement, else `null` | the `thumb` input |
| `written_by` | who wrote the announcement: `octomation/changelog-action@vX.Y.Z` | the version of the action |
| `neighbors` | the links of the other channels of the same release | the `links` input |

`written_by` is the action's own version, from its `package.json`, whatever ref the workflow pins.

Every key is required, in every kind: an announcement says `null` where it has nothing to say, and never leaves a key out. A URL, `project.url`, `links.notes` or `links.page`, is https with a host name and the plain characters only: no quotes, angle brackets, backslashes, spaces, controls or user info; it may hold `& ; $ ( )`, so a site escapes it in HTML. An emoji holds no ASCII, letters, digits, spaces or controls, and at most 8 code points. The action leaves out of the card what the contract would refuse, with a warning.

## The path

The announcement is `history/<project>/<day>-<key>.json`, where `<day>` is the UTC day of `published_at` and `<key>` the tag: `history/reminders/2026-12-03-v0.1.1.json` above, with `history/reminders/2026-12-03-v0.1.1.png` next to it. Its id in a feed is `<day>-<project>-<key>`. The action finds the announcement of a project and tag on any day, so a rerun on another day finds the same one.

## The bytes

The JSON is in canonical form: two-space indentation, the keys in a fixed order, as above, every character from U+007F on escaped as `\uXXXX`, and a final newline. Anything absent is `null`. So the emoji 📅 of the example is written `"📅"`.

Two runs of one release write the same bytes. An announcement that differs from what a rerun would write stays as it is, with a warning; see [the decision](/publish/#6-the-decision).

## The kinds of event

`kind` tells what happened:

- **`release`**: a stable release of a project, published by its release workflow. The action writes only these.
- **`milestone`**: a step of a project without a release, such as a research milestone closed, a site redesigned, or a project started (the milestone `started`). Its key is the field `milestone`, in kebab-case, never `revived`.
- **`revival`**: a project brought back to life, such as a hub that was down. Its key is `revived`.

A changelog repository writes milestones and revivals by hand, with `written_by: "manual"`. They have every key of a release; `tag`, `sha`, `links.release` and `links.notes` are `null`, a revival's `milestone` is `null` too, and `links.page` says where to read about it, or is `null`.

## The kinds of project

`project.kind` is one of `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template` or `site`, the kinds in use, or `null`; a topic `kind--<kind>` may give a value outside them, lowercase words joined by single hyphens, which the contract takes as it is. Research news and site news differ by the kind.

## Neighbours

`neighbors` is the input `links` as the publisher passed it: the JSON array the jobs `link` of `cd.hub.yml` collect, one link of the contract (`#Neighbor`) for each channel of the same release into another showcase. The action keeps them in their order, less a link of any type to the changelog repository itself. Two links of one type to one showcase, or a link of no known form, refuse the input before any call. Without `links` the list is empty. See [the link for the neighbours](/hubs/).

## Vet an announcement

Vet an announcement with `#ChangelogVersion` and every file of the package:

```sh
cue vet -c -d '#ChangelogVersion' dist/schema/hugs/*.cue history/reminders/2026-12-03-v0.1.1.json
```

What CUE cannot see, a changelog repository checks across its announcements with [`changelog-action check`](/changelog-repository/#the-check), which also vets each one:

- `history/` holds a directory for each project, and a project directory holds announcements and their pictures only;
- an announcement is `history/<project.name>/<UTC day of published_at>-<key>.json`, where the key is the tag, the milestone or `revived`;
- `thumb` is `<day>-<key>.png` exactly when the picture is there, and the picture passes the rule of [the picture](/project/#the-picture);
- every announcement, hand-written ones included, carries the `repository_id` of its project's line in [`ownership.yml`](/changelog-repository/#ownershipyml), and every project with announcements has a line there.

## Frozen announcements

An announcement of the tag from another commit or repository is frozen: the action refuses, and only the owner of the changelog repository edits it. An announcement of the same release that someone has edited by hand stays as it is, with a warning.
