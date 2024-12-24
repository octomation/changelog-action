# 📣 Changelog action

A GitHub Action that publishes the announcement of a release. After a stable release, the project's release workflow calls it, and it writes one announcement of the release, `history/<project>/<day>-<tag>.json` with the project's picture next to it, into a changelog repository the caller names, in one commit signed by GitHub. The changelog repository is a showcase of the Hugs family, and Hugs builds its feed from the announcements.

The form is the contract of Hugs, number 1: one CUE package, `schema/` of [octolab/hugs](https://github.com/octolab/hugs), kept here unchanged in [`schema/hugs/`](schema/hugs/). The action checks every announcement against `#ChangelogVersion` before writing it. An announcement holds facts only, never the address of a page or a command. For the other channels of the same release, `command: link` gives the link of the changelog channel, `#ChangelogRef`.

📚 The documentation is at <https://changelog-action.octolab.org/>: a quick start, the guides, the reference and the changelog.

## 🚀 Announce from a project

Add a job of its own after the release. If the announcement fails, rerun this job alone:

```yaml
on:
  push:
    tags: [ 'v*' ]
  workflow_dispatch:
    inputs:
      tag:
        description: The tag to announce, vX.Y.Z.
        type: string
        required: true

jobs:
  # release: … the job that publishes the GitHub release

  changelog:
    name: Announcing the release
    needs: [ release ]
    # after the release of a tag, or on a dispatch from main with the tag to
    # announce, when the release job is skipped or does nothing
    if: ${{ !cancelled() && ((startsWith(github.ref, 'refs/tags/v') && needs.release.result == 'success') || (github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main')) }}
    runs-on: ubuntu-24.04
    permissions:
      contents: read

    steps:
      # no permission-* inputs: the token inherits Variables: read, which
      # the gate needs to read PUB_CHANGELOG
      - name: Mint the changelog token
        id: changelog
        uses: actions/create-github-app-token@f418cff399f7aef4c2f0ad47e25ca7a6abbdd6fc # v3.4.0
        with:
          client-id: ${{ secrets.RELEASER_CLIENT_ID }}
          private-key: ${{ secrets.RELEASER_KEY }}
          owner: <owner of the changelog repository>
          repositories: <its name>
      - name: Announce the release
        uses: octomation/changelog-action@v0.2.2
        with:
          token: ${{ steps.changelog.outputs.token }}
          catalog-repository: <owner>/<changelog repository>
          source-tag: ${{ inputs.tag || github.ref_name }}
          notes-url: https://<project site>/changelog/{tag}/
```

The input `links` takes the JSON array of the links of the other channels of the release, as the job `links` of the publisher's `cd.hub.yml` collects it; without it the announcement has no neighbours.

To announce a tag later, for example one released before the job existed, dispatch the workflow from `main` with the tag: `gh workflow run <workflow> -f tag=vX.Y.Z`. The job above passes it as `source-tag`, and runs even when the release job is skipped on a dispatch. A prerelease is skipped by the action itself.

| Input | Default | What it is |
|:--|:--|:--|
| `command` | `publish` | `publish` announces a published release; `check` checks the note and the picture before the release exists (below). |
| `token` | | Writes to the changelog repository and reads its `hugs.json` and `PUB_CHANGELOG`; `publish` only. |
| `catalog-repository` | | The changelog repository, `owner/name`, a showcase of type `changelog`; `publish` and `link`. |
| `project` | the repository name | The project's name in the changelog repository, kebab-case. |
| `tag` | none | The release tag, `vX.Y.Z`, as `cd.hub.yml` passes it; `source-tag` when empty. |
| `source-tag` | `github.ref_name` | The release tag when `tag` is empty. |
| `note` | `docs/content/changelog/{tag}.md` | The release note at the tag. |
| `thumb` | `docs/public/thumb.png` | The picture at the tag; empty for none. |
| `kind` | `action` for `*-action`, else none | `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template` or `site`. |
| `notes-url` | none | Where the project's own site shows the release note, a plain https URL with a host; `{tag}` stands for the tag. Without it `links.notes` and the link's `notes` are `null`. |
| `links` | none | The links of the other channels of the release, a JSON array; `publish` keeps them as `neighbors`. |
| `link-file` | none | Where `link` writes the link, relative to the workspace; no link, no file. |
| `github-token` | `github.token` | Reads the project's repository and release. |
| `dry-run` | `false` | Builds, checks and logs the announcement without writing it. |

Outputs:
- `decision`: `publish`, `unchanged` or `skip`; `check` sets `pass` or `refuse`, `link` sets `link` or `none`;
- `changed`: whether a commit was written;
- `commit`;
- `path`: where the announcement is;
- `project`;
- `title` and `body-file`, from `check`: the heading of the release note and a file with the rest of it, the title and the body of the GitHub release;
- `link`, from `link`: the link of the changelog channel, one JSON object, empty when there is none.

### Check before the release

`command: check` builds the announcement a release would get from the note and the picture of the workspace and the card of the repository on GitHub, and checks it as the announcement will, before the release exists and locks the tag. It needs no changelog repository and no token of one. Give it the inputs of the announcement; a missing or failing picture fails it:

```yaml
- name: Check the note and the picture
  id: note
  uses: octomation/changelog-action@v0.2.2
  with:
    command: check
    source-tag: ${{ inputs.tag || github.ref_name }}
    notes-url: https://<project site>/changelog/{tag}/
# then: gh release create "$TAG" --title "${{ steps.note.outputs.title }}" --notes-file "${{ steps.note.outputs.body-file }}", through env
```

## 📋 What a project provides

The action reads all of this from the project at the tag. A project agent that sets up a project follows this list.

- **A release note** at `docs/content/changelog/vX.Y.Z.md`, or at the path given by the `note` input.
  - Its first level-one heading is `# vX.Y.Z — Slogan.`. The slogan is at most 48 characters; the announcement keeps it without the closing period.
  - Front matter is optional. The action reads only `title` and `description`, which must be plain one-line values: no block scalars, no `null`. Other keys are skipped. A `title` must equal the heading. A `description` is one line of at most 400 characters; runs of spaces collapse to one.
  - The body is not announced: the announcement links to the GitHub release, and to the note on the project's site when `notes-url` is set.
- **One picture, `docs/public/thumb.png`.** It is a PNG of exactly 2400×1260 (or 1200×630), at most 2 MiB. The same file is the `og:image` of the project's site. Without it, or with a picture that fails the check, the announcement goes out without a picture and with a warning.
- **The description of the repository on GitHub** in the form `<emoji> <what it is>`, such as `📣 Publishes the announcement of a release.`. The emoji and the text become the project's card, and the website of the repository becomes its link when it is a plain https URL with a host name (no quotes, angle brackets, backslashes, spaces or user info). What the schema does not take is left out with a warning: an emoji of more than 8 code points, with an ASCII character, or one Unicode counts as a letter, such as ℹ️; a description with a control character; a website of another form.
- **A signed release:** an annotated tag, signed and verified by GitHub, and a published, stable GitHub release.
- **Admission** to the changelog repository (below).
- **The `changelog` job** in the release workflow, as above, and `command: check` before the release is created. The project's own release check (`release.mjs check`) can refuse a slogan over 48 characters before the tag.

## 🔗 The link for the neighbours

A release may go into several showcases at once: install, brew, vanity, skills and changelog. Each channel tells the others what it publishes, and each announcement and card keeps those links as `neighbors`; Hugs makes the pages and the commands from them. `command: link` gives the link of the changelog channel, in the job `links` of the publisher's `.github/workflows/cd.hub.yml`, the file the hub actions' skills write:

```yaml
      # hub:link:changelog v1
      - name: Link changelog
        continue-on-error: true
        uses: octomation/changelog-action@<sha> # v0.2.2
        with:
          command: link
          tag: ${{ needs.tag.outputs.tag }}
          catalog-repository: <owner>/<changelog repository>
          link-file: .hub-links/changelog.json
          notes-url: https://<project site>/changelog/{tag}/
      # /hub:link:changelog
```

The job collects the files of all channels into one JSON array with the step `Merge the links` that every action of the line shares (`jq -c -s '.'` over `.hub-links/*.json`; no file gives `[]`, a broken file fails the step), and passes it to every publication as the input `links`.

`npx github:octomation/changelog-action#v0.2.2 connect --catalog-repository <owner>/<changelog repository> --notes-url https://<project site>/changelog/{tag}/` writes this region between `# hub:links begin` and `# hub:links end`, after the region of `brew` if there is one, else right after the begin marker. The changelog repository is named by whoever connects: the region keeps it, and connect never takes it from another workflow. `--project` names the project when its name in the changelog differs from the repository's. It takes `notes-url`, `project` and `note` from the region or from the announcement step of the release workflow when they are not given; without `notes-url` the region goes without it. The step pins the action by the commit of the tag of its own version, read with `git ls-remote` (an annotated tag peeled to its commit), as `@<sha> # vX.Y.Z`; `--pin <sha>` names the commit instead. Without the network it keeps a commit the region pins already, else writes the tag with `# pin: sha after release` and prints a note; the next run with the network pins the commit. A second run changes nothing. A changed region is replaced whole, a newer one is left. Without `cd.hub.yml` it writes the file from the skeleton the hub actions' skills share, with this region only; the job `hub` of the release workflow that calls it comes with the skill of the first hub. The changelog publishes nothing through `cd.hub.yml`: the announcement stays in the release workflow. `--channel <name>` names the channel, `changelog` by default: the region `# hub:link:<name> v1` and the file `.hub-links/<name>.json`, so that one project links two changelog repositories; the names of the jobs of the workflow and of the other types (`install`, `brew`, `vanity`, `skills`) are refused. connect also brings the step `Merge the links` of the job `links` to the shared one: the earlier step, which collected an object by channel name, is replaced and the message says so; a step of another form is refused with its line.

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
- `link` reads only the checkout of the tag, and the project's repository and the release of the tag on GitHub, with `github-token`. It never reads a changelog repository, and it does not ask whether the changelog repository has announced the release: the link says the publisher declared the channel for this release.

## 🗂️ The announcement

A sample announcement, byte for byte as the action writes it:

```json
{
  "schema": 1,
  "type": "changelog",
  "kind": "release",
  "project": {
    "name": "reminders",
    "emoji": "\ud83d\udcc5",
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
  "written_by": "octomation/changelog-action@v0.2.2",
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

- **Path.** The announcement is `history/<project>/<day>-<key>.json`, where `<day>` is the UTC day of `published_at` and `<key>` the tag; its picture is `history/<project>/<day>-<key>.png`, named by `thumb`. Its id in a feed is `<day>-<project>-<key>`.
- **Encoding.** The JSON is in canonical form: two-space indentation, keys in a fixed order, every character from U+007F on escaped as `\uXXXX`. Every key is required: anything absent is `null`.
- **URLs and the emoji.** A URL is https with a host name and the plain characters only; an emoji holds no ASCII, letters, digits, spaces or controls.
- **Kinds.** The action writes `release` announcements. The contract also has `milestone` (a step without a release, such as a research milestone or a redesign of a site; the key is the milestone) and `revival` (a project brought back; the key is `revived`). A changelog repository writes those by hand with `written_by: "manual"`; `tag`, `sha`, `links.release` and `links.notes` are `null` there.
- **Neighbours.** `neighbors` is the input `links` as the publisher passed it, in its order, less a link of any type to the changelog repository itself. Two links of one type to one showcase, or a link of no known form, refuse the input before any call. A link says the publisher declared that channel for this release, not that the other showcase has accepted it.
- **A rerun of the same release** finds its announcement on any day and changes nothing. If someone has edited it by hand, it stays as it is, with a warning.
- **An announcement of the tag from another commit or repository** is frozen: the action refuses, and only the owner of the changelog repository edits it.
- **A name belongs to one repository for good.** Before it writes, at the head the commit goes on and again on every retry, the action reads the announcements under `history/<project>/`, of every kind, hand-written ones too; one of another repository refuses.

## 🏠 What a changelog repository provides

- **A branch `main`** that the action commits to. A push to it deploys whatever the repository serves.
- **`hugs.json`** at its root, the configuration of a showcase (`#Showcase`): `{"schema": 1, "type": "changelog", "site": "https://<host>"}`. Before it writes, `publish` reads it and refuses when there is none, when `type` is not `changelog`, or when `schema`, the newest contract the repository accepts, is older than the contract the action writes: the repository moves to a version of Hugs that reads it first.
- **The check of its announcements.** The action's package ships it; the repository pins the package on a tag, `"changelog-action": "github:octomation/changelog-action#vX.Y.Z"`, which Dependabot bumps, and runs it in CI with `PUB_CHANGELOG: ${{ vars.PUB_CHANGELOG }}` in the environment: `npx changelog-action check --gate required`. It vets every announcement with `#ChangelogVersion` of the package and checks what CUE cannot see, with the functions the action runs before it writes:
  - `history/` holds a directory for each project, and a project directory holds announcements and their pictures only;
  - an announcement is `history/<project.name>/<day>-<key>.json`;
  - `thumb` matches the picture, and the picture is a PNG of 2400×1260 or 1200×630, at most 2 MiB;
  - one project name belongs to one repository id;
  - an announcement not `written_by: "manual"` is admitted by `PUB_CHANGELOG`.

  `hugs.json`, the traces of the previous contract and the build of the site are the check and the build of Hugs. `examples/changelog/` in the package is a changelog as the action writes it.
- **The gate.** An organization variable `PUB_CHANGELOG` holds a JSON object of project name to repository id. It is shared with the changelog repository alone (`visibility: selected`), for example `{"tool":123456789}`. Because the gate keys on the id, a moved or renamed repository stays admitted. A name belongs to one repository for good: it is never given to another while its announcements stand.
- **One hand on the registry.** One owner edits `PUB_CHANGELOG` at a time, and only while no release of the names it changes runs. To end a publisher: stop its releases, take its announcements over with `written_by: "manual"`, run the check with the candidate value of the variable, and only then remove the name. The documentation has the procedures.
- **A GitHub App** installed on the changelog repository, with Contents: write and Variables: read. Its key is available to the projects as secrets.

The gate states intent and stops mistakes. It is not an access boundary: anyone who can mint a token for the changelog repository can write past it.

## 🚫 A changelog repository refused the announcement

```text
<owner>/<changelog> does not admit reminders from tact-app/reminders. The owner admits it: id="$(gh api repos/tact-app/reminders -q .id)" && … && gh api -X PATCH orgs/<owner>/actions/variables/PUB_CHANGELOG -f value="$v" && gh variable get PUB_CHANGELOG --org <owner> | jq -e … Then run the job again.
```

The owner of the changelog repository's organization runs the printed command with their own `gh`. It adds the project to `PUB_CHANGELOG`, leaves the repositories the variable is shared with as they are, and reads the variable back to show the entry is there after the write; it does not make two edits at once safe, so one owner edits the registry at a time. Then rerun the failed job (`gh run rerun <run-id> --failed`).

Other refusals:
- `admits <project> for another repository`, or `holds announcements of <project> from another repository`: the name belongs to another repository for good, so set the `project` input to another name.
- `has no hugs.json`, `is a showcase of type …, not changelog`, or `accepts contract …, older than contract 1`: the changelog repository is not a showcase of this contract yet; its owner adds or updates `hugs.json`, or `catalog-repository` names the wrong repository.
- `could not be read` or `cannot read the organization variables`: the gate never publishes unchecked. Fix the App's installation or permission, or wait out a rate limit, then rerun.

## 🧭 Migrating a project

For an agent that brings an existing project onto the action:

1. Rename `docs/public/og.png` to `docs/public/thumb.png`, together with everything that refers to it: the picture's generator, the `og:image` meta of the site, and workflows. Render it at 2400×1260.
2. Make sure the repository description on GitHub reads `<emoji> <what it is>`.
3. Check the note and the picture with `command: check` before the release is created, and make `release.mjs check` refuse a slogan over 48 characters.
4. Add the `changelog` job to the release workflow, as in the quick start.
5. Ask the owner to admit the project to `PUB_CHANGELOG`.
6. In AGENTS.md, replace any manual announcement step with a pointer to this section and to "What a project provides".
