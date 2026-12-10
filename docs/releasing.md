# Releasing the SDK packages

`@linealabs/sdk` and `@linealabs/sdk-react` are published to npm from the
[Release workflow](../.github/workflows/release.yml). What the version numbers
promise is in [versioning.md](versioning.md).

The packages share one version. `@linealabs/protocol` is versioned with them but
not published: the SDK bundles it. The three are a
[Changesets](https://github.com/changesets/changesets) `fixed` group
([`.changeset/config.json`](../.changeset/config.json)), so any bump moves all of
them.

## One-time setup (maintainers)

1. **npm scope.** The `@linealabs` scope must belong to the account or
   organisation that publishes. Create a granular access token that can publish
   packages in that scope.
2. **GitHub environment.** Create an environment named `npm-publish` in the
   repository settings. Add the people who may approve a release as **required
   reviewers**, and limit deployments to version tags. Without required
   reviewers the environment does not gate anything.
3. **Secret.** Add the token as a secret named `NPM_TOKEN` on the `npm-publish`
   **environment**, not on the repository. The publish job stops with an error
   if it is missing, so nothing is published until this is done.

## First release

Every package is already at `0.1.0`, so the first release needs no changeset.

1. Check the release notes and the README of each package.
2. Tag the commit on `main` and push the tag:

   ```sh
   git tag v0.1.0
   git push origin v0.1.0
   ```

3. The workflow builds, tests, packs and dry-runs the publish. When it reaches
   the `Publish to npm` job, approve it.

## Every later release

1. With each change to a published package, run `pnpm changeset` and commit the
   file it writes. Choose the bump by the rules in
   [versioning.md](versioning.md): breaking changes are a minor bump while the
   major version is 0.
2. To release, run `pnpm version-packages` on a branch. It consumes the
   changesets, raises all three versions to the same number, writes the
   changelogs and refreshes the lockfile. Open a pull request, merge it, and tag
   the merge commit `v<version>`.
3. Push the tag and approve the publish job.

The workflow refuses a tag that does not match the package versions.

## What the workflow checks

For a version tag, or a manual run, it:

- runs lint, type checks, tests, the public contract check, the build and the
  pack tests;
- packs `@linealabs/sdk` and `@linealabs/sdk-react` with `pnpm pack`, which
  rewrites `workspace:` dependencies to real versions (a plain `npm publish` in
  the package folder would not);
- runs [`scripts/verify-packed.mjs`](../scripts/verify-packed.mjs) on the
  tarballs: only `dist`, `LICENSE`, `README.md` and `package.json` ship, versions
  are in lockstep, nothing references the unpublished protocol package,
  `publint`, "are the types wrong", then a clean `npm install` of the tarballs
  that imports every entry point as ESM and CJS and type-checks both;
- repeats the clean install and imports on Node 20, 22 and 24;
- runs `npm publish --dry-run --provenance` on the exact tarballs.

Run the same checks locally with `pnpm build && pnpm verify:packed`.

The publish job then runs only for a tag, after approval, and publishes those
same tarballs with `--provenance`, so the package page links to the commit and
the workflow run that built it. If a run fails halfway, run it again: a version
already on npm is skipped.

## Manual runs and previews

Start the workflow from the Actions tab for a dry run on any branch. To publish
a preview, run it from a version tag with `publish` ticked and a `dist-tag` such
as `next`. A tag with a prerelease suffix (`v0.2.0-rc.1`) must be published this
way, so that it never becomes `latest`.

## If a release is wrong

npm does not allow replacing a published version. Publish a fixed patch release,
and mark the bad one with
`npm deprecate @linealabs/sdk@<version> "<what to use instead>"`.
