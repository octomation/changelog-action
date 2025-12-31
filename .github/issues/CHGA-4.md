---
code: CHGA-4
id: I_kwDOWEWqCs8AAAABpLgwAw
databaseId: 7058501635
number: 10
url: https://github.com/octomation/changelog-action/issues/10
title: "skill: connect hands a project to a person only where something can compete with the release"
issueType: Feature
labels:
  - "effort: medium"
  - "impact: medium"
  - "scope: code"
  - "scope: docs"
  - "type: improvement"
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: OPEN
stateReason: null
duplicateOf: null
createdAt: 2026-12-16T17:22:16Z
updatedAt: 2026-12-16T17:22:17Z
lastEditedAt: null
closedAt: null
---

# skill: connect hands a project to a person only where something can compete with the release

## Motivation

connect writes the release workflow only on proof that nothing competes with it, and hands everything else to a person. The proof is strict in the right place, yet it also stops on things that cannot compete, and the only way past it today is to change the project's own workflows until the reader is satisfied. Three templates of the line were connected that way: the precise path of the hub workflow in the paths filter of CI became a mask, and the minimal `cd.yml` was copied from the templates of the skill by hand, its `<inputs>` line removed.

Two stops are of that kind:

- a mention of `cd.hub.yml` in a `paths` filter counts as a workflow that may run the hub already, though a filter of paths runs nothing;
- a workflow on `workflow_run` counts as one that may make the release, though with `contents: read` on every job it can neither create a release nor push a tag.

And when the stop is right, the person gets no way to answer it but an edit: there is no flag that names the release workflow or says there is none, and the `cd.yml` the skill would have written is not shown.

## PoC

```console
$ grep -n -B2 -A2 cd.hub .github/workflows/ci.yml
8-    paths:
9-      - '.github/workflows/ci.yml'
10:      - '.github/workflows/cd.hub.yml'
$ node skills/changelog-action/scripts/connect.mjs --catalog-repository octolab/changelog --dry-run
…
Needs a person: the skill could not settle these for certain and left them as they are:
- .github/workflows/ci.yml:10: it names cd.hub.yml outside the call of the release workflow (.github/workflows/ci.yml:10): the hub may run from there already, so no job hub is added; check it, or add the job of templates/hub.job.yml by hand
```

```console
$ sed -n '3,9p' .github/workflows/warmup.caches.yml
on:
  workflow_run:
    workflows: [ CI ]
    types: [ completed ]

permissions:
  contents: read
$ node skills/changelog-action/scripts/connect.mjs --catalog-repository octolab/changelog --dry-run
…
Needs a person: the skill could not settle these for certain and left them as they are:
- .github/workflows/warmup.caches.yml:3: it can run on on: workflow_run and names no tags that take vX.Y.Z: it may make the release, so no .github/workflows/cd.yml is written and no job hub or changelog added; name the release tags (push: { tags: [ 'v*' ] }) and run the skill again, or wire the release by hand (see templates/hub.job.yml and templates/announce.changelog.yml)
```

After the change the first run adds the job hub, the second writes `cd.yml`, and a person who is still stopped answers in the command:

```console
$ node skills/changelog-action/scripts/connect.mjs --catalog-repository octolab/changelog --release-workflow .github/workflows/cd.yml
$ node skills/changelog-action/scripts/connect.mjs --catalog-repository octolab/changelog --no-release-workflow
```

## Acceptance criteria

- [ ] A mention of `cd.hub.yml` inside `paths` or `paths-ignore` of a trigger is not a mention that may run the hub; the first case of the PoC adds the job hub.
- [ ] A workflow on `workflow_run` or `create` that is read for certain and grants no job more than `contents: read` cannot make the release; the second case of the PoC writes `cd.yml`. A workflow that grants `contents: write` anywhere, or whose permissions cannot be read for certain, stops as today.
- [ ] A person can answer a stop without editing a workflow: one flag names the release workflow, another says the project has none; the report says which stop the answer overrode, and a wrong answer (a file that does not exist, or one that runs on no tag) refuses.
- [ ] Every stop that keeps `cd.yml` or a job from being written prints the text it would have written, with the inputs filled in, ready to paste.
- [ ] The post-conditions on the planned files hold as before, and the tests cover each new path and each stop that remains.
- [ ] SKILL.md and the site describe the stops that remain, the two flags and what they override.

## Out of scope

- The rule that tells whether a workflow runs on tags: the task about one rule across the hub skills.
- Recognising a release by its commands: the proof still never rests on it.
- The connect scripts of the other hub actions.
