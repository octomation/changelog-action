---
title: The record
description: The record changelog-action writes — its path, its fields, its canonical bytes, the three types of schema/changelog.cue (release, milestone, revival), the kinds, and how to vet a record.
---

# The record

One announcement is one record, `changelog/<date>-<project>-<key>/index.json` in a changelog repository, with its picture `thumb.png` next to it. The action owns the format: [`schema/changelog.cue`](https://github.com/octomation/changelog-action/blob/main/schema/changelog.cue). It checks every record against the schema before writing it, and a changelog repository accepts records in that form.

## A release

A sample record, byte for byte as the action writes it:

```json
{
  "schema": 1,
  "type": "release",
  "project": {
    "name": "reminders",
    "emoji": "\ud83d\udcc5",
    "about": "AI-native reminders.",
    "kind": "service",
    "url": "https://reminders.octolab.org/"
  },
  "repository": "tact-app/reminders",
  "repository_id": 1477481831,
  "tag": "v0.1.1",
  "sha": "3f9c2e1a8b7d6c5e4f3a2b1c0d9e8f7a6b5c4d3e",
  "published_at": "2026-12-03T09:12:44Z",
  "slogan": "Deadline windows for you and your agents",
  "description": "Track active deadlines in a local Markdown vault.",
  "links": {
    "release": "https://github.com/tact-app/reminders/releases/tag/v0.1.1",
    "notes": "https://reminders.octolab.org/changelog/v0.1.1/"
  },
  "thumb": "thumb.png",
  "publisher": "octomation/changelog-action@v0.1.1"
}
```

| Field | What it is | From |
|:--|:--|:--|
| `schema` | `1` | |
| `type` | `release` | |
| `project.name` | the name in the path and in the registry of the changelog repository, kebab-case | the `project` input, or the repository's name |
| `project.emoji` | one emoji, or `null` | the description of the repository |
| `project.about` | what the project is, one line, or `null` | the description of the repository |
| `project.kind` | one of the kinds below, or `null` | the `kind` input, or `action` for `*-action` |
| `project.url` | the https homepage of the repository, or `null`: the name then leads to the repository | the repository on GitHub |
| `repository` | `owner/name`, as it was named then | the repository on GitHub |
| `repository_id` | its GitHub id, which survives a transfer or a rename | the repository on GitHub |
| `tag` | the stable tag `vX.Y.Z`; the key of the record in its path | `source-tag` |
| `sha` | the commit the tag points to | the tag |
| `published_at` | when the release was published, in UTC to the second | the GitHub release |
| `slogan` | the headline in the feed, at most 48 characters, without a closing period | the heading of the release note |
| `description` | one line of at most 400 characters, or `null` | the front matter of the release note |
| `links.release` | `https://github.com/<repository>/releases/tag/<tag>` | |
| `links.notes` | the release note on the project's own site, or `null` | `notes-url` |
| `thumb` | `thumb.png` when the picture is next to the record, else `null` | the `thumb` input |
| `publisher` | who wrote the record: `octomation/changelog-action@vX.Y.Z` | the version of the action |

`publisher` is the action's own version, from its `package.json`, whatever ref the workflow pins.

Every key is required, in every type: a record says `null` where it has nothing to say, and never leaves a key out. A URL, `project.url`, `links.notes` or `links.page`, is https with a host name and the plain characters only: no quotes, angle brackets, backslashes, spaces, controls or user info; it may hold `& ; $ ( )`, so a site escapes it in HTML. An emoji holds no ASCII, letters, digits, spaces or controls, and at most 8 code points. The action leaves out of the card what the schema would refuse, with a warning.

## The path

The record lives in `changelog/<date>-<project>-<tag>/`, where `<date>` is the UTC day of `published_at`: `changelog/2026-12-03-reminders-v0.1.1/` above. The action finds the record of a project and tag on any day, so a rerun on another day finds the same record.

## The bytes

The JSON is in canonical form: two-space indentation, the keys in a fixed order, as above, every character from U+007F on escaped as `\uXXXX`, and a final newline. Anything absent is `null`. So the emoji 📅 of the example is written `"\ud83d\udcc5"`.

Two runs of one release write the same bytes. A record that differs from what a rerun would write stays as it is, with a warning; see [the decision](/publish/#6-the-decision).

## The types

The schema has three types of record, each with its own definition:

- **`#Release`**: a stable release of a project, published by its release workflow. The action writes only these.
- **`#Milestone`**: a step of a project without a release, such as a research milestone closed, a site redesigned, or a project started (the milestone `started`). Its key is the field `milestone`, in kebab-case, never `revived`.
- **`#Revival`**: a project brought back to life, such as a hub that was down. Its key is `revived`.

A changelog repository writes milestones and revivals by hand, with `publisher: "manual"`. They have the fields of a release except `tag`, `sha` and the release's two links; a milestone adds the field `milestone`, and the only link of either is `links.page`, where to read about it, or `null`.

## The kinds

`project.kind` is one of `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template` or `site`, or `null`. Research news and site news differ by the kind.

## Vet a record

Vet a record with the definition of its type: `#Record`, the union of the three, reports a failure as an empty disjunction.

```sh
cue vet -c -d '#Release' schema/changelog.cue index.json
```

What CUE cannot see, a changelog repository checks across its records with [`changelog-action check`](/changelog-repository/#the-check), which also vets each record by its type:

- the directory is `<UTC day of published_at>-<project.name>-<key>`, where the key is the tag, the milestone or `revived`, and holds `index.json` and an optional `thumb.png`;
- `thumb` is `thumb.png` exactly when the picture is there, and the picture passes the rule of [the picture](/project/#the-picture);
- one `project.name` belongs to one `repository_id`, for good;
- a record published by the action is admitted by the repository's `PUB_CHANGELOG`.

## Frozen records

A record of the tag from another commit or repository is frozen: the action refuses, and only the owner of the changelog repository edits it. A record of the same release that someone has edited by hand stays as it is, with a warning.
