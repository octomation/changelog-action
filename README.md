# 📣 Changelog action

A GitHub Action that publishes the announcement of a release. After a stable release, the project's release workflow calls it, and it writes one record of the release into a changelog repository that the caller names. The record is `changelog/<date>-<project>-<tag>/index.json` with the project's picture next to it, written in one commit signed by GitHub. Nobody writes the announcement by hand: the changelog repository builds its feed from the records.

The action owns the format: [`schema/changelog.cue`](schema/changelog.cue). It checks every record against the schema before writing it, and a changelog repository accepts records in that form.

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
        uses: actions/create-github-app-token@v3.4.0
        with:
          client-id: ${{ secrets.RELEASER_CLIENT_ID }}
          private-key: ${{ secrets.RELEASER_KEY }}
          owner: <owner of the changelog repository>
          repositories: <its name>
      - name: Announce the release
        uses: octomation/changelog-action@v0.1.1
        with:
          token: ${{ steps.changelog.outputs.token }}
          catalog-repository: <owner>/<changelog repository>
          source-tag: ${{ inputs.tag || github.ref_name }}
          notes-url: https://<project site>/changelog/{tag}/
```

To announce a tag later, for example one released before the job existed, dispatch the workflow from `main` with the tag: `gh workflow run <workflow> -f tag=vX.Y.Z`. The job above passes it as `source-tag`, and runs even when the release job is skipped on a dispatch. A prerelease is skipped by the action itself.

| Input | Default | What it is |
|:--|:--|:--|
| `command` | `publish` | `publish` announces a published release; `check` checks the note and the picture before the release exists (below). |
| `token` | | Writes to the changelog repository and reads its `PUB_CHANGELOG`; `publish` only. |
| `catalog-repository` | | The changelog repository, `owner/name`; `publish` only. |
| `project` | the repository name | The project's name in the changelog repository, kebab-case. |
| `source-tag` | `github.ref_name` | The release tag, `vX.Y.Z`. |
| `note` | `docs/content/changelog/{tag}.md` | The release note at the tag. |
| `thumb` | `docs/public/thumb.png` | The picture at the tag; empty for none. |
| `kind` | `action` for `*-action`, else none | `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template` or `site`. |
| `notes-url` | none | Where the project's own site shows the release note, a plain https URL with a host; `{tag}` stands for the tag. |
| `github-token` | `github.token` | Reads the project's repository and release. |
| `dry-run` | `false` | Builds, checks and logs the record without writing it. |

Outputs:
- `decision`: `publish`, `unchanged` or `skip`;
- `changed`: whether a commit was written;
- `commit`;
- `path`: where the record is;
- `project`;
- `title` and `body-file`, from `check`: the heading of the release note and a file with the rest of it, the title and the body of the GitHub release.

### Check before the release

`command: check` builds the record a release would get from the note and the picture of the workspace and the card of the repository on GitHub, and checks it as the announcement will, before the release exists and locks the tag. It needs no changelog repository and no token of one. Give it the inputs of the announcement; a missing or failing picture fails it:

```yaml
- name: Check the note and the picture
  id: note
  uses: octomation/changelog-action@v0.1.2
  with:
    command: check
    source-tag: ${{ inputs.tag || github.ref_name }}
    notes-url: https://<project site>/changelog/{tag}/
# then: gh release create "$TAG" --title "${{ steps.note.outputs.title }}" --notes-file "${{ steps.note.outputs.body-file }}", through env
```

## 📋 What a project provides

The action reads all of this from the project at the tag. A project agent that sets up a project follows this list.

- **A release note** at `docs/content/changelog/vX.Y.Z.md`, or at the path given by the `note` input.
  - Its first level-one heading is `# vX.Y.Z — Slogan.`. The slogan is at most 48 characters; the record keeps it without the closing period.
  - Front matter is optional. The action reads only `title` and `description`, which must be plain one-line values: no block scalars, no `null`. Other keys are skipped. A `title` must equal the heading. A `description` is one line of at most 400 characters; runs of spaces collapse to one.
  - The body is not announced: the record links to the GitHub release, and to the note on the project's site when `notes-url` is set.
- **One picture, `docs/public/thumb.png`.** It is a PNG of exactly 2400×1260 (or 1200×630), at most 2 MiB. The same file is the `og:image` of the project's site. Without it, or with a picture that fails the check, the announcement goes out without a picture and with a warning.
- **The description of the repository on GitHub** in the form `<emoji> <what it is>`, such as `📣 Publishes the announcement of a release.`. The emoji and the text become the project's card, and the website of the repository becomes its link when it is a plain https URL with a host name (no quotes, angle brackets, backslashes, spaces or user info). What the schema does not take is left out with a warning: an emoji of more than 8 code points, with an ASCII character, or one Unicode counts as a letter, such as ℹ️; a description with a control character; a website of another form.
- **A signed release:** an annotated tag, signed and verified by GitHub, and a published, stable GitHub release.
- **Admission** to the changelog repository (below).
- **The `changelog` job** in the release workflow, as above, and `command: check` before the release is created. The project's own release check (`release.mjs check`) can refuse a slogan over 48 characters before the tag.

## 🗂️ The record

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

- **Path.** The record lives in `changelog/<date>-<project>-<tag>/`, where `<date>` is the UTC day of `published_at`.
- **Encoding.** The JSON is in canonical form: two-space indentation, keys in a fixed order, every character from U+007F on escaped as `\uXXXX`. Every key is required: anything absent is `null`.
- **URLs and the emoji.** A URL is https with a host name and the plain characters only; an emoji holds no ASCII, letters, digits, spaces or controls.
- **Types.** The action writes `release` records. The schema also has `milestone` (a step without a release, such as a research milestone or a redesign of a site) and `revival` (a project brought back). A changelog repository writes those by hand with `publisher: "manual"`.
- **A rerun of the same release** finds its record on any day and changes nothing. If someone has edited the record by hand, it stays as it is, with a warning.
- **A record of the tag from another commit or repository** is frozen: the action refuses, and only the owner of the changelog repository edits it.
- **A name belongs to one repository for good.** Before it writes, at the head the commit goes on and again on every retry, the action reads the records of the name, of every type, hand-written ones too; one of another repository refuses.

## 🏠 What a changelog repository provides

- **A branch `main`** that the action commits to. A push to it deploys whatever the repository serves.
- **The schema and its check.** Records follow `schema/changelog.cue` of the action version the repository pins, as an npm dependency on a tag, `"changelog-action": "github:octomation/changelog-action#vX.Y.Z"`, which Dependabot bumps; the lockfile holds the commit. The package ships the check, and the repository runs it before its build, in CI with `PUB_CHANGELOG: ${{ vars.PUB_CHANGELOG }}` in the environment: `npx changelog-action check --gate required`. It vets every record with the definition of its type and checks what CUE cannot see, with the functions the action runs before it writes:
  - a record directory holds `index.json` and an optional `thumb.png`, and its name matches the record;
  - `thumb` matches the picture, and the picture is a PNG of 2400×1260 or 1200×630, at most 2 MiB;
  - one project name belongs to one repository id;
  - a record whose publisher is not `manual` is admitted by `PUB_CHANGELOG`.

  `examples/changelog/` in the package is a changelog as the action writes it, for testing the repository's own build.
- **The gate.** An organization variable `PUB_CHANGELOG` holds a JSON object of project name to repository id. It is shared with the changelog repository alone (`visibility: selected`), for example `{"tool":123456789}`. Because the gate keys on the id, a moved or renamed repository stays admitted. A name belongs to one repository for good: it is never given to another while its records stand.
- **One hand on the registry.** One owner edits `PUB_CHANGELOG` at a time, and only while no release of the names it changes runs. To end a publisher: stop its releases, take its records over with `publisher: "manual"`, run the check with the candidate value of the variable, and only then remove the name. The documentation has the procedures.
- **A GitHub App** installed on the changelog repository, with Contents: write and Variables: read. Its key is available to the projects as secrets.

The gate states intent and stops mistakes. It is not an access boundary: anyone who can mint a token for the changelog repository can write past it.

## 🚫 A changelog repository refused the announcement

```text
<owner>/<changelog> does not admit reminders from tact-app/reminders. The owner admits it: id="$(gh api repos/tact-app/reminders -q .id)" && … && gh api -X PATCH orgs/<owner>/actions/variables/PUB_CHANGELOG -f value="$v" && gh variable get PUB_CHANGELOG --org <owner> | jq -e … Then run the job again.
```

The owner of the changelog repository's organization runs the printed command with their own `gh`. It adds the project to `PUB_CHANGELOG`, leaves the repositories the variable is shared with as they are, and reads the variable back to show the entry is there after the write; it does not make two edits at once safe, so one owner edits the registry at a time. Then rerun the failed job (`gh run rerun <run-id> --failed`).

Other refusals:
- `admits <project> for another repository`, or `holds records of <project> from another repository`: the name belongs to another repository for good, so set the `project` input to another name.
- `could not be read` or `cannot read the organization variables`: the gate never publishes unchecked. Fix the App's installation or permission, or wait out a rate limit, then rerun.

## 🧭 Migrating a project

For an agent that brings an existing project onto the action:

1. Rename `docs/public/og.png` to `docs/public/thumb.png`, together with everything that refers to it: the picture's generator, the `og:image` meta of the site, and workflows. Render it at 2400×1260.
2. Make sure the repository description on GitHub reads `<emoji> <what it is>`.
3. Check the note and the picture with `command: check` before the release is created, and make `release.mjs check` refuse a slogan over 48 characters.
4. Add the `changelog` job to the release workflow, as in the quick start.
5. Ask the owner to admit the project to `PUB_CHANGELOG`.
6. In AGENTS.md, replace any manual announcement step with a pointer to this section and to "What a project provides".
