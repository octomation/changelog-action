# changelog-action documentation

An English site for changelog-action v0.4.5: a landing page that plays one release from the tag to its announcement in a changelog repository, the guides of a project and of a changelog repository, the reference and the changelog. Nextra 4 on Next.js, the stack and layout shared with octomation/install-action, octomation/vanity-action, octomation/skills-action, octopot/indexit, octomation/maintainer and octopot/sushi.

The release notes in `content/changelog/` and the picture `public/thumb.png` are also read by the release workflow: keep their paths.

## Run locally

Use Node 24 (the CI version). From `docs/`:

```sh
npm ci
npm run dev
```

Open the local URL printed by Next.js, normally <http://localhost:3000>.

## Build

For GitHub Pages, from `docs/`:

```sh
npm ci
TARGET=static SITE_URL=https://changelog-action.octolab.org/ npm run build
```

This is everything CI needs: no install in the repository root. Static output is written to `docs/dist/`. `SITE_URL` is required; add `BASE_PATH=/changelog-action` only when hosting under a path, as on the default `octomation.github.io/changelog-action/`. The [Pages workflow](../.github/workflows/cd.docs.yml) supplies both: from the Pages configuration on main, from `.github/settings.json` for pull requests.

For a production server: `npm run build`, then `npm start`.

## Edit the content

| Location | Purpose |
| --- | --- |
| `content/index.mdx` | The landing page: the hero, the release stage, the principles, release → gate → record → commit, one section per idea, the release band, the get-started band |
| `components/changelog.jsx` | The landing’s illustrations: the release stage, the job, the gate, the record and the decision. They show tact-app/reminders v0.1.1, the announcement of the root `README.md`; the changelog repository `acme/changelog` is a placeholder and the commit hashes are made up; the checks, decisions, messages, the commit and the record are the action’s own |
| `components/reveal.jsx` | Fades a block in when it scrolls into view |
| `content/quick-start.md` | Get started: the release note, the picture, the card, the admission, the job, the first release |
| `content/publish.md` | The steps of a publication: the inputs, the release, the project at the tag, the gate, the schema, the decision table, the commit, a race on main, a dry run, the log and the outputs |
| `content/project.md` | What a project provides: the release note, the picture, the card, the kind, the signed release, the admission, migrating a project |
| `content/record.md` | The announcement: its fields, the path, the canonical bytes, the kinds `release`, `milestone` and `revival`, the neighbours, vetting an announcement, frozen announcements |
| `content/changelog-repository.md` | What a changelog repository provides: `main`, the schema as an npm pin, the gate `PUB_CHANGELOG`, repository id to `owner/repo`, and the command that admits a repository, the GitHub App, privacy |
| `content/decisions.md` | Why it works this way, from the root `README.md` and `AGENTS.md` |
| `content/reference.md` | Inputs and outputs of `action.yml`, the step summary, the exit codes, the commit, the tokens and cue |
| `content/troubleshooting.md` | Every refusal, warning and notice of the action, quoted, with its fix |
| `content/changelog/index.mdx` | Release overview |
| `content/changelog/v0.1.2.md` | The release notes, also the GitHub release body and the source of the announcement: front matter `title` and `description`, then the heading `# vX.Y.Z — Slogan.` (see the root `AGENTS.md`). The site renders the heading once: Nextra uses the front matter `title` for the page title only |
| `content/**/_meta.js` | Navigation order and labels |
| `navigation.mjs` | Release groups in the sidebar; keeps published release URLs unchanged |
| `app/globals.css` | Shared styles, byte-identical to octopot/indexit |
| `app/brand.css` | changelog-action’s tokens over the shared styles: cool paper, indigo ink, violet, a little rose |
| `app/landing.css` | The landing page and its consoles, dark in either theme; the blocks of the sibling actions’ landings, renamed `cl-` |
| `app/layout.jsx` | Site identity and Nextra theme |
| `app/[[...mdxPath]]/page.jsx` | Page titles and social metadata |
| `public/icon.svg` | The favicon: a megaphone with its sound waves on violet |
| `public/thumb.png` | The picture of the project, 2400×1260: the social preview of the home page and the picture of every announcement (see [below](#the-picture)) |
| `scripts/thumb.html`, `scripts/thumb.mjs` | The source of `thumb.png` and its renderer |

The public origin in metadata comes from `SITE_URL` (see `site.mjs`). Internal links use Next.js/Nextra and keep the configured base path. Get started lives at `/quick-start/`; the guides stay at the top level, such as `/publish/` and `/record/`. The changelog is a section of the same sidebar, with All releases first; `navigation.mjs` groups release pages into `v0.1.x` and later branches, newest first. Add each release note and its label to `content/changelog/_meta.js`; keep the notes at `content/changelog/{tag}.md`, so published links, `cd.yml` and the announcement stay valid.

The newest release's changelog card says `LATEST`, the landing’s pill “Latest release” and its release band “THE LATEST RELEASE”; the release commit of the next version moves them to it, as AGENTS.md describes for every release.

The guides restate the action’s contract: when an input, an output, a decision or a message changes in `action.yml`, `dist/schema/hugs/` or `scripts/`, change the page that quotes it, and the illustrations in `components/changelog.jsx` that show it.

## The picture

`public/thumb.png`, 2400×1260, is the social preview of the home page (`og:image`, set in `app/[[...mdxPath]]/page.jsx`); other pages share a link without an image. The same file is the picture of every announcement of changelog-action: the action reads it at the tag, so it must stay a PNG of 2400×1260 of at most 2 MiB.

`scripts/thumb.html` is its source. Render it at 1200×630 CSS pixels and a device scale of 2 with headless Chrome, with a copy of `playwright-core` the script can import:

```sh
PLAYWRIGHT_CORE=/path/to/playwright-core/index.js PLAYWRIGHT_CHANNEL=chrome npm run thumb
```

A release changes the version label in `thumb.html` and renders again.

## Change the domain

The site is served from the custom domain `changelog-action.octolab.org`, recorded as `pages.cname` in [`.github/settings.json`](../.github/settings.json), with HTTPS enforced; `octomation.github.io/changelog-action/` redirects to it, keeping the path. The build bakes the domain into asset paths and metadata, and changing it in Settings → Pages triggers no rebuild. To change it:

1. Change Settings → Pages → Custom domain, and keep Enforce HTTPS on once the certificate is issued.
2. Update `pages.cname` to match (remove it for the default domain), and the places that spell the domain out: the build command here, `site.mjs`, `AGENTS.md`, and `tests/pages.test.mjs`, which asserts `pages.cname`. Push to main: a change to `.github/settings.json` runs [`cd.docs.yml`](../.github/workflows/cd.docs.yml), which rebuilds and deploys the site; otherwise run `gh workflow run cd.docs.yml -f reason="domain change"`.

The daily [`doctor.yml`](../.github/workflows/doctor.yml) compares the Pages configuration with `.github/settings.json`, HTTPS enforcement included, and checks the live site.
