<div align="center">
  <h1>Linea</h1>
  <p><strong>TypeScript SDKs and the wire protocol for building and operating production agents on <a href="https://www.getlinea.app">Linea</a>.</strong></p>
  <p>
    <a href="https://github.com/linea-org/linea/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/linea-org/linea/actions/workflows/ci.yml/badge.svg?branch=main" /></a>
    <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/github/license/linea-org/linea" /></a>
    <a href="https://www.npmjs.com/package/@linealabs/sdk"><img alt="npm: @linealabs/sdk" src="https://img.shields.io/npm/v/@linealabs/sdk?label=%40linealabs%2Fsdk" /></a>
    <a href="https://www.npmjs.com/package/@linealabs/sdk-react"><img alt="npm: @linealabs/sdk-react" src="https://img.shields.io/npm/v/@linealabs/sdk-react?label=%40linealabs%2Fsdk-react" /></a>
    <img alt="Status: 0.x preview" src="https://img.shields.io/badge/status-0.x%20preview-orange" />
  </p>
  <p>
    <a href="https://docs.getlinea.app">Documentation</a> ·
    <a href="https://www.getlinea.app">Website</a> ·
    <a href="https://platform.getlinea.app">Linea platform</a> ·
    <a href="https://discord.gg/7FWR97VkBD">Discord</a>
  </p>
</div>

![The Linea console showing a demo workspace's Workflows, open signals and recent executions](.github/assets/linea-console.png)

> [!WARNING]
> Linea's SDKs are a **0.x preview**. The API they call is in early access and
> not yet open to the public, the packages are being prepared for npm, and
> anything can change between 0.x releases. Try them, tell us what breaks, and
> don't build something you can't change yet.

## What is Linea

Linea is a platform for building and operating agentic systems: Workflows and
Agents that combine models, tools and integrations, run durably, and ask a
person before they do something that matters.

- **Workflows and Agents** are published as immutable versions. A run uses the
  version it started with, even if a newer one is published while it runs.
- **Environments** (Development and Production) each have their own keys,
  identity trust, Connections and deployments.
- **Approvals** pause a run until a person decides. The decision is recorded and
  can't be changed afterwards.
- **Connections** give a run scoped access to services such as GitHub and
  Google. Side effects can require an approval of the exact action.
- **Executions** keep their steps, so you can inspect, replay and measure what
  happened. Events reach your product as signed webhooks.

This repository is the part you put in your own code: the SDKs, the `/v1`
protocol they share, and examples. The Linea platform itself (the API, runtime
and apps) is hosted and is not in this repository.

## How the pieces fit

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/architecture-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/architecture-light.svg" />
  <img alt="Your backend, using @linealabs/sdk, and your web or mobile app, using @linealabs/sdk/user and @linealabs/sdk-react, call the Linea platform API over /v1. Inside an Environment, the runtime runs published Workflows and Agents, calls model providers and, through Connections, services such as GitHub and Google, and pauses on Approvals that reviewers or End Users decide. The platform sends signed events and webhooks to your webhook endpoint, which @linealabs/sdk/webhooks verifies." src=".github/assets/architecture-light.svg" width="1000" height="600" />
</picture>

1. **Your backend** uses a workspace or Environment key to create, start and
   watch runs.
2. **Your web or mobile app** signs an End User in and shows their runs and
   approvals. It never holds a workspace API key.
3. **The platform** runs the published version, calls models and connected
   services, and pauses where a person has to decide.
4. **Your webhook endpoint** receives signed events, which the SDK verifies.

The [documentation](https://docs.getlinea.app/docs/architecture) goes deeper.

## Quickstart

> [!NOTE]
> The hosted API at `api.getlinea.app` is in **early access** and not generally
> available yet, so the calls below only work for workspaces that have been given
> access. The [documentation](https://docs.getlinea.app) has the current state,
> and questions about access are welcome in
> [Discord](https://discord.gg/7FWR97VkBD).

Install the server SDK once the 0.x preview is on npm. The badges above show
when it is. Until then, build it from source as described under
[Develop](#develop).

```sh
npm install @linealabs/sdk
```

Run a published Workflow from your backend and wait for it to finish:

```ts
import { Linea } from "@linealabs/sdk"

const linea = new Linea({
  apiKey: process.env.LINEA_API_KEY!,
  baseUrl: "https://api.getlinea.app",
})

const execution = await linea.executions.start(
  "b3a9d7f2-1c64-4e0b-9a58-7d2f4c6e1a05", // the Workflow ID
  { input: { ticketId: "T-123" } }
)
const { execution: finished, steps } = await linea.executions.wait(execution.id)

console.log(finished.status, steps.length)
```

An API key is a secret for your whole workspace: use it only in server code.
Browsers and apps use `@linealabs/sdk/user`, which never accepts one. The
[SDK README](packages/sdk) covers Environment keys, End-User sign-in,
approvals, webhooks, errors and retries.

## Packages

| Package                                      | What it is                                                   | npm                                                                                                                    |
| -------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| [`@linealabs/sdk`](packages/sdk)             | Server, browser and native clients, and webhook verification | [![npm](https://img.shields.io/npm/v/@linealabs/sdk?label=)](https://www.npmjs.com/package/@linealabs/sdk)             |
| [`@linealabs/sdk-react`](packages/sdk-react) | React hooks and components, and the CopilotKit adapter       | [![npm](https://img.shields.io/npm/v/@linealabs/sdk-react?label=)](https://www.npmjs.com/package/@linealabs/sdk-react) |
| [`@linealabs/protocol`](packages/protocol)   | The schemas of the public `/v1` API, bundled into both SDKs  | not published separately                                                                                               |

[`docs/openapi.json`](docs/openapi.json) describes the API and
[`docs/route-reference.md`](docs/route-reference.md) lists every public
operation. Both are generated from the protocol package.

## Examples

Each example is a workspace package that runs from a clean checkout. To see the
React SDK in a UI right away, start with one of the three
[demos](examples#see-the-react-sdk-with-demo-data), which run on demo data.
`webhooks` runs on its own too; the others need a real Linea Environment, so they
work once you have early access.

| Example                                                 | What it shows                                                                       |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [`hello-agent`](examples/hello-agent)                   | Start here: one script that runs a deployed Agent and prints its result             |
| [`company-app`](examples/company-app)                   | A server that starts an Agent through an Environment key and a page that follows it |
| [`sdk-browser`](examples/sdk-browser)                   | `LineaUser` from plain browser code: sign in, connect GitHub, decide                |
| [`sdk-react`](examples/sdk-react)                       | The same flow with `@linealabs/sdk-react` hooks and `ApprovalRequestCard`           |
| [`sdk-react-copilotkit`](examples/sdk-react-copilotkit) | `CopilotKitApprovalAction` mounted in an existing CopilotKit app                    |
| [`webhooks`](examples/webhooks)                         | A server that verifies webhooks and handles each event type; runs without Linea     |

Run [`hello-agent`](examples/hello-agent) first; `company-app` is the guide to
read after it. `hello-agent` has its own README. How to run the others, and what
each needs, is in the [examples README](examples).

## Status and roadmap

**Today.** The server, browser and React SDKs, webhook verification and the
`/v1` protocol are implemented and tested in CI, including packing the SDKs and
installing them into the examples. The public API description is checked on every
pull request, and a change that would break it needs an explicit `breaking`
label.

**Next.**

- Publish the 0.x preview packages to npm under `@linealabs`.
- Open the hosted API to the public.
- Write down a versioning and deprecation policy for the SDKs
  ([#471](https://github.com/linea-org/linea/issues/471)).

**Later, and open for discussion.** A Python SDK
([#480](https://github.com/linea-org/linea/issues/480)) and defining Workflows
in code ([#475](https://github.com/linea-org/linea/issues/475)). These are
ideas, not commitments or dates.

Everything we are working on is in the
[issue tracker](https://github.com/linea-org/linea/issues).

## Develop

You need Node.js at the version in [`.nvmrc`](.nvmrc) and pnpm 10.

```sh
pnpm install
pnpm build
pnpm test
```

Building and testing need no Linea account.

## Contributing

Bug reports, fixes, docs and examples are welcome.
[CONTRIBUTING.md](.github/CONTRIBUTING.md) explains setup, tests and how pull
requests are reviewed. Good places to start:

- [`good first issue`](https://github.com/linea-org/linea/labels/good%20first%20issue):
  small, well-defined changes.
- [`help wanted`](https://github.com/linea-org/linea/labels/help%20wanted):
  things we would like a hand with.

Everyone taking part follows the [Code of Conduct](.github/CODE_OF_CONDUCT.md).
Report a security problem as described in [SECURITY.md](.github/SECURITY.md),
not in a public issue.

## Support

- Questions and chat: [Discord](https://discord.gg/7FWR97VkBD).
- How things work: the [documentation](https://docs.getlinea.app).
- A bug or a feature request:
  [open an issue](https://github.com/linea-org/linea/issues/new/choose).

## License

[Apache License 2.0](LICENSE).
