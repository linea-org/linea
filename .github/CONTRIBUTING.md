# Contributing to Linea

Thanks for wanting to help. This repository holds the Linea SDKs, the `/v1` wire
protocol and the examples. Bug reports, fixes, docs, examples and new ideas are
all welcome.

The Linea platform itself (the API, runtime and apps) is not developed here. If
something about the hosted product is wrong, say so in
[Discord](https://discord.gg/7FWR97VkBD) or open an issue and we will route it.

Everyone taking part is expected to follow the
[Code of Conduct](CODE_OF_CONDUCT.md). Report security problems as described in
[SECURITY.md](SECURITY.md), not in a public issue.

## Ways to help

- **Report a bug.** Use the [bug template](https://github.com/linea-org/linea/issues/new?template=bug_report.yml).
  The smallest reproduction you can manage is the most useful thing you can send.
- **Suggest a change.** Use the [feature template](https://github.com/linea-org/linea/issues/new?template=feature_request.yml).
  For anything that changes a public type or operation, please open an issue and
  agree the shape before writing the code.
- **Pick up an issue.** Look for
  [`good first issue`](https://github.com/linea-org/linea/labels/good%20first%20issue)
  (small, well-defined) and
  [`help wanted`](https://github.com/linea-org/linea/labels/help%20wanted)
  (we would like a hand). Comment on the issue before you start so two people do
  not do the same work.
- **Improve the docs and examples.** Typos, unclear wording, a missing step in an
  example README: these are welcome without an issue.
- **Answer questions** from other people in Discord or in issues labelled
  [`question`](https://github.com/linea-org/linea/labels/question).

## Set up

You need Git, Node.js at the version in [`.nvmrc`](../.nvmrc) and pnpm 10. The
repository pins the pnpm version, so `corepack enable` gives you the right one.

```sh
git clone https://github.com/<your-username>/linea.git
cd linea
pnpm install
pnpm build
pnpm test
```

Fork first if you want to open a pull request from your own account. The
examples need a real Linea Environment to run, but building and testing the
packages needs no account and no network access to Linea.

| Folder                                        | What is in it                                                       |
| --------------------------------------------- | ------------------------------------------------------------------- |
| [`packages/cli`](../packages/cli)             | The `linea` command, not published yet                              |
| [`packages/sdk`](../packages/sdk)             | `@linealabs/sdk`: server, browser and native clients, webhooks      |
| [`packages/sdk-react`](../packages/sdk-react) | `@linealabs/sdk-react`: React hooks, components, CopilotKit adapter |
| [`packages/protocol`](../packages/protocol)   | Schemas and operations of the public `/v1` API                      |
| [`packages/config`](../packages/config)       | Shared TypeScript and ESLint configuration                          |
| [`examples`](../examples)                     | Example applications                                                |
| [`docs`](../docs)                             | The generated OpenAPI description and route reference               |

## Run the tests

`pnpm test` builds what it needs and runs every package's tests:

```sh
pnpm test
```

To work on one package, build its dependencies once and then run its tests
directly:

```sh
pnpm build
pnpm --filter @linealabs/sdk test              # one package
pnpm --filter @linealabs/sdk exec vitest       # watch mode
pnpm --filter @linealabs/sdk exec vitest run test/browser-boundary.spec.ts   # one file
```

`pnpm test:pack` packs the SDK packages and installs them into the examples in a
temporary folder, which is how we check that what we would publish works. Run it
after `pnpm build`.

## Before you open a pull request

Run the same checks CI runs:

```sh
pnpm format:check
pnpm check:contracts
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm test:pack
```

`pnpm exec prettier --write <files>` fixes formatting.

Every name exported from a package entry point needs a doc comment that says what it
is and when to use it; `pnpm lint` fails on a missing or one-line restatement of the
name. Add the comment where the export is declared.

Changed a public operation? Run `pnpm generate:contracts` and commit the result
(`docs/openapi.json` and `docs/route-reference.md` are generated; do not edit them
by hand).

A new operation must declare an `impact` in `packages/protocol/src/operation-metadata.ts`:
`read` (changes nothing), `write_reversible` (the API or an expiry can undo it) or
`write_irreversible` (anything else). When unsure, choose `write_irreversible`.
Registration and `pnpm check:contracts` fail without one.

A pull request that breaks the public API fails a check. If it has to, say why and
ask for the label `breaking`. What counts as breaking, and how features are
deprecated, is in [docs/versioning.md](../docs/versioning.md).

Changed a published package (`packages/sdk` or `packages/sdk-react`)? Run
`pnpm changeset` and commit the file it writes. Releases are described in
[docs/releasing.md](../docs/releasing.md).

## Branches, commits and pull requests

- Branch from `main`. Any descriptive name works; `fix/short-description` and
  `feat/short-description` are common.
- Keep a pull request to one change. Several small pull requests are easier to
  review than one large one.
- Write the title in the style of the existing history: `type(scope): summary`,
  for example `fix(sdk): validate workspace responses`. Types in use are `feat`,
  `fix`, `docs`, `test`, `refactor` and `chore`; scopes are usually the package
  (`sdk`, `sdk-react`, `protocol`, `examples`).
- Add or update tests with the change. For a bug fix, the test should fail
  without the fix.
- In the description, say what changed and why, and how you checked it. Link the
  issue with `Closes #123` if the pull request fully resolves it, or `Refs #123`
  if it resolves only part of it.
- Do not put keys, tokens or other credentials in code, tests, fixtures or
  screenshots.
- CI must pass and a maintainer must approve before merge. Expect questions or
  requests for changes; they are about the code, not about you.

By contributing you agree that your contribution is licensed under the
[Apache License 2.0](../LICENSE), the same as the rest of the repository.

## Getting help

If you are stuck, ask in [Discord](https://discord.gg/7FWR97VkBD) or open a
[question](https://github.com/linea-org/linea/issues/new?template=question.yml).
There is more about getting help in the [README](../README.md#support).
