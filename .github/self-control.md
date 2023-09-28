# Self-control

Open checks that outlive a working session: things to look at later, decisions that are waiting, and follow-ups that still need an issue. Each item says when to look, what proves it and what to do if it fails. An item is removed once it is proven or moved into an issue.

## Watch

### Dependencies of the site

- [ ] **On the first Nextra release after 4.6.1** (shuding/nextra#4990): move the `nextra-theme-docs` override in `docs/package.json` to zod 4.6.6 or later, or drop it, and drop the katex and minimatch overrides its own ranges cover. Proven when `npm audit` in `docs/` is clean and the site builds. Until then Dependabot's security update of zod fails with `security_update_not_possible`, as in brew-action.

Overrides in `docs/package.json`, the same as in the sibling actions:

| Package | Override | Why |
| --- | --- | --- |
| katex | `^0.18.2` | advisories below 0.18.2; Nextra and mermaid ask for 0.16 |
| minimatch | `^11.0.1` | advisories below 11.0.1; Nextra → ts-morph asks for 10 |
| zod | `4.1.12` under `nextra-theme-docs` | **kept vulnerable on purpose**: newer zod breaks Nextra 4.6.1 (shuding/nextra#5036). It validates the site's own config at build time only (GHSA-mrhx-c7xc-m3w5) |
| @xmldom/xmldom | `^0.9.12` under `speech-rule-engine@4.1.4` | advisories of the version speech-rule-engine asks for |

## Decisions waiting

- [ ] **When the plan of v0.1.0 is ready**: a release of a project is to announce itself on kamil.samigullin.info with all its artifacts, from a job in the project's `cd.yml`, instead of an entry added by hand. The work came on 2026-12-02 from the session of the site with a brief; the plan is researched here, agreed with a second model and brought to the owner before any code. To decide then: what an announcement carries and what of it is required, what the site shows of it, which project is the pilot, and what only the owner can set up. Until v0.1.0 is out, the manual way in the site's AGENTS.md stays the only one.

## Follow-ups without an issue

- [ ] **With the rollout of v0.1.0**: the release instructions in AGENTS.md of ten projects no longer have their announcement step, and the steps after it are renumbered: maintainer, indexit, pulse, sushi, reminders, brew-action, skills-action, install-action, vanity-action and harness. The edits are uncommitted in those checkouts. They are committed together with the step that replaces it, the call of this action; if the rollout stalls, on their own, with a pointer to the manual way of the site.

- [ ] **When the action replaces the manual way**: the section "Announcing a release" of the site's AGENTS.md shrinks to what stays manual, such as a day without a release.

- [ ] **After the first announcements go through**: the gate of this action is one organization variable per hub, `PUB_CHANGELOG` = a JSON object of project name to repository id, instead of a variable per publisher. Once changelog-action v0.1.0, harness and reminders have published through it, write in octolab/skills#7 how the gate ended up, so that the rewrite of hub-kit takes the same form. If the form had to change on the way, write the final one.

- [ ] **With the next release of each publishing action**: changelog-action is described as a publisher with no target in its name, "📣 Publishes the announcement of a release.", and takes where to push from its required input `catalog-repository`. install-action, skills-action, brew-action and vanity-action still name their hub in the GitHub description and in `action.yml` ("… to install.octolab.org", "… to the octolab/skills catalog") and fall back to it by default. Each moves to the same scheme: a description without the hub, and the hub given by the caller. Proof: no description names a hub, and a caller can point the action at another catalog repository.
