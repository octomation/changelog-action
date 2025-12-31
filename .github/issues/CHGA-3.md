---
code: CHGA-3
id: I_kwDOWEWqCs8AAAABpLgqxg
databaseId: 7058500294
number: 9
url: https://github.com/octomation/changelog-action/issues/9
title: "skill: one rule across the hub skills for a workflow that runs on tags"
issueType: Task
labels:
  - "effort: medium"
  - "impact: medium"
  - "scope: code"
  - "scope: test"
  - "type: improvement"
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: OPEN
stateReason: null
duplicateOf: null
createdAt: 2026-12-16T17:22:12Z
updatedAt: 2026-12-17T14:35:08Z
lastEditedAt: 2026-12-17T14:35:08Z
closedAt: null
---

# skill: one rule across the hub skills for a workflow that runs on tags

## Motivation

Every hub skill has to find the release workflow of a project, and each one decides in its own way whether a workflow runs on a push of a tag. The same repository therefore gets different answers from the skills it runs one after another:

| Skill | A workflow runs on tags when |
|:------|:-----------------------------|
| changelog-action | its `push` is not limited to branches alone: no filter, `tags`, `tags-ignore` or paths only; also `create` and `workflow_run` |
| vanity-action | `on: push` has a key `tags:`, whatever its patterns |
| skills-action | the text before `jobs:` has a key `tags:` or `tags-ignore:` |
| brew-action | the `on` block holds the words `push` and `tags` |
| install-action | the file holds a line `push:` and a line `tags:` |

None of them reads the patterns. A filter that only excludes, `tags: [ '!*' ]`, stands in the CI of several projects of the line to keep tags out, and every skill takes it for a workflow that runs on tags: vanity-action then refuses with "more than one workflow runs on tags" or looks for a release job in CI (https://github.com/octomation/vanity-action/issues/11), and a maintainer removes the filter to get connected. The hub actions already share files that must agree, such as `scripts/ownership.mjs` and `scripts/cue.mjs`; this rule is one more.

## Scope

One rule that tells whether a workflow can run on a push of a tag, written once and carried as the same file by the connect scripts of changelog-action, vanity-action, skills-action, brew-action and install-action. It reads the triggers for certain, as `yaml.mjs` of this skill does, and reads the patterns of `tags` and `tags-ignore` far enough to tell a filter that can admit a tag from one that cannot. What a skill does with the answer stays its own.

## Acceptance criteria

- [ ] The rule is one file with its tests, the same bytes in the five hub actions, and each connect script decides "runs on tags" with it and nothing else.
- [ ] A `push` limited to branches alone runs on no tag; a `push` whose `tags` filter holds only patterns that start with `!` runs on no tag; `tags: [ 'v*' ]` and a mix such as `tags: [ 'v*', '!v*-rc*' ]` run on tags; `tags-ignore` is decided by its patterns. Each case is checked against the documentation of GitHub Actions and named in the tests with the flow and the block form of the filter.
- [ ] A trigger the rule cannot read for certain is named as such, with its file and line, and is never taken for either answer silently.
- [ ] The two cases of https://github.com/octomation/vanity-action/issues/11 end with the minimal `cd.yml` written, and that issue is closed by the release of vanity-action that carries the rule.
- [ ] A job that a hub skill writes for a tag starts only on the tags its channel publishes. A release workflow that also runs on prerelease tags, such as `v1.2.0-rc1`, gets a job condition that leaves them out, the same in every channel. Today the job that announces in the changelog takes the condition of the release job: on a prerelease tag it starts and mints the token of the publisher before `publish` answers "only stable releases are announced", while the job `hub` of the same workflow is skipped.
- [ ] The documentation of each skill states the rule in the same words.

## Out of scope

- Matching the patterns against the tags a repository really has.
- What makes a job a release job, and the choice among several workflows that do run on tags.
- When a skill may write the release workflow itself: the task about what connect hands over to a person.
