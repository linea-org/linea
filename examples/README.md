# Examples

> [!WARNING]
> The Linea SDK packages are a 0.x preview that is not published to npm yet,
> and the API they call is early access and not live yet, so there is no
> `npm install @linealabs/...` that works today. These examples use the
> packages in this repository, linked as pnpm workspace packages. The
> [demos](#see-the-react-sdk-with-demo-data), `prototype-agent-first` and
> `webhooks` run on their own; every other example needs a real Linea Environment to do anything useful. See
> the [versioning policy](../docs/versioning.md).

## See the React SDK with demo data

These three need no account, key or network. The SDK packages are real; the
answers come from a small in-page API in [`demo-kit`](demo-kit), passed to
`LineaUser` as its `fetch` option. They can also run on
[a local Linea](demo-kit/README.md#run-the-demos-on-a-local-linea) with `start:live`.
Each page says which one it uses, and never changes from one to the other.

| Demo                                           | What it shows                                                                       | Opens at              |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------- |
| [`demo-travel-chat`](demo-travel-chat)         | A chat where the assistant asks before it changes a flight, with `ConversationView` | http://localhost:4111 |
| [`demo-store-approvals`](demo-store-approvals) | A live `ApprovalQueue` in a shop's own look, and each way to change it by itself    | http://localhost:4112 |
| [`demo-order-copilot`](demo-order-copilot)     | A CopilotKit chat that shows an order as a card and asks for approval to refund it  | http://localhost:4113 |

```sh
pnpm install
pnpm --filter linea-demo-travel-chat start
```

Start them one at a time: each `start` first rebuilds the SDK packages, and two
rebuilds at once get in each other's way. Once started they can run together.

The grey bar at the top of each demo is not part of the product. It puts the API
into other states, such as offline, a slow answer, a session that has ended or
someone else signing in.

## A prototype of an agent-first API

[`prototype-agent-first`](prototype-agent-first) is an experiment: an agent in one file
that asks a person before it changes anything, with a chat and a page for the team. It
needs no account, key or network. Its model and its Linea API are simulated, and the API
it proposes is not part of the SDK and may never ship.

## Examples that use a real Environment

| Example                                        | What it shows                                                                       | Needs                                                                                   |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [`company-app`](company-app)                   | A server that starts an Agent through an Environment key and a page that follows it | Six values, a published Agent, a GitHub Connection, a reviewer and an identity provider |
| [`sdk-browser`](sdk-browser)                   | `LineaUser` from plain browser code: sign in, connect GitHub, decide                | `LINEA_ENVIRONMENT_ID` and an identity provider                                         |
| [`sdk-react`](sdk-react)                       | The same flow with `@linealabs/sdk-react` hooks and `ApprovalRequestCard`           | `LINEA_ENVIRONMENT_ID` and an identity provider                                         |
| [`sdk-react-copilotkit`](sdk-react-copilotkit) | `CopilotKitApprovalAction` mounted in an existing CopilotKit app                    | `LINEA_ENVIRONMENT_ID`, an identity provider and a signed-in session                    |
| [`webhooks`](webhooks)                         | A server that verifies webhooks and handles each event type                         | Nothing: it can send itself a signed test event                                         |

## Run one from a clean checkout

Needs Node.js from [`.nvmrc`](../.nvmrc) and pnpm 10.

```sh
pnpm install
pnpm build
```

`company-app` has its own steps: see its [README](company-app/README.md).

The three browser examples share one small dev server
([`dev-server.mjs`](dev-server.mjs), esbuild's own server, no extra
dependency):

```sh
export LINEA_ENVIRONMENT_ID=...   # the Environment ID, shown in the Linea UI
# optional: LINEA_API_URL (default: https://api.getlinea.app; http is accepted for localhost only), PORT (default 4100)
pnpm --filter linea-sdk-react-example start
```

`sdk-react-copilotkit` has no model behind it: a small agent in the page answers
a chat turn, and when the message holds the id of a pending Approval Request it
shows that request to decide. Sign in with `sdk-browser` first, on the same port
and in the same browser, then stop it and start this one.

Open http://localhost:4100. In that Environment's trust settings, add
`http://localhost:4100` to **Allowed browser origins** and **Allowed redirect
origins**, configure your identity provider, and register
`http://localhost:4100/` as a redirect URI there.

Without `LINEA_ENVIRONMENT_ID`, `start` exits with a message that lists what
is missing and where to find it. `company-app` does the same for all of its
values. `pnpm --filter <example> build` writes a static copy to `dist/`.

The examples in this table have no `--mock` mode. The End-User client talks to a real sign-in flow
(OIDC redirect, DPoP proof keys, session exchange), so a stand-in would be a
second implementation of the API to keep in sync, not a small helper. The demos
above accept that for a few operations, to show the UI; they are not a test
double for your app.

## Use the SDK in your own app before it is published

Build the packages and pack them (`pnpm build`, then
`pnpm --filter @linealabs/sdk pack` and `pnpm --filter @linealabs/sdk-react pack`),
then depend on the `.tgz` files with `file:` specifiers. `@linealabs/sdk-react`
depends on `@linealabs/sdk` by version, so add a pnpm `overrides` entry that
points `@linealabs/sdk` at its tarball too.
[`packed-react.mjs`](../packages/sdk-react/test/packed-react.mjs) does exactly
this on every CI run and is the reference recipe.

## How this is kept working

- The examples are workspace packages, so `pnpm install` links the SDK
  packages and `pnpm typecheck` and `pnpm build` cover them.
- `pnpm test:pack` packs the SDK packages, installs each browser example from
  those tarballs in a temporary directory outside the workspace, typechecks and
  builds it, runs `start` without configuration to check the message, then runs
  `start` with an Environment ID and fetches the page and bundle.
- `pnpm test` runs the `company-app` tests, including the missing
  configuration message.
