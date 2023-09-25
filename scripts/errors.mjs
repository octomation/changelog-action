// The two ways a run fails besides an API error: a usage error is the
// caller's workflow (exit 2), a refusal is the release or the changelog
// repository not being ready for it (exit 1).

export class UsageError extends Error {}
export class RefusedError extends Error {}
