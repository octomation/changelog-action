---
code: CHGA-2
id: I_kwDOWEWqCs8AAAABk7lDIg
databaseId: 6773359394
number: 2
url: https://github.com/octomation/changelog-action/issues/2
title: "schema: publish the record schema as a CUE module"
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
createdAt: 2026-12-03T16:32:20Z
updatedAt: 2026-12-03T16:32:21Z
lastEditedAt: null
closedAt: null
---

# schema: publish the record schema as a CUE module

## Motivation

The schema of a changelog record, `schema/changelog.cue`, is the contract between the action and every changelog repository: the action vets a record before it writes, and the repository vets every record it builds from. v0.1.0 ships the schema in the npm package of the repository, so a changelog repository pins it as `"changelog-action": "github:octomation/changelog-action#vX.Y.Z"`: the lockfile holds the commit, `npm ci` installs the same bytes locally and in CI, and Dependabot proposes the next tag. That works for a site built with npm and ties every consumer to npm.

CUE has a native way to share a schema: a module published with `cue mod publish` to an OCI registry (the central registry.cue.works, or ghcr.io through `CUE_REGISTRY`), declared by a consumer in `cue.mod/module.cue`, so that `cue vet` resolves it by itself. The owner is thinking about a CUE hub of OctoLab, where schemas like this one would live.

## Scope

- What publishing `schema/` as a CUE module takes: the module path (`github.com/octomation/changelog-action/schema` or a hub's), the registry and its authentication from a workflow, the publish step in `cd` on a tag, and versions that follow the action's tags.
- What a consumer does: `cue.mod/module.cue`, `CUE_REGISTRY` locally and in CI, and how `cue vet` and the cue pin of the consumer resolve it.
- How updates reach consumers without Dependabot, which has no CUE support: a scheduled check, Renovate, or a pin kept by hand.
- A comparison with the npm dependency of v0.1.0 on the same criteria: one source of truth, reproducible builds, updates proposed by a bot, no network at build time beyond the package manager, and what a non-npm consumer needs.
- Whether an OctoLab CUE hub changes the answer.

## Acceptance criteria

- [ ] A proof of concept: the schema published as a module to a test registry or namespace, and a consumer that vets a record against it with `cue vet` and no copy of the file.
- [ ] The comparison with the npm dependency, with a recommendation: keep npm, switch to the module, or offer both.
- [ ] If the module wins, the follow-up tasks are named: the publish step in `cd`, the README contract of a changelog repository, and the switch of the first changelog repository.

## Out of scope

- Changing the schema itself.
- Building the OctoLab CUE hub.
