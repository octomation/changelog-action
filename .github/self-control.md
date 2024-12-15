# Self-control

Open checks that outlive a working session: things to look at later, decisions that are waiting, and follow-ups that still need an issue. Each item says when to look, what proves it and what to do if it fails. An item is removed once it is proven or moved into an issue.

## Watch

### Dependencies of the site

- [ ] **On the first Nextra release after 4.6.1** (shuding/nextra#4990): move the `nextra-theme-docs` override in `docs/package.json` to zod 4.6.6 or later, or drop it, and drop the katex and minimatch overrides its own ranges cover. Proven when `npm audit` in `docs/` is clean and the site builds. Until then the zod alert (GHSA-mrhx-c7xc-m3w5) stays dismissed as a tolerable risk; reopen it with the upgrade.

Overrides in `docs/package.json`, the same as in the sibling actions:

| Package | Override | Why |
| --- | --- | --- |
| katex | `^0.18.2` | advisories below 0.18.2; Nextra and mermaid ask for 0.16 |
| minimatch | `^11.0.1` | advisories below 11.0.1; Nextra → ts-morph asks for 10 |
| zod | `4.1.12` under `nextra-theme-docs` | **kept vulnerable on purpose**: newer zod breaks Nextra 4.6.1 (shuding/nextra#5036). It validates the site's own config at build time only (GHSA-mrhx-c7xc-m3w5) |
| @xmldom/xmldom | `^0.9.12` under `speech-rule-engine@4.1.4` | advisories of the version speech-rule-engine asks for |

## Follow-ups without an issue

- [ ] **With the rollout of v0.1.0**: every project that announces on kamil.samigullin.info moves to the `changelog` job in its own release. Done: harness (v0.2.3), install-action (v0.3.0, octomation/install-action#4 closed), skills-action (v0.3.0, octomation/skills-action#7 closed). Left, their latest records still `manual`: brew-action (octomation/brew-action#3), vanity-action (octomation/vanity-action#4), and maintainer, indexit, pulse, sushi, reminders, from the quick start at https://changelog-action.octolab.org/quick-start/. Proven when a release of each appears on the site from its own job.
- [ ] **After every hub domain is released** (the release plan of the hub redesign, §3.5): `link --hub` over a working copy of the chronology (delta Д4.6), run locally, released as a patch. Proven when the hubs' initial records get `neighbors.changelog` from it.
