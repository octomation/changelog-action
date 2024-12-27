# Agent guide

This repository is a publisher of release announcements. A project's release workflow calls the action after a stable release. The action writes one announcement of the release, `history/<project>/<day>-<tag>.json` with the project's picture `<day>-<tag>.png` next to it, into the changelog repository the caller names, a showcase of the Hugs family. Hugs builds its feed from the announcements. The form is the contract of Hugs, a copy of its package in `schema/hugs/`. Read this before changing anything.

## Layout

```text
action.yml              node24 action: the inputs and outputs of an announcement
scripts/action.mjs      the entry point: inputs, outputs, step summary; command publish, check or link
scripts/attention.mjs   warnings and notices: annotations, and the block Needs attention of the summary
scripts/publish.mjs     the publication through the GitHub API: release checks, announcement, hugs.json, gate and the line of the name in ownership.yml at each attempt, commit
scripts/prepare.mjs     command check: the announcement a release would get, from the workspace, before the release exists; with catalog-repository, where its name stands in ownership.yml
scripts/link.mjs        command link: the link of the changelog channel for its neighbours, #ChangelogRef
scripts/neighbors.mjs   the input links: the neighbours of an announcement, checked with #Neighbors
scripts/connect.mjs     the region hub:link:changelog of a publisher's cd.hub.yml
scripts/check.mjs       the check of a changelog repository, shared with publish and prepare
scripts/ownership.mjs   ownership.yml of a changelog repository: the line grammar, its serializer, where a name stands
scripts/cli.mjs         changelog-action check and connect, the package's command (bin/)
scripts/note.mjs        what a project provides: the release note, the picture, the card
scripts/record.mjs      the announcement, its path, its URLs and its canonical bytes
scripts/gate.mjs        PUB_CHANGELOG, {"<repository id>": "owner/repo"}: parsing, the decision by id, the command that admits a repository
scripts/cue.mjs         cue v0.18.0, downloaded and checked by sha256; the same file in every hub action
scripts/schema.mjs      schema/hugs/: the vet of announcements, links and neighbours
scripts/github.mjs      REST and GraphQL on fetch, the client of install-action
schema/hugs/            the contract of Hugs, number 1: a copy of the package of octolab/hugs schema/, unchanged
examples/changelog/     a changelog as the action writes it, rewritten by UPDATE_EXAMPLES=1 npm test
examples/link.json      the link of the example release, #ChangelogRef, rewritten the same way
tests/                  unit tests and the publication against an in-memory GitHub
tests/fixtures/showcase the changelog showcase of the made-up family of the contract
docs/                   the site at changelog-action.octolab.org: Nextra, see docs/README.md
docs/content/changelog/ the release notes, also the bodies of the GitHub releases
docs/public/thumb.png   the picture of the project, rendered from docs/scripts/thumb.html
.github/scripts/pages.mjs  the Pages guardrails of cd.docs and doctor
.github/settings.json   the Pages domain, with HTTPS enforced; SHA pins required for actions
```

The action has no npm dependencies and no build. The package (`files`) is `bin/`, `examples/`, `schema/` and `scripts/`: a changelog repository pins it and runs `changelog-action check`. The site in `docs/` has dependencies of its own, in `docs/package.json`; the action never loads them. Node 22 or later locally, with cue v0.18.0 on `PATH` (or `CUE_BIN` naming it); if it is missing, the tests download it like the action does.

## Checks

```sh
npm test
actionlint
(cd docs && npm ci && TARGET=static SITE_URL=https://changelog-action.octolab.org/ npm run build)
```

`ci` runs actionlint and the tests on Linux on pushes to `main`, on pull requests, and monthly. `cd` runs all of `ci` on a version tag, publishes the release, and then announces it with the action itself (`uses: ./`): in `octolab/changelog` and on the maker's own site.

`cd.docs` builds the site on every change to `docs/`, and on `main` deploys it to GitHub Pages at `changelog-action.octolab.org`. Before the build it checks that Pages serves the domain of `.github/settings.json` with Enforce HTTPS on; after the deploy, that the site serves its pages and assets and that `http://` and the default `octomation.github.io/changelog-action/` redirect to it. `doctor` repeats both checks daily, since a change in Settings → Pages triggers nothing. Dependabot proposes updates of the actions and of the site's npm packages in `docs/` weekly, on Monday.

Maintenance runs on schedule: `cleanup.stale` marks and closes inactive issues and pull requests daily (`status: pending` exempts one), and `cleanup.runs` deletes completed workflow runs monthly.

Workflow rules:
- `permissions: contents: read` at the top, wider only on the job that needs it;
- every `uses:` pinned as the paragraph below says, and Node.js to an exact version;
- `persist-credentials: false` on every checkout;
- no `${{ }}` inside `run:`.

Every `uses:` in the workflows and templates is pinned to a full commit SHA with the version in a comment (`@<sha> # vX.Y.Z`); `npx github:owner/repo#<sha>` likewise. Dependabot moves the `uses:` pins; the connection skill writes the publisher's pins on the action itself. Here that is `changelog-action connect`: it reads the commit of the tag of its own version with `git ls-remote` (an annotated tag peeled to its commit) and pins the action to that commit, with the version in a comment; `--pin <sha>` names the commit instead; without the network it keeps a commit the region pins already, else writes the tag with `# pin: sha after release` and a note. The image of actionlint is pinned by its digest. `.github/settings.json` requires SHA pins (`actions.sha_pinning_required`); a tag pin fails the workflow on GitHub.

## The contract

`schema/hugs/` is the contract of Hugs, number 1: a copy of the package of `octolab/hugs` `schema/`, every `*.cue` file byte for byte. It is the contract with every changelog repository, with every project, and with the other channel actions whose links an announcement keeps.

- The action never edits the copy. A change of the form is a change of the package in `octolab/hugs`, with the next number; the action takes the new package whole, as a new copy.
- An announcement passes `#ChangelogVersion`; the link of `command: link` passes `#ChangelogRef`; the input `links` passes `#Neighbors`. `publish` checks the announcement before the commit, and refuses to write into a changelog repository whose `hugs.json` is missing, of another type, or accepts an older contract than `CONTRACT` in `scripts/schema.mjs`.
- An announcement holds facts, never the address of a page or a command: Hugs makes those from the facts and the configuration of the showcases.
- The rules CUE cannot see live in `scripts/check.mjs`, and `publish` runs them on its announcement: never write a rule only in the prose.
- `ownership.yml` at the root of a changelog repository holds its names: `<name>: {"<repository id>": "owner/repo"}` per line, sorted bytewise by name, each once, nothing else, LF and a final newline; an empty file holds none. The grammar is the same in every action of the Hugs line and is not part of the CUE contract; `scripts/ownership.mjs` parses it without a YAML dependency and writes it back byte for byte. The key is the project, the directory `history/<project>/`; the id decides, the label never does. One repository may hold several projects.
- Who writes it: `publish` claims a name with no line in the commit of its announcement, or by a rerun of an announced release in a commit of its own (after reading every announcement of the name, fail closed), rewrites the label of its own line when the repository was renamed, and refuses a line of another id. A maintainer reserves a name by hand; only removing the line frees it. `check` fails without the file, on a record without its line, and on a record of another id than its line. The gate never reads or writes it. Never derive the holder of a name from the announcements beside the file.
- `README.md` holds the project's side ("What a project provides"), the neighbours' side ("The link for the neighbours") and the repository's side ("What a changelog repository provides"). Change them together with the code.
- The announcement's bytes are canonical: two runs of one release must write the same bytes, which a test keeps. A change of the key order or of escaping rewrites nothing that is already published, but it makes a rerun warn.

Privacy: a changelog repository may be private. The log of the public job carries only:
- the announcement, which comes from the public project and its workflow;
- the decision, with the path of this project's announcement and the commit id;
- when the name is held by another repository, its line of `ownership.yml`, the label and the id, which the refusal quotes;
- the errors of `cue vet`.

Never log the registry, `hugs.json`, the rest of `ownership.yml` and of the tree under `history/`, or a response body of the changelog repository's API. Its client is opaque (`client(token, { opaque: true })`): its errors carry the method, the path and the status only. The gate's messages are fixed strings.

## A changelog repository refused the announcement

The message ends with the command that admits the repository to `PUB_CHANGELOG`: it adds the pair of its id and `owner/repo`. The gate admits repositories and holds no names; a refusal for a name held by another repository is the changelog repository's rule, kept in its `ownership.yml`, and the fix is another `project` input or a maintainer's move of the line, not the gate. It needs an owner of the changelog repository's organization, using their own `gh`. Print it, and run it only with the owner's OK in the conversation. Then rerun the failed job and nothing else: `gh run rerun <run-id> --failed`.

## Versions

A release is a signed tag `vX.Y.Z`, never moved or deleted. There is no floating major tag. The series starts at `v0.1.0`; 1.0.0 is a separate decision.

| Change | Before 1.0 | After 1.0 |
|:--|:--|:--|
| a fix inside; callers change nothing | patch | patch |
| something new; existing calls work as before | patch | minor |
| callers or changelog repositories must change, or a release that passed before is now refused | minor | major |

`version` in `package.json` is the action's version, and the `written_by` of its announcements, whatever ref a workflow pins. `cd` refuses a tag that differs from it.

A breaking change opens a new minor, as the table says, and its release note marks the breaking items: the rework of the gate opens v0.3. v0.2.2 stays what it was released as, a patch of v0.2 that moved every announcement to contract 1 of Hugs.

## Releasing

Immutable releases are on: once a release is published, its tag can't be moved or deleted. Even before the release, nobody but the repository admin can move or delete a `v*` tag: the ruleset `release tags` refuses it from the moment the tag is pushed. On `main`, the ruleset `main` requires signed commits and linear history and refuses deletion and force pushes. The repository admin bypasses both rulesets, so the maintainer can reword a pushed commit or fix anything by hand.

1. `ci` is green on `main`.
2. Write `docs/content/changelog/vX.Y.Z.md`.
   - Front matter `title` and `description`, then the heading `# vX.Y.Z — Slogan.` (slogan at most 48 characters), then what changes for the callers.
   - The announcement takes its slogan and description from this file.
   - Set `version` in `package.json`, update the version label in `docs/scripts/thumb.html`, and re-render `docs/public/thumb.png` (2400×1260): `PLAYWRIGHT_CHANNEL=chrome node docs/scripts/thumb.mjs`.
   - Rewrite the example, whose `written_by` is the version: `UPDATE_EXAMPLES=1 npm test`.
   - Bring the site along: the note's label in `docs/content/changelog/_meta.js`, a card on top of `docs/content/changelog/index.mdx` (the previous one becomes `STABLE`), and every pin of the previous version; only old notes and changelog cards may keep it: `grep -rn 'vX\.Y\.W' README.md docs/README.md docs/content docs/components`. A workflow example pinned by SHA (`@<sha> # vX.Y.W`) cannot name the commit of the release it is part of: it moves to the commit of the new tag in the first commit after the release. Pages that describe a changed input, output, decision or message change with it; run the docs build of the Checks.
3. Write the tag annotation to a file outside the repository, following the previous tag.
4. Tag, then push the note's commit together with the tag:

   ```sh
   git tag -s vX.Y.Z -F "$annotation"
   git tag -v vX.Y.Z
   git push --atomic origin main vX.Y.Z
   ```

   `cd` runs all of `ci` on the tag, then checks the tag. It runs the action at the tag with `command: check`: the note and the picture must pass what the action asks of a project, and their announcement must pass the contract, so an announcement that would be refused never gets a release. `npm test` runs the same check on the newest note, so `ci` on `main` catches it before the tag. Then `cd` publishes the release with the note's heading as the title, and announces it.
5. `cd` is green, and the announcement is in the changelog repository.

If the announcement fails after the release is out, there are two ways to retry:
- rerun its job: `gh run rerun <run-id> --failed`;
- dispatch `cd` with the tag: `gh workflow run cd.yml -f tag=vX.Y.Z`. The announcement in `octolab/changelog` then runs the code of `main`, so a bug of the action at the tag never needs the tag moved. `-f dry-run=true` builds and checks the announcement without writing it.
