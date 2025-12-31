import { member } from './kit/family.mjs'

export const site = {
  ...member('changelog-action'),
  description: 'A Node.js 24 GitHub Action that reads the release note, slogan and 2400×1260 picture at a signed tag via the GitHub API and commits one canonical announcement into changelog.octolab.org.',
  github: 'https://github.com/octomation/changelog-action',
  indexDoc: 'quick-start',
  legacyDocs: ['publish', 'project', 'record', 'changelog-repository', 'hubs', 'decisions', 'reference', 'troubleshooting'],
  wire: {
    uses: `uses: octomation/changelog-action@<sha> # vX.Y.Z\nwith:\n  token: \${{ steps.changelog.outputs.token }}\n  catalog-repository: octolab/changelog\n  tag: \${{ needs.tag.outputs.tag }}\n  links: \${{ needs.links.outputs.links }}\n  notes-url: https://<project-site>/changelog/{tag}/`,
    command: 'gh api repos/<owner>/<name> | npx --yes github:octomation/changelog-action#vX.Y.Z preview --root . --repository-file -',
    note: 'Replace <sha>, <owner>/<name> and <project-site> for your repository (preview runs locally with zero network calls and detects the newest release note automatically). Admitting a new repository into PUB_CHANGELOG requires a showcase organization owner.',
  },
}
