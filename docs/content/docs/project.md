---
title: What a project provides
description: What changelog-action reads from a project at the tag — the release note with its heading and front matter, the picture, the card from the repository's description on GitHub, the signed release and the admission.
---

# What a project provides

The action reads all of this from the project at the tag. A project agent that sets up a project follows this list.

## The release note

The note lives at `docs/content/changelog/vX.Y.Z.md`, or at the path given by the `note` input, where `{tag}` stands for the tag. It is read at the commit of the tag.

- **The heading.** Its first level-one heading, outside fenced code, is `# vX.Y.Z — Slogan.`: the tag, a dash (`—`, `–` or `-`) between spaces, and the slogan. The slogan is at most 48 characters; the announcement keeps it without the closing period, and an ellipsis stays.
- **Front matter** is optional. The action reads only `title` and `description`, which must be plain one-line values: no block scalars, no `null`. Values may be quoted. Other keys are skipped.
- **`title`**, when it is there, must equal the heading.
- **`description`** is one line of at most 400 characters; runs of whitespace collapse to one space. Without it, the announcement's `description` is `null`.
- **The body** is not announced: the announcement links to the GitHub release, and to the note itself through `notes-url` when the project's site shows it.

The note of changelog-action v0.4.2 is an example:

```md
---
title: v0.4.2 — Guide projects through series and links.
description: The connection skill explains how to group related projects within a family and link guides for people and agents from showcase cards. Release announcements keep their existing format.
---

# v0.4.2 — Guide projects through series and links.
```

Check the note and the picture before the release exists with the action's own [`command: check`](/reference/#command-check) in the release workflow: it builds the announcement the release would get and checks it as the publication will, so that the announcement is never refused after the release is out. A project's own release check can also refuse a slogan over 48 characters before the tag.

## The picture

One picture, `docs/public/thumb.png`, or the path given by the `thumb` input:

- a PNG of exactly 2400×1260 (or 1200×630): twice the size of the `og:image` standard for high-density screens, or the standard itself;
- at most 2 MiB.

The same file is the `og:image` of the project's site. Without it, or with a picture that fails the check, the announcement goes out without a picture and with a warning. An empty `thumb` input asks for none, without a warning.

## The card

The description of the repository on GitHub, in the form `<emoji> <what it is>`, such as `📣 Publishes the announcement of a release.`, becomes the project's card: `project.emoji` and `project.about` in the announcement. The website of the repository becomes `project.url` when it is a plain https URL with a host name: no quotes, angle brackets, backslashes, spaces or user info. Without one, or with another form, left out with a warning, the name leads to the repository.

- A description that does not start with an emoji gives a card without one, with a warning.
- The emoji token must have at most eight code points and be followed by whitespace and text. If the first token fails the emoji rule, the announcement keeps it as part of the description and leaves `project.emoji` empty with a warning.
- A description with a control character gives a card without its text, with a warning.

The card is read at every release, so the announcement keeps the card as it was then.

## The kind

`project.kind` comes from the repository, as every hub of Hugs reads it: the Template flag gives `template`; else the one topic `kind--<kind>`, such as `kind--cli`, gives its value, which may lie outside the kinds in use and is carried as it is. A repository that declares neither and is named `*-action` is an `action`; any other has no kind.

The `kind` input, when given, wins over the repository: `cli`, `app`, `action`, `service`, `library`, `research`, `catalog`, `template` or `site`.

A kind declared with an error goes as none, and the run warns: two topics `kind--…`, an empty or malformed value (`kind--Cli`), `kind--template` without the Template flag, or another kind topic on a template repository. The name is not guessed over it. The flag and the topics are read from GitHub as they are when the release is announced, like the card, not at the tag. `check` and `preview` read them from the local `event-file` or `repository-file` JSON input with zero network calls.

## A signed release

- An annotated tag `vX.Y.Z`, signed and verified by GitHub. A lightweight or unsigned tag is refused.
- A published, stable GitHub release of the tag. A draft is refused; a prerelease is skipped.

## Admission

The changelog repository must admit the project's repository by its id in `PUB_CHANGELOG`: see [The changelog repository](/changelog-repository/#the-gate). The project's name there is the `project` input, or the repository's name; the gate does not hold it. [`ownership.yml`](/changelog-repository/#ownershipyml) of the changelog repository does: the first publication claims a free name, a rerun rewrites a stale `owner/repo` label for the same repository ID, and `publish` refuses a name whose line is another repository's before any write, so set `project`.

## The changelog job

The release workflow runs the job of the [quick start](/quick-start/#5-the-job) after the release.

## Migrating a project

For an agent that brings an existing project onto the action:

1. Rename `docs/public/og.png` to `docs/public/thumb.png`, together with everything that refers to it: the picture's generator, the `og:image` meta of the site, and workflows. Render it at 2400×1260.
2. Make sure the repository description on GitHub reads `<emoji> <what it is>`.
3. Check the note and the picture with `command: check` before the release is created, and make the project's release check refuse a slogan over 48 characters.
4. Add the `changelog` job to the release workflow, as in the quick start.
5. Ask the owner to admit the repository to `PUB_CHANGELOG`.
6. In AGENTS.md, replace any manual announcement step with a pointer to this page.
