---
code: CHGA-5
id: I_kwDOWEWqCs8AAAABpwvwsw
databaseId: 7097544883
number: 11
url: https://github.com/octomation/changelog-action/issues/11
title: "announce: the announcement carries the links of the other channels of the release"
issueType: Feature
labels:
  - "effort: medium"
  - "impact: high"
  - "scope: code"
  - "scope: docs"
  - "type: feature"
assignees:
  - kamilsk
milestone: null
parent: null
issueFields: {}
state: OPEN
stateReason: null
duplicateOf: null
createdAt: 2026-12-18T08:12:49Z
updatedAt: 2026-12-25T11:04:59Z
lastEditedAt: 2026-12-25T11:04:58Z
closedAt: null
---

# announce: the announcement carries the links of the other channels of the release

## Motivation

A release may go into several showcases at once, and every card is to link the others: the Formula links the install script, the module and the announcement, and so on. The cards of brew, install, vanity and skills do, because the hub workflow gives each of them the links the job `links` collected. The announcement in a changelog does not: the job `changelog` that the skill writes into the release workflow passes no `links`, so `neighbors` of its record is empty, whatever the release published elsewhere.

Every announcement the release workflows wrote has no neighbours: v1.1.0 of octomation/go-module, go-tool and go-service, which published a module, a Formula and an install script in the same run, and every release of the five hub actions. The only records with neighbours in octolab/changelog are v1.0.x of the three templates, written by hand after the other showcases held the release. A record is not rewritten once it is there, so a later run cannot add the links.

The owner's decision: the links to the neighbouring showcases are required in an announcement, as in every other card.

octolab/hugs#100 is the task of the whole line: the announcement becomes a publish job of `cd.hub.yml`, and this issue is the part of the action and its skill.

## PoC

```bash
# the announcement of a release that also went to the tap, to install and to vanity
$ curl -s https://raw.githubusercontent.com/octolab/changelog/main/history/go-tool/2026-12-18-v1.1.0.json | jq '.neighbors'
[]
# the hand-made record of the release before it
$ curl -s https://raw.githubusercontent.com/octolab/changelog/main/history/go-tool/2026-12-17-v1.0.0.json | jq '[.neighbors[].type]'
["brew", "install", "vanity"]
```

The job `changelog` of `templates/announce.changelog.yml` needs only the job that releases and calls the action without `links`; the skill's guide says so in words: "The job `changelog` passes no `links`, so its announcement has no neighbours".

## Acceptance criteria

- [ ] The announcement a connected project's release writes holds in `neighbors` the link of every other channel the same run publishes to, the same links the other cards get, less the link to the changelog itself.
- [x] A release that publishes nowhere else still announces, with empty `neighbors`, and a project without a hub workflow needs nothing new.
- [ ] A failed announcement is still rerun alone, and a rerun writes the same links.
- [x] The announcement does not wait for the other showcases to be written: it needs the links, not the cards.
- [ ] The skill moves a connected project to the new job when it is run again, and tells a person what it cannot move; the markers stay v1.
- [ ] The guide of the skill, the block `hub:changelog` and the page about the link for the neighbours say how the links reach the announcement.
- [x] The repository's own release workflow announces with the links of its skill.

## Out of scope

- The records already written without neighbours: whether they are completed by hand is decided in the changelog repository.
- The links the other cards hold to the announcement: they work today.
- The order and the form of a link: the contract of Hugs holds them.
