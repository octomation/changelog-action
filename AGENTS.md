# Agent guide

This repository is a publisher of release announcements. A project's release workflow calls the action after a stable release. The action writes one announcement of the release, `history/<project>/<day>-<tag>.json` with the project's picture `<day>-<tag>.png` next to it, into the changelog repository the caller names, a showcase of the Hugs family. Hugs builds its feed from the announcements. The form is the contract of Hugs, a copy of its package in `dist/schema/hugs/`. Read this before changing anything.

## Layout

```text
action.yml              node24 action: the inputs and outputs of an announcement
scripts/action.mjs      source of the action entry point: inputs, outputs, step summary; command publish, check or link
scripts/attention.mjs   warnings and notices: annotations, and the block Needs attention of the summary
scripts/publish.mjs     the publication through the GitHub API: release checks, announcement, hugs.json, gate and the line of the name in ownership.yml at each attempt, commit
scripts/prepare.mjs     command check: pure zero-network announcement preview from explicit local JSON inputs (event-file or repository-file), the workspace note and picture, validated in pure JS
scripts/event.mjs       zero-network GitHub repository metadata validation, event envelope extraction, identity cross-check and local file / stdin loader
scripts/link.mjs        command link: the link of the changelog channel for its neighbours, #ChangelogRef
scripts/neighbors.mjs   the input links: the neighbours of an announcement, checked with #Neighbors
scripts/connect.mjs     the region hub:link:changelog of a publisher's cd.hub.yml
scripts/check.mjs       the check of a changelog repository, shared with publish and prepare
scripts/ownership.mjs   ownership.yml of a changelog repository: the line grammar, its serializer, where a name stands
scripts/cli.mjs         changelog-action check, connect and preview, the package's command (bin/)
scripts/note.mjs        what a project provides: the release note, the picture, the card
scripts/record.mjs      the announcement, its path, its URLs and its canonical bytes
scripts/gate.mjs        PUB_CHANGELOG, {"<repository id>": "owner/repo"}: parsing, the decision by id, the command that admits a repository
scripts/schema.mjs      dist/schema/hugs/: the vet of announcements, links and neighbours
scripts/github.mjs      REST and GraphQL on fetch, the client of install-action
dist/schema/hugs/       the contract of Hugs, number 1: a copy of the package of octolab/hugs schema/, unchanged
examples/changelog/     a changelog as the action writes it, rewritten by npm run fixtures:update
examples/link.json      the link of the example release, #ChangelogRef, rewritten the same way
skills/changelog-action/ the connection skill: SKILL.md, the AGENTS.md blocks, the templates of the jobs and the check, connect.mjs
tests/                  unit tests and the publication against an in-memory GitHub; tests/skill.test.mjs runs the skill
tests/fixtures/showcase the changelog showcase of the made-up family of the contract
tests/fixtures/skill    the job changelog as v0.3.1 of the skill wrote it, which connect brings to the matrix
tests/fixtures/spec     the cases of the axes from the topics, copied as is from tests/spec/fixtures/rules/topics.json of octomation/vanity-action: the kind is read by the same rules
docs/                   the site at changelog-action.octolab.org: Nextra, see docs/README.md
docs/content/changelog/ the release notes, also the bodies of the GitHub releases
docs/public/thumb.png   the picture of the project, rendered from docs/scripts/thumb.html
.github/scripts/pages.mjs  the Pages guardrails of cd.docs and doctor
.github/settings.json   the Pages domain, with HTTPS enforced; SHA pins required for actions
```

The action build uses npm development dependencies. The shipped package (`files`) contains `dist/` and `examples/`: the reader runs `command: vet` and local users can run `changelog-action check`. The site in `docs/` has dependencies of its own, in `docs/package.json`; the action never loads them. Node 22 or later locally, with cue v0.18.0 on `PATH` (or `CUE_BIN` naming it); if it is missing, the tests download it like the action does.

## Update the shared record package

The Hugs reader in `.github/actions/hugs/action.yml` checks `examples/changelog` in CI. Dependabot updates its SHA and version comment through the existing GitHub Actions configuration. The reader can advance ahead of the npm dependency when the package files have the same Git object IDs.

Follow the [Hugs update procedure](https://github.com/octolab/hugs/blob/main/hub/README.md#updating-a-publisher). Run the tests against the checked-in examples during a dependency change. Update the showcase reader before enabling a writer to emit new fields.

For a manual update, set the reader to the signed release commit and update the GitHub development dependency with its full SHA: `npm install --save-dev @octolab/hugs@git+https://github.com/octolab/hugs.git#<sha>`. Run `npm run build`, then `npm run check:dist -- --working-tree` and the checks below. Commit the dependency and lockfile together with the complete generated `dist/` tree. The action and npm CLI read the committed bundle and the schema under `dist/schema/hugs/`. CI installs from the lockfile and compares all output paths and bytes.

## Checks

```sh
npm test
actionlint
(cd docs && npm ci && TARGET=static SITE_URL=https://changelog-action.octolab.org/ npm run build)
```

`ci` runs actionlint and the tests on Linux on pushes to `main`, on pull requests, and monthly. `cd` runs all of `ci` on a version tag and publishes the release. Its job `hub` calls `cd.hub.yml`, which publishes the skill to the skills hub `octolab/skills` (block `hub:skills` below) with skills-action, gives it the link of the changelog, and announces the release in `octolab/changelog` and on the maker's own site with the links of the other channels, the link and the announcement by the action itself (`uses: ./`); `ci` checks the skill in the job `hub-check`.

`cd.docs` builds the site on every change to `docs/`, and on `main` deploys it to GitHub Pages at `changelog-action.octolab.org`. Before the build it checks that Pages serves the domain of `.github/settings.json` with Enforce HTTPS on; after the deploy, that the site serves its pages and assets and that `http://` and the default `octomation.github.io/changelog-action/` redirect to it. `doctor` repeats both checks daily, since a change in Settings → Pages triggers nothing. Dependabot proposes updates of the actions and of the site's npm packages in `docs/` weekly, on Monday.

Maintenance runs on schedule: `cleanup.stale` marks and closes inactive issues and pull requests daily (`status: pending` exempts one), and `cleanup.runs` deletes completed workflow runs monthly.

Workflow rules:
- `permissions: contents: read` at the top, wider only on the job that needs it;
- every `uses:` pinned as the paragraph below says, and Node.js to an exact version;
- `persist-credentials: false` on every checkout;
- no `${{ }}` inside `run:`.

Every `uses:` in the workflows, and every other action in the skill's templates, is pinned to a full commit SHA with the version in a comment (`@<sha> # vX.Y.Z`); `npx github:owner/repo#<sha>` likewise. The skill's templates and block name this action by its version only, and its connect pins them (The skill, below). Dependabot moves the `uses:` pins; the connection skill writes the publisher's pins on the action itself. Here that is `changelog-action connect`, which the skill runs: it reads the commit of the tag of its own version with `git ls-remote` (an annotated tag peeled to its commit) and pins the action to that commit, with the version in a comment; `--pin <sha>` names the commit instead; without the network it keeps a commit the region pins already, else writes the tag with `# pin: sha after release` and a note. The image of actionlint is pinned by its digest. `.github/settings.json` requires SHA pins (`actions.sha_pinning_required`); a tag pin fails the workflow on GitHub.

## The contract

`dist/schema/hugs/` is the contract of Hugs, number 1: a copy of the package of `octolab/hugs` `schema/`, every `*.cue` file byte for byte. It is the contract with every changelog repository, with every project, and with the other channel actions whose links an announcement keeps.

- Change the contract in `octolab/hugs`, update the dependency pin and rebuild here. Optional fields keep the contract number. Upgrade readers before publishers start writing those fields. A new required field or a change of meaning needs a new number.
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

## The skill

`skills/changelog-action/` connects a publisher: the blocks `hub:presentation` and `hub:changelog` of its `AGENTS.md`, the link region of its `cd.hub.yml`, the jobs `hub` and `changelog` of its release workflow and the region `check:changelog` of its CI. The skills hub publishes the folder whole, as it is at the tag, and hashes it: its tests are `tests/skill.test.mjs`, outside it.

- The link region is the action's: `connect.mjs` runs `changelog-action connect` (with `npx` at the tag of the skill's version, or a checkout given by `--action`) on a copy of the workflows, and never writes the region itself. The step it writes gives the pin and the inputs of everything else the skill writes.
- The workflows are read for certain or not at all (`scripts/yaml.mjs`, a small subset of YAML), and the planner writes what could compete only on proof that nothing competes, never by recognising a release command: the minimal `cd.yml` only when every workflow is read and none can run on a push of a tag (only a `push` limited to branches cannot), the job `changelog` only when no workflow names the action outside steps read for certain as `command: check` (or `link` in `cd.hub.yml`). The rest goes under `Needs a person` with its file and line, and `connect.mjs` exits 3 after writing the independent parts. Before anything is written, every planned workflow, `cd.hub.yml` from the action's own connect included, passes a post-condition (`wellFormed`: read whole, unique ids, the keys of what was there kept, references that resolve; a new call of `cd.hub.yml` that the planned `cd.hub.yml` takes, by `callable`; and the two rules again on the planned files when they apply); a file that fails it is left untouched and named. `tests/skill.test.mjs` keeps a table of valid but odd workflows, each one passing actionlint, to those rules.
- The templates and the block name the action by its version only, `octomation/changelog-action@vX.Y.Z` and `#vX.Y.Z`; no SHA is written in the skill.
- `blocks/presentation.md` is the common block of the hub skills, byte for byte, and a test keeps its hash: change it only together with the other hub skills.
- The skill reads and writes neither `PUB_CHANGELOG` nor `ownership.yml`: it wires zero-network `command: check` with `event-file: ${{ github.event_path }}` in CI and `cd.yml` (omitting `catalog-repository`) and prints `preview --repository-file -`, and tells people what the gate and the file ask of them.
- The action has no command that revokes a project, so the skill has no revoke.

## Versions

A release is a signed tag `vX.Y.Z`, never moved or deleted. There is no floating major tag. The series starts at `v0.1.0`; 1.0.0 is a separate decision.

| Change | Before 1.0 | After 1.0 |
|:--|:--|:--|
| a fix inside; callers change nothing | patch | patch |
| something new; existing calls work as before | patch | minor |
| callers or changelog repositories must change, or a release that passed before is now refused | minor | major |

`version` in `package.json` is the action's version, and the `written_by` of its announcements, whatever ref a workflow pins. `cd` refuses a tag that differs from it.

A breaking change opens a new minor, as the table says, and its release note marks the breaking items: the rework of the gate opens v0.3. v0.2.2 stays what it was released as, a patch of v0.2 that moved every announcement to contract 1 of Hugs.

### The markers of the skill

The hub skills keep their text in a project between markers: a block of `AGENTS.md`, `<!-- hub:<name> v1 -->` to `<!-- /hub:<name> -->`, and a region of a workflow, `# hub:<name> v1` to `# /hub:<name>`. The number in a marker is v1 and stays v1. This is a hard rule:

- Never raise the number because the text, the form or a pin between the markers changed. A skill tells an outdated block or region by what it holds and rewrites it, and a project connected earlier follows by running the skill again; the release note says so.
- The number moves only when nothing else can keep an earlier release of a skill from touching what a later one wrote. That is the maintainer's decision: ask before the change and wait for the answer in words. It is never the choice of whoever writes the code, and never a way to make a migration easier.
- The commit that raises a number says why nothing else would do. A review refuses a marker above v1 that comes without that decision, and a release does not go out with one.

## Releasing

<!-- hub:presentation v1 -->
### How the hubs present this project

The OctoLab hubs (Go modules, skills, the Homebrew tap, install scripts) build this project's card from what this repository publishes. Nothing is written by hand in the hubs, so keep these in order.

Once:

- **Repository description** — one line, `<emoji> <what it is>.` Every hub shows it.
- **Website** — the https address of the project's site, if it has one.
- **Topics** — declare the axes with topics of the form `<axis>--<value>`: one `kind--<kind>` (a template repository needs none: the Template flag says it), one `theme--<theme>`, at most one `family--<family>`, optionally one `series--<slug>` within that family, and `status--<status>` when the project is not active. An archived project is declared by the Archived flag. The prefixes `kind--`, `theme--`, `family--`, `series--`, `status--` are reserved. Values are open; the ones in use today are:
  - kinds: `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template`, `site`
  - themes: `agents`, `dev-workflow`, `knowledge`, `productivity`, `go-toolkit`, `platform`
  - families: `octolab`, `tact`, `sparkle`, `hugs`, `lifeos`
  - statuses: `experimental`, `legacy`
- **Project guides** — `.github/hugs.json` may hold `{"guides":{"human":"docs/","agent":"docs/agents/"}}`. Supply either path or both, relative to the HTTPS website. Remove or adapt this file when creating a project from a template. Activate guides or series only once every target showcase accepts them.
- **README** — open it with `# Name` and a paragraph about the project before the first subheading. The hubs take the title from that heading and the description from that paragraph. For them to get both: the heading is a `#` line, not `<h1>` and not an underlined title, and not a generic word (`Tool`, `Service`, `Module`, `Library`, `Template`, `Project`); the paragraph stands outside a quote, is not set wholly in bold or italics, and is at most 400 characters. A quote, badges and a bold line in the header are fine, but none of them becomes the description.
- **`docs/public/thumb.png`** — PNG, 2400×1260 or 1200×630, at most 2 MiB. Use the same file as the site's `og:image`.
- **`docs/public/icon.svg`** — a square mark, at most 64 KiB, no scripts and no external references.

For every release:

- If the project publishes a GitHub release, title it `<tag> — Slogan.` with a slogan of at most 48 characters, the same as the heading of the release note. The hubs show the slogan as "what is new". A project released by a tag alone needs nothing here.
- Before creating the tag, run `command: check` of every hub action this repository uses and fix what it refuses; read its warnings.
- The release publishes to every hub this repository uses in one run: `cd.yml` calls `.github/workflows/cd.hub.yml` after the release is built. The `check` steps run in CI on every pull request and push to `main`.

Between releases the hubs do not follow this repository: a change of the description, website or topics reaches them only when the project publishes again. To update the cards without a new release, run the `Hubs` workflow (`.github/workflows/cd.hub.yml`) by hand; an empty tag means the latest stable release.
<!-- /hub:presentation -->

<!-- hub:skills v1 -->
### Agent skills

This project's agent skills are published to the skills hub with `octomation/skills-action`: the `skills` job of `.github/workflows/cd.hub.yml` publishes the released tag, the step `Link skills` there tells the other channels of the release what this one publishes, and the `Check skills` step of the CI job `hub-check` checks every pull request. The hub shows a card per tool. Install its native Antigravity plugin directly with `agy plugin install https://github.com/<owner>/<showcase>/tree/main/plugins/<tool>`. Reinstall to update. Codex, Claude Code and `npx skills` use the same skills.

- Keep each skill in `skills/<name>/SKILL.md`. Its `name` matches the folder and `metadata.tool` names the plugin. List all names in `skills`, primary first, or omit it for one same-name skill. The field `metadata.version` equals the release tag without `v`, and `metadata.tool-version-range` names the tool versions the skill works with.
- Keep the body of every `SKILL.md` within 24,000 UTF-8 bytes after frontmatter and trimming outer whitespace. Move details into linked references. Both `check` and `publish` enforce the limit.
- Give every skill `metadata.summary`: one line of at most 160 characters for people, next to the description for agents; and `metadata.platforms` (`macos linux windows`, separated by spaces): the tool's platforms for the main skill, the same or fewer for an extra skill.
- Keep `skills`, `platforms`, `embedded`, `binary`, `binary-agents`, `mcp` and `guide` in sync in `Check skills` and the `skills` job. Keep `skills` in sync in `Link skills` too. `catalog-repository` names the hub in `Link skills` and the `skills` job; `Check skills` takes `event-file: ${{ github.event_path }}` and makes zero network calls; `publish` writes only to a hub whose `hugs.json` is of the type `skills`.
- Only with `embedded: true`, list the agents the binary actually supports in `binary-agents` (space-separated `antigravity`, `codex`, `claude-code`). Omit it when unknown or until the publisher and showcase both read `surface.agents`.
- A release that was published keeps its skills: to change them, release a new version. Running `Hubs` by hand with the tag of the version the hub holds writes its card again from the repository and the release and keeps the published skills; with an older tag the hub published, it writes that version's file in the history of the hub and leaves the card and the skills, and an older version the hub never published is refused. Either run may also write this repository's line for the plugin name in the hub's `ownership.yml`.
- When `publish` is refused because the hub does not admit this repository, its message carries the command for an owner of the hub's organization (`PUB_SKILLS`, one key per repository, whatever tools and skills it publishes). Once it has run, rerun the failed job. When it is refused because the plugin name, the tool, is held by another repository in the hub's `ownership.yml`, name the tool otherwise, or ask the hub's maintainer to move the line; the first publication claims a free name. An extra skill may share its name with a skill of another plugin.
<!-- /hub:skills -->

<!-- hub:changelog v1 -->
### Changelog

Each stable release announces itself in the changelogs `octopot/kamil.samigullin.info` and `octolab/changelog` with `octomation/changelog-action`: the job `changelog` of `.github/workflows/cd.hub.yml`, which the release workflow calls after the release is published, writes one announcement of the tag in each and keeps the links of the other channels of the release in it, and the step `Link changelog` of `.github/workflows/cd.hub.yml` gives the other hubs the facts of the announcement in `octolab/changelog`, the changelog they link to (`.hub-links/changelog.json`). The showcase builds its feed and its pages from the announcements.

- The job `changelog` announces in every row of its list, `strategy.matrix.include`: add a row `- { owner: <owner>, repo: <name> }` to announce in one more changelog, delete its row to stop. The job is kept by hand in `cd.hub.yml` until the changelog skill takes it: its connect refuses the job for now. Each row is a job of its own, `hub / Changelog (<owner>/<repo>)` in the run of the release. The job waits for the job `links` and does not run when it fails, since an announcement is written once; a link step that fails leaves its link out of the announcement.
- Write the note of every release at `docs/content/changelog/vX.Y.Z.md`, or where the input `note` points: its first heading is `# vX.Y.Z — Slogan.`, the slogan at most 48 characters and the same as the title of the GitHub release. Front matter is optional: a `title` equal to the heading and a one-line `description` of at most 400 characters.
- The picture is `docs/public/thumb.png` of the common block: without it, or with one that fails, the announcement goes out without a picture.
- Set inputs only when needed, the same in the job `changelog` and the regions `hub:link:changelog` and `hub:check:changelog`: `notes-url` (the page of the note on the project's site, `{tag}` for the tag), `project` (the name in the changelog when it is not the repository name) and `note`.
- Before every tag, write its note and run `gh api repos/<owner>/<name> | npx --yes github:octomation/changelog-action#v0.6.1 preview --tag vX.Y.Z --repository-file - --notes-url 'https://changelog-action.octolab.org/changelog/{tag}/'`; fix what it refuses and read its warnings. `preview` and the job `hub-check` of CI run locally with zero network calls from explicit JSON inputs (`--repository-file` / `event-file`) and read no changelog repository.
- Release from an annotated tag `vX.Y.Z` signed with a key GitHub verifies: the announcement refuses a lightweight or unverified tag, and an immutable release made from one keeps it.
- An announcement is written once: a rerun of the same release leaves it as it is; it writes a commit only to claim the name in the changelog's `ownership.yml` when the name has no line there yet, or to rewrite its own line's `owner/repo` label after a rename or transfer. When the announcement fails after the release is out, rerun the failed jobs of the run: `gh run rerun <run-id> --failed`. A run of the `Hubs` workflow by hand from `main` for a released stable tag announces it too, with the links of that run: a tag announced already keeps its announcement.
- When the announcement is refused because the changelog does not admit this repository, its message carries the command for an owner of the changelog's organization (`PUB_CHANGELOG`, one key per repository, whatever projects it announces). Once it has run, rerun the failed job. When it is refused because the name is held by another repository in the changelog's `ownership.yml`, set the input `project` to another name, or ask a maintainer of the changelog to move the line.
<!-- /hub:changelog -->

Immutable releases are on: once a release is published, its tag can't be moved or deleted. Even before the release, nobody but the repository admin can move or delete a `v*` tag: the ruleset `release tags` refuses it from the moment the tag is pushed. On `main`, the ruleset `main` requires signed commits and linear history and refuses deletion and force pushes. The repository admin bypasses both rulesets, so the maintainer can reword a pushed commit or fix anything by hand.

1. `ci` is green on `main`.
2. Write `docs/content/changelog/vX.Y.Z.md`.
   - Front matter `title` and `description`, then the heading `# vX.Y.Z — Slogan.` (slogan at most 48 characters), then what changes for the callers.
   - The announcement takes its slogan and description from this file.
   - Set `version` in `package.json` and in the skill (`metadata.version` of `skills/changelog-action/SKILL.md`, its `tool-version-range`, `>=X.Y.Z <X.(Y+1).0` of the new version, and the version its templates, its block and its pages name), update the version label in `docs/scripts/thumb.html`, and re-render `docs/public/thumb.png` (2400×1260): `PLAYWRIGHT_CHANNEL=chrome node docs/scripts/thumb.mjs`.
   - Rewrite the example, whose `written_by` is the version: `npm run fixtures:update`.
   - Bring the site along: every pin of the previous version; only old notes may keep it: `grep -rn 'vX\.Y\.W' README.md docs/README.md docs/site.config.mjs docs/content/docs docs/landing docs/scripts`. A workflow example pinned by SHA (`@<sha> # vX.Y.W`) cannot name the commit of the release it is part of: it moves to the commit of the new tag in the first commit after the release. Pages that describe a changed input, output, decision or message change with it; run the docs build of the Checks.
3. Write the tag annotation to a file outside the repository, following the previous tag.
4. Tag, then push the note's commit together with the tag:

   ```sh
   git tag -s vX.Y.Z -F "$annotation"
   git tag -v vX.Y.Z
   git push --atomic origin main vX.Y.Z
   ```

   `cd` runs all of `ci` on the tag, then checks the tag. It runs the action at the tag with `command: check`: the note and the picture must pass what the action asks of a project, and their announcement must pass the contract, so an announcement that would be refused never gets a release. `npm test` runs the same check on the newest note, so `ci` on `main` catches it before the tag. Then `cd` publishes the release with the note's heading as the title, and its job `hub` publishes the skill and announces the release.
5. `cd` is green, and the announcement is in the changelog repository.

If the announcement fails after the release is out, there are two ways to retry:
- rerun its job: `gh run rerun <run-id> --failed`;
- run the workflow `Hubs` from `main` for the tag: `gh workflow run cd.hub.yml --ref main -f tag=vX.Y.Z`. The announcement then runs the code of `main`, so a bug of the action at the tag never needs the tag moved. A tag announced already keeps its announcement. The link step runs the action of the tag, and the tags before contract 1 of Hugs (v0.2.1 and earlier) give a link in an older form, which the announcement refuses: their announcements are written and are not run again.
