# Self-control

Open checks that outlive a working session: things to look at later, decisions that are waiting, and follow-ups that still need an issue. Each item says when to look, what proves it and what to do if it fails. An item is removed once it is proven or moved into an issue.

## Watch

### Dependabot updates of Hugs

- [ ] **On the first reader-only Hugs PR** for [HUGS-99](https://github.com/octolab/hugs/issues/99), verify that CI reads the examples with the proposed SHA. Expect an open PR with just the bot commit, with `main` unchanged. Investigate any ref write before accepting the PR.
- [ ] **On the next package-changing Dependabot PR under `attach`** for [HUGS-99](https://github.com/octolab/hugs/issues/99), verify the signed child of the bot commit, the npm pin and lock at the release SHA, the reader check, full CI on that child, and removal of the temporary branch. Confirm the PR stays open with the signed child on its branch and `main` stays unchanged. If either check fails, inspect the run and resolve the failure before accepting the PR. Rebase a stale PR to start CI again.
- [ ] **When adopting a Hugs release with the new wiring check** for [HUGS-99](https://github.com/octolab/hugs/issues/99), remove the disabled `advance` job and run `attach` through the released wrapper. Review the workflow, action pin, npm pin, lockfile and rebuilt distribution together. Run actionlint and the wiring test. If either fails, fix the paired migration before landing it.

### Dependencies of the site

- [ ] **On the first Nextra release after 4.6.1** (shuding/nextra#4990): move the `nextra-theme-docs` override in `docs/package.json` to zod 4.6.6 or later, or drop it, and drop the katex and minimatch overrides its own ranges cover. Proven when `npm audit` in `docs/` is clean and the site builds. Until then the zod alert (GHSA-mrhx-c7xc-m3w5) stays dismissed as a tolerable risk; reopen it with the upgrade.

Overrides in `docs/package.json`, the same as in the sibling actions:

| Package | Override | Why |
| --- | --- | --- |
| katex | `^0.18.2` | advisories below 0.18.2; Nextra and mermaid ask for 0.16 |
| minimatch | `^11.0.1` | advisories below 11.0.1; Nextra → ts-morph asks for 10 |
| zod | `4.1.12` under `nextra-theme-docs` | **kept vulnerable on purpose**: newer zod breaks Nextra 4.6.1 (shuding/nextra#5036). It validates the site's own config at build time only (GHSA-mrhx-c7xc-m3w5) |
| @xmldom/xmldom | `^0.9.12` under `speech-rule-engine@4.1.4` | advisories of the version speech-rule-engine asks for |

### The announcement in the hub workflow

- [ ] **When octolab/hugs#100 and octomation/changelog-action#11 are released**: run connect of the changelog skill here. Until then the job `changelog` of `cd.hub.yml`, the region `hub:publish:changelog`, is kept by hand, and the skill of v0.4.1 refuses to connect a project whose hub workflow holds it. Proven when connect leaves the region as it is or rewrites it, and the workflow `Hubs` run by hand from `main` for the newest tag announces nothing new.

## Follow-ups without an issue

- [ ] **With the rollout of v0.1.0**: every project that announces on kamil.samigullin.info moves to the `changelog` job in its own release. Done: harness (v0.2.3), install-action (v0.3.0, octomation/install-action#4 closed), skills-action (v0.3.0, octomation/skills-action#7 closed), brew-action (v0.2.0, octomation/brew-action#3 closed), vanity-action (v0.2.0, octomation/vanity-action#4 closed). Left, their latest records still `manual`: maintainer, indexit, pulse, sushi, reminders, from the quick start at https://changelog-action.octolab.org/quick-start/. Proven when a release of each appears on the site from its own job.
- [ ] **When reviewing the first announcements without neighbours**, check with the maintainers of each changelog whether they want to backfill those records. [CHG-5](issues/CHG-5.md) leaves that decision to each changelog. Record the decision there and open a task there for any requested backfill. Leave published records untouched until then.
