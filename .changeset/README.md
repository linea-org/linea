# Changesets

Every change to a published package needs a changeset. Run `pnpm changeset`,
pick the packages and the bump, and describe the change for a user of the SDK.
The three `@linealabs` packages are versioned in lockstep (see `config.json`), so
a bump to one is a bump to all of them.

How a release is cut is in [`docs/releasing.md`](../docs/releasing.md); the rules
for what counts as a breaking change are in
[`docs/versioning.md`](../docs/versioning.md).
