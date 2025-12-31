<!-- hub:changelog v1 -->
### Changelog

Each stable release announces itself in <catalogs> with `octomation/changelog-action`: the job `<job>` of the release workflow writes one announcement of the tag in each after the release is published, and the step `Link changelog` of `.github/workflows/cd.hub.yml` gives the other hubs the facts of the announcement in `<catalog>`, the changelog they link to (`.hub-links/changelog.json`). The showcase builds its feed and its pages from the announcements.

- <targets>
- Write the note of every release at `docs/content/changelog/vX.Y.Z.md`, or where the input `note` points: its first heading is `# vX.Y.Z — Slogan.`, the slogan at most 48 characters and the same as the title of the GitHub release. Front matter is optional: a `title` equal to the heading and a one-line `description` of at most 400 characters.
- The picture is `docs/public/thumb.png` of the common block: without it, or with one that fails, the announcement goes out without a picture.
- Set inputs only when needed, the same in the job `<job>` and the regions `hub:link:changelog` and `hub:check:changelog`: `notes-url` (the page of the note on the project's site, `{tag}` for the tag), `project` (the name in the changelog when it is not the repository name) and `note`.
- Before every tag, write its note and run `gh api repos/<owner>/<name> | npx --yes github:octomation/changelog-action#v0.6.0 preview --tag vX.Y.Z<preview-args>`; fix what it refuses and read its warnings. `preview` and the job `hub-check` of CI run locally with zero network calls from explicit JSON inputs (`--repository-file` / `event-file`) and read no changelog repository.
- Release from an annotated tag `vX.Y.Z` signed with a key GitHub verifies: the announcement refuses a lightweight or unverified tag, and an immutable release made from one keeps it.
- An announcement is written once: a rerun of the same release leaves it as it is; it writes a commit only to claim the name in the changelog's `ownership.yml` when the name has no line there yet, or to rewrite its own line's `owner/repo` label after a rename or transfer. When the announcement fails after the release is out, rerun the failed jobs of the run: `gh run rerun <run-id> --failed`.
- When the announcement is refused because the changelog does not admit this repository, its message carries the command for an owner of the changelog's organization (`PUB_CHANGELOG`, one key per repository, whatever projects it announces). Once it has run, rerun the failed job. When it is refused because the name is held by another repository in the changelog's `ownership.yml`, set the input `project` to another name, or ask a maintainer of the changelog to move the line.
<!-- /hub:changelog -->
