// Landing copy for octomation/changelog-action ("Linear × Stripe — Dichroic Laser Optics").

export const copy = {
  hero: {
    title: 'One release note. Broadcast everywhere.',
    lead: 'Checks your 48-character release slogan and 2400×1260 card pre-tag, gathers sibling showcase links, and announces to changelog.octolab.org.',
  },

  pillars: [
    {
      title: 'Pre-tag gate',
      text: 'Validates Markdown headings and PNG dimensions before gh release create runs.',
    },
    {
      title: 'Zero git clone',
      text: 'Reads the tagged release note and image directly via GitHub REST API.',
    },
    {
      title: 'Neighbor fan-in',
      text: 'Embeds live Install, Brew, Go, and Skills links from sibling workflow jobs.',
    },
  ],

  sequence: {
    title: 'Checked pre-tag. Broadcast with links.',
    lead: 'Guards release creation in cd.yml, then waits for sibling channels in cd.hub.yml so every announcement carries live install surfaces.',
    modes: [
      {
        name: 'Release broadcast',
        simulated: true,
        command: 'git push origin v1.2.0',
        steps: [
          { gate: 'command: check', note: 'validates # v1.2.0 — Slogan. and 2400×1260 thumb.png pre-release' },
          { gate: 'PUB_CHANGELOG', note: 'verifies target showcase hugs.json and repository ID admission' },
          { gate: '#ChangelogVersion', note: 'validates canonical JSON + neighbor links with CUE v1' },
          { gate: 'signed commit', note: 'commits history/rocket/2026-11-15-v1.2.0.json + .png on main' },
        ],
      },
      {
        name: 'Local preview',
        command: 'npx --yes github:octomation/changelog-action#vX.Y.Z preview --root . --catalog-repository octolab/changelog',
        steps: [
          { gate: 'heading parser', note: 'checks <=48-rune slogan, dash separator, and frontmatter description' },
          { gate: 'PNG IHDR', note: 'verifies 2400×1260 or 1200×630 PNG header and <= 2 MiB size' },
          { gate: 'CUE schema', note: 'prints exact #ChangelogVersion JSON with zero network writes' },
        ],
      },
    ],
  },

  lab: {
    eyebrow: 'Heading parser, #Neighbors composer & feed states',
    title: 'Test slogans, compose #Neighbors & inspect states.',
    lead: 'Run scripts/note.mjs slogan parsing live, toggle sibling channels into #Neighbors, or step through five announcement states.',
  },

  bridge: {
    contract: '#ChangelogVersion',
    eyebrow: 'Showcase contract',
    title: 'One Markdown note. Every feed synchronized.',
    lead: 'Commits history/rocket/2026-11-15-v1.2.0.json (#ChangelogVersion) and its PNG side by side.',
    recordPath: 'history/rocket/2026-11-15-v1.2.0.json',
    recordJson: `{
  "schema": 1,
  "type": "changelog",
  "kind": "release",
  "project": {
    "name": "rocket",
    "emoji": "🚀",
    "about": "Launches local services from the command line.",
    "url": "https://rocket.acme.example/",
    "kind": "cli"
  },
  "repository": "acme/rocket",
  "repository_id": 700000001,
  "tag": "v1.2.0",
  "sha": "5b7a9aba9e46ca6d6382553aff33fee77268ddfd",
  "milestone": null,
  "published_at": "2026-11-15T10:30:00Z",
  "slogan": "Launch from anywhere",
  "description": "Rocket installs from every showcase of the family, and its service starts with brew services.",
  "links": {
    "release": "https://github.com/acme/rocket/releases/tag/v1.2.0",
    "notes": "https://rocket.acme.example/changelog/v1.2.0/",
    "page": null
  },
  "thumb": "2026-11-15-v1.2.0.png",
  "written_by": "octomation/changelog-action@vX.Y.Z",
  "neighbors": [
    {
      "type": "install",
      "showcase": "octolab/install",
      "name": "rocket",
      "tag": "v1.2.0",
      "since": "v1.0.0",
      "platforms": ["darwin/amd64", "darwin/arm64", "linux/amd64", "linux/arm64"]
    },
    {
      "type": "brew",
      "showcase": "octolab/homebrew-tap",
      "name": "rocket",
      "tag": "v1.2.0",
      "package": "formula",
      "service": true
    },
    {
      "type": "skills",
      "showcase": "octolab/skills",
      "name": "rocket",
      "tag": "v1.2.0",
      "skills": ["rocket"]
    }
  ]
}`,
    hugsUrl: 'https://hugs.octolab.net/',
    note: 'Matrix support lets one cd.hub.yml job announce simultaneously to organization and personal feeds.',
    channels: [
      {
        type: 'changelog',
        accent: '#ff6b4a',
        demo: true,
        name: 'Paired showcase',
        what: 'Chronological release feed & Atom syndication',
        host: 'changelog.octolab.org',
        href: 'https://changelog.octolab.org/',
        command: 'curl -sSf https://changelog.octolab.org/feed.xml | head -n 20',
      },
      {
        type: 'skills',
        accent: '#d47aff',
        name: 'Bundled agent skill',
        what: 'Wires pre-release check & matrix announcement jobs',
        host: 'skills.octolab.org',
        href: 'https://skills.octolab.org/',
      },
    ],
  },

  agents: {
    eyebrow: 'Agent-native setup',
    title: 'Wire release broadcasting in one prompt.',
    lead: 'skills/changelog-action/SKILL.md wires both the pre-release check in cd.yml and the post-links matrix job in cd.hub.yml.',
    prompt: 'Connect this repository to octolab/changelog using octomation/changelog-action. Read AGENTS.md and https://changelog-action.octolab.org/docs/agents/index.md (including stop_if rules) first, wire command: check in cd.yml and the changelog job in cd.hub.yml after links by commit SHA, and run preview locally.',
  },

  lineup: {
    eyebrow: 'Hugs Actions family',
    title: 'Five independent channels.',
    lead: 'Connect one channel or all five — each owns its showcase while sharing CUE v1 schemas, SHA pins, and idempotent reruns.',
  },
}
