---
code: CHGA-1
id: I_kwDOWEWqCs8AAAABk5BGRA
databaseId: 6770673220
number: 1
url: https://github.com/octomation/changelog-action/issues/1
title: "announce: research a simple way for a release to pass announcement parameters"
issueType: Task
labels: []
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: OPEN
stateReason: null
duplicateOf: null
createdAt: 2026-12-03T14:22:17Z
updatedAt: 2026-12-03T15:07:46Z
lastEditedAt: 2026-12-03T15:07:46Z
closedAt: null
---

# announce: research a simple way for a release to pass announcement parameters

## Motivation

v0.1.0 builds an announcement from what a release already has: the slogan from the heading of the release note, the description from its front matter, and the `thumb` picture, `docs/public/thumb.png` by default. An announcement may need more: a short phrase written for the feed, versions in other languages, a picture made for the announcement alone. Those are attributes of the announcement, not of the release, so the owner wants them outside the project's git history, and wants to rewrite an announcement later without patching the release note.

The first scheme considered is too heavy for that: the release process keeps the texts in a git-ignored `.agents/release/vX.Y.Z/announce.json`, `release.mjs check` validates them before the tag, and after the tag push `release.mjs announce` dispatches a separate `changelog.yml` workflow with the texts as inputs. A rewrite is another dispatch with `rewrite: true`, and the action has to tell facts (frozen) from announcement fields (rewritable). It takes a second workflow, a dispatch step that can be forgotten, waiting for the release inside the action, and rules for overwriting.

The research names what the problem is in principle (who writes these attributes, when, where they live, who may change them) and finds a simpler scheme, or argues that one of the known ones is already the simplest.

## PoC

```bash
# today (v0.1.0): everything comes from the release note at the tag
$ head -4 docs/content/changelog/v0.1.1.md
---
title: v0.1.1 — Slogan.
description: What the user gets, in one or two sentences.
---

# wanted: an announcement attribute set or rewritten without a commit to the project
$ <command of the chosen scheme> v0.1.1 --phrase "…" --phrase-ru "…"
```

## Acceptance criteria

- [ ] The problem is stated: which attributes belong to an announcement rather than to a release, who writes each, when, and who may change it later.
- [ ] Candidates are compared by the same criteria: nothing committed to the project, rewrite without touching the project, no manual edit of the site, nothing private in a public job log, a rerun of a failed job gives the same result. At least: workflow_dispatch inputs, repository variables, git notes, an editable source on the site side (the site's own file or a public announcement hub), and keeping it in the release note as v0.1.0 does.
- [ ] Languages come out of the box and stay generic: any language, added by data rather than code; English is the one required, and a missing translation falls back to it with its `lang`. The record format of v0.1.0 (plain strings, `schema: 1`) moves to the per-language form as `schema: 2` with a named transition.
- [ ] A recommendation with the flow step by step, and what it changes in the action, the site and the projects; follow-up tasks are named, not started.

## Out of scope

- Implementing the scheme.
- Provenance of the records, which follows octolab/skills#8.
