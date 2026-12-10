# Contributing

Issues and pull requests are welcome.

Before opening a pull request, run:

```sh
pnpm format:check
pnpm check:contracts
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm test:pack
```

Changed a public operation? Run `pnpm generate:contracts` and commit the result.

A pull request that breaks the public API fails a check. If it has to, say why and
ask for the label `breaking`. What counts as breaking, and how features are
deprecated, is in [docs/versioning.md](../docs/versioning.md).

Changed a published package (`packages/sdk` or `packages/sdk-react`)? Run
`pnpm changeset` and commit the file it writes. Releases are described in
[docs/releasing.md](../docs/releasing.md).

Report security problems as described in [SECURITY.md](SECURITY.md).
