# Hello Agent example

Calls a deployed Linea Agent from your backend, waits for it to finish and
prints its result. It is one file, [`src/main.ts`](src/main.ts), with no web
page, GitHub Connection or sign-in.

## What you need

A deployed Agent and an Environment key:

1. In a Development Environment, deploy a published Agent (Agent →
   Deployment). Use one that needs no Connections or approvals.
2. Create an Environment key (Environment → Keys) with the scopes
   `subjects:provision`, `executions:start` and `executions:read`.
3. Copy the Environment ID and the Agent ID from the Linea UI.

The Environment must also have its identity trust settings saved. Linea runs
every backend Execution for an External Subject, and it refuses to create one in
an Environment with no OIDC issuer. This example signs nobody in and you write no
identity provider code, but without those settings it fails with
`This Environment has no OIDC issuer configured`.

## Run

```sh
export LINEA_ENVIRONMENT_ID=...        # Environment ID
export LINEA_ENVIRONMENT_KEY=lin_env_… # server-side only
export LINEA_AGENT_ID=...              # the deployed Agent
pnpm install
pnpm --filter linea-hello-agent-example start
```

The SDK is not published to npm yet, so `start` builds the copy in this
repository first.

The Agent receives `{"message":"Say hello"}`. If its input contract asks for
something else, set `LINEA_AGENT_INPUT` to matching JSON. Set `LINEA_API_URL` to
reach an API other than `https://api.getlinea.app`.

The key is a secret. Keep it in server code and never send it to a browser or
app.

## Not yet run against a live API

The hosted API is in early access, and this example has not been run against a
real Environment. It typechecks and builds against the SDK in this repository.

[`company-app`](../company-app) is the next guide: it adds End Users, a GitHub
Connection and reviews.
