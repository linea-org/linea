# @linealabs/sdk

> [!NOTE]
> **0.x preview.** Until 1.0, a minor release (`0.1` to `0.2`) can contain breaking
> changes and a patch release cannot. Pin an exact version or `~0.1.0`. Features are
> deprecated for at least one minor release before they are removed. Read the
> [versioning and deprecation policy](https://github.com/linea-org/linea/blob/main/docs/versioning.md).
>
> **API availability.** The hosted `/v1` API at `https://api.getlinea.app` isn't
> open yet. Until it is, there is no hosted API for these clients to call.
> [Join the waitlist](https://platform.getlinea.app).

```sh
npm install @linealabs/sdk
```

Node.js 20 or later, or any runtime with `fetch` and Web Crypto. Ships ESM and CommonJS with types.

Typed clients for Linea's public `/v1` protocol:

- `Linea` builds, runs and monitors Workflows with a workspace API key.
- `LineaEnvironment` starts Agents and production Workflow runs with an
  Environment key.
- `LineaOperator` lists shared Connections and grants access to them with a
  workspace API key that has the `connections:admin` scope
  (`@linealabs/sdk/server`).
- `@linealabs/sdk/user` is the browser, edge and native End-User client.
- `@linealabs/sdk/webhooks` verifies webhook deliveries and signs test ones.
- `@linealabs/sdk/testing` is an in-memory fake Environment for your tests.

Every client talks to `https://api.getlinea.app` unless you pass `baseUrl`.
Set it to reach another API, such as a local one. It must use `https`; plain `http`
is accepted only for `localhost`, so keys and session proofs never travel
unencrypted.

## ⚠️ The root entry point is server-side only

An API key is a bearer credential for your **entire workspace**, minted with
an explicit list of scopes such as `workflows:read` and `executions:start`.
It can only call what those scopes allow; it is still a secret. The
platform's CORS policy only blocks browser requests that carry an `Origin`
header — it does nothing to protect a key that's embedded in client-side
JavaScript. Only construct `Linea` from trusted server-side code (a backend
service, a script, a CI job) — never from code that ships to an end user's
device.

`Linea`, `LineaEnvironment` and `LineaOperator` throw when
constructed in a browser. Pass `dangerouslyAllowBrowser: true` only for a
local tool or test harness that really runs there.

The separate `@linealabs/sdk/user` entry point is safe for browsers, edge
runtimes, and React Native. It never accepts an API key.

## End-user client

```ts
import { LineaUser } from "@linealabs/sdk/user"

const client = new LineaUser({
  environmentId: "8f1d6a52-3c1e-4d1b-b6a5-0d9a7f2c4e31",
  baseUrl: "https://api.getlinea.app", // local stack: "http://localhost:3000"
})

const authorization = await client.session.startAuthorization({
  redirectUri: `${location.origin}/oidc/callback`,
})
location.assign(authorization.authorizationUrl)
```

Complete the same authorization after the OIDC redirect. The SDK checks the
state, supplies the saved PKCE verifier, creates a non-extractable proof key,
and retains only an opaque DPoP-bound session.

```ts
const callback = new URL(location.href)
await client.session.completeAuthorization({
  code: callback.searchParams.get("code")!,
  state: callback.searchParams.get("state")!,
})

const workflowId = "b3a9d7f2-1c64-4e0b-9a58-7d2f4c6e1a05"
const conversation = await client.conversations.create({ workflowId })
const execution = await client.executions.start({
  workflowId,
  conversationId: conversation.id,
  input: {},
})
const latestExecution = await execution.refresh()
```

To chat instead, send a message. It starts the Workflow with the input
`{ prompt: content }`, and the reply is saved in the Conversation when that
Execution succeeds:

```ts
const message = await client.messages.create(conversationId, {
  content: "Where is my refund?",
})
if (!message.executionId) throw new Error("The message started no run")
const run = await client.executions.get(message.executionId)
if (run.current.status === "succeeded") {
  const { data: messages } = await client.messages.list(conversationId)
  console.log(messages.at(-1)?.content)
}
```

`conversations.create`, `messages.create`, `executions.start`, and
`approvalRequests.decide` send an
`Idempotency-Key` header. By default each call gets a fresh random key, and a
call whose request is lost to a network error is retried once with that same
key. To make a double click, or a retry after a lost response, a replay instead
of a second attempt, pass the same `idempotencyKey` (the option
`LineaEnvironment` accepts) every time you submit the same intent:

```ts
await client.approvalRequests.decide(
  approvalRequestId,
  { decision: "approved" },
  { idempotencyKey: `decide:${approvalRequestId}:approved` }
)
```

`session.get()` returns public metadata or `undefined`; it never returns the
opaque token or proof key. Expired, revoked, or terminally rejected sessions
are removed with their proof key. Call `session.revoke()` for explicit sign-out,
and before signing a different user in. It signs out whoever is signed in now, in
every tab, also when the page that calls it still shows an earlier user. While
one `revoke()` runs, a second one rejects with `session_unavailable`; the user is
signed out either way. It succeeds too when the API had already ended the
session.

`session.onUserChange(listener)` calls `listener` when what you loaded for the
user should go. That is when `session.revoke()` starts, without waiting for the
API, and when someone else signs in. Where nobody is signed in, the next sign-in
calls it too, so you can load again. A session that expires does not call it, nor
does the same user signing in after that. It returns a function that stops it. A call
the previous user left waiting to retry rejects with `session_expired` instead of
being sent as the new user.

The tabs of a browser share one session, so this also covers the other tabs of
your app. A sign-out or sign-in in one calls the `listener` in all of them, at
once or, where the browser has no `BroadcastChannel`, within about two seconds. A
tab that was frozen in the background hears of it when it is shown again. The
client also reads the stored session before each call. In a tab that has not
heard yet, the first call rejects with a `LineaUserSessionError` and is not sent.
The calls after it go out as the user who is signed in now, so add a `listener`
that clears the page. The hooks of `@linealabs/sdk-react` do that for you. A lost
connection signs nobody out.

Create one client per page and keep it. A client with a `listener` watches the
other tabs until the listener is stopped, and one used with the hooks of
`@linealabs/sdk-react` does so until the page closes.

### What the browser stores

In a browser the client keeps one IndexedDB database, `linea-user-sdk`, with
one record per `baseUrl` and `environmentId`, named `<baseUrl>|<environmentId>|2`:

| Store        | What it holds                                                                                                   | Removed                                                                                                    |
| ------------ | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `state`      | While sign-in is pending: `state`, `redirectUri` and the PKCE `codeVerifier`                                    | When the sign-in completes                                                                                 |
| `state`      | While signed in: `accessToken`, `dpopNonce`, `expiresAt`, `externalSubjectId`, `proofKeyId` and `publicJwk`     | When `revoke()` starts, or once the session is found expired or refused                                    |
| `state`      | After a session ended by itself: `endedKeyId`, its `proofKeyId`, so that other tabs can tell it from a sign-out | At the next sign-in or `revoke()`                                                                          |
| `proof-keys` | The private P-256 signing key of each session, as a non-extractable `CryptoKey`                                 | With its session. A sign-in over a live session, or closing the page during `revoke()`, leaves the old key |

A record without the `|2` is from an earlier version. The client does not use it,
and removes it with its key at the next sign-in or `revoke()`.

No API key, password or identity provider token is stored. The access token is
stored as is, but the API accepts it only with a proof signed by the matching
key, which cannot be exported. A script running on your page can still use both
while it runs there, so protect the page against injected scripts as you would
for any signed-in app.

### Native apps and other runtimes

Any runtime without IndexedDB (edge runtimes, Node, React Native) keeps no state
unless you pass both `storage` and `proofKeys`; without them the client can be
constructed, but calls that need state fail with an error.

- `storage` is an async `getItem`, `setItem` and `removeItem`. It receives the
  `state` record above as one JSON string that includes the access token, so
  back it with the platform's secure storage. It is read before each call, so
  `getItem` must return the latest value, and `setItem` and `removeItem` must
  reject when they fail. A failure you hide looks like a user who signed out.
- `proofKeys` creates, signs with and removes the signing keys. It returns only
  an opaque key id and the public JWK; private key material must remain in the
  platform key store.

Whatever you inject holds one End User's session, so create one client per user
rather than sharing a module-level client between users. `fetch` and `crypto`
can also be injected when they are not available on `globalThis`.

### Refreshing a session

A session is short-lived. `session.refresh()` swaps it for a new one on the same
proof key, so a user who stays active is not sent back through sign-in:

```ts
const session = await client.session.get()
if (session && Date.parse(session.expiresAt) - Date.now() < 60_000) {
  await client.session.refresh()
}
```

The new token, nonce, and expiry replace the old ones in a single storage
write, and callers that overlap share one request, also in other tabs where the
browser has Web Locks. The API ends the whole session when it receives a token
that was already replaced, so other calls wait while a refresh runs, and a
refresh first waits up to 5 seconds for the calls already sent. A call that has
waited 15 seconds rejects with `LineaUserNetworkError` and is not sent. A refresh
fails the same way after 30 seconds, which includes its wait for other tabs, so
they give up together. Without Web Locks only the calls of the same client wait
for each other.

Refresh only works while the current session is still
valid; an expired session cannot be refreshed. The API also limits how long one
sign-in can be extended. When it refuses a refresh
(the session was revoked, was already replaced, or has reached that limit), the
SDK removes the session and rejects with a `LineaUserSessionError` whose `code`
is `session_expired`; its `cause` is the API error. Send the user back through
sign-in. A refresh is never retried: a dropped connection rejects with
`LineaUserNetworkError` and keeps the session. If the API had already replaced
the token, the next call is refused and the user signs in again. The same happens
when the page is closed or reloaded before the answer arrives.
`@linealabs/sdk-react` calls `session.refresh()` for you, see its README.

`events.stream()` uses authenticated streaming fetch, resumes with
`Last-Event-ID`, and emits `{ kind: "reconciled" }` after an expired cursor.
Replace the relevant local approval snapshot with that authoritative list
before processing later events. Event notifications are hints and must not be
treated as authoritative resource state.

## Installation

Install from npm as shown at the top of this page. To use the copy in this
repository from another package in the same pnpm workspace instead:

```json
{
  "dependencies": {
    "@linealabs/sdk": "workspace:*"
  }
}
```

## Getting an API key

Create one from your workspace's dashboard: **Settings → API Keys**. This
requires an admin session — API keys can't be created using another API key
(so a leaked key can't mint further keys for itself). The raw key is shown
once, at creation time — store it somewhere safe.

Every key is minted with an explicit list of scopes and a lifetime of 1–365
days (`POST /v1/api-keys` with `{ name, scopes, expiresInDays }`). Grant only
what the integration calls: `workflows:read`/`workflows:write` for
`linea.workflows`, `executions:start` for `executions.start`, `executions:read`
for `linea.executions`, `signals:read`/`signals:write` for signals. `connections:admin` lets a key list shared Connections and
their authorities and grant End User access through `LineaOperator`; add
`audit:read` for `operator.auditEvents`. A key also stops working when the admin who minted it leaves the
workspace or loses the admin role.

## Quickstart

```ts
import { Linea } from "@linealabs/sdk"

const linea = new Linea({
  apiKey: process.env.LINEA_API_KEY!,
  baseUrl: "https://api.getlinea.app", // local stack: "http://localhost:3000"
})
```

Methods are grouped by resource: `linea.workflows`, `linea.executions`,
`linea.signals`, `linea.regressions` and `linea.auditEvents`. Every client
follows the same shape, so the same operation has the same name on each:
`executions.start`, `executions.get`, `conversations.create`, `auditEvents.list`.
Method names come from one verb list: `create`, `get`, `list`, `update`,
`replace`, `archive`, `start`, `wait`, `cancel`, `provision`, `decide`,
`resolve`, `revoke` and `count`, plus `grant`, `assign`, `launch`, `open`,
`stream`, `complete` and `run` where nothing in that list fits.

### Create a Workflow

```ts
const workflow = await linea.workflows.create({
  applicationId: "6e2c9b41-8a3d-4f17-b0c5-1d9e7a4f2b68",
  name: "Support triage",
  slug: "support-triage",
  graph: {
    version: 1,
    trigger: { type: "api" },
    entryNodeId: "start",
    nodes: [
      { id: "start", type: "start" },
      { id: "end", type: "end" },
    ],
    edges: [{ from: "start", to: "end" }],
  },
})

await linea.workflows.update(workflow.id, { description: "Routes tickets" })
await linea.workflows.replaceDraft(workflow.id, nextGraph)
const version = await linea.workflows.createVersion(workflow.id, {
  graph: nextGraph,
  message: "Add the triage agent",
})
```

Publishing a version and binding it to an Environment are dashboard-only.
Both require a signed-in workspace admin, not an API key.

An `ai` step is a node with a `model` and a `prompt`. Write
`satisfies AiWorkflowNode` on it to have TypeScript check its `config`; without
it, `config` accepts any object:

```ts
import type { AiWorkflowNode, WorkflowGraph } from "@linealabs/sdk"

const triage: WorkflowGraph = {
  version: 1,
  trigger: { type: "api" },
  entryNodeId: "start",
  nodes: [
    { id: "start", type: "start" },
    {
      id: "triage",
      type: "ai",
      config: {
        model: "claude-sonnet-5",
        prompt: "Say which team should handle this ticket.",
      },
    } satisfies AiWorkflowNode,
    { id: "end", type: "end" },
  ],
  edges: [
    { from: "start", to: "triage" },
    { from: "triage", to: "end" },
  ],
}
await linea.workflows.createVersion(workflow.id, { graph: triage })
```

`replaceDraft` replaces whatever draft is stored, including one a teammate is
editing in the builder. To be refused instead, send the `draftUpdatedAt` your
graph is based on (`null` if the Workflow had no draft):

```ts
const current = await linea.workflows.get(workflow.id)
try {
  await linea.workflows.replaceDraft(current.id, nextGraph, {
    expectedDraftUpdatedAt: current.draftUpdatedAt,
  })
} catch (error) {
  if (!(error instanceof LineaApiError) || error.status !== 409) throw error
  // Saved by someone else since the read: read it again before deciding.
}
```

### Run a Workflow and wait for the result

```ts
const execution = await linea.executions.start(workflow.id, {
  input: { ticketId: "T-123" },
})
const { execution: finished, steps } = await linea.executions.wait(execution.id)
console.log(finished.status, steps.length)
```

`executions.start` starts the version bound to the dev Environment. `wait` polls every
second until the execution succeeds, fails or is cancelled, and throws
`LineaTimeoutError` after five minutes; both are set with
`{ intervalMs, timeoutMs }`.

Pass `idempotencyKey` in the options argument of `executions.start` to send an
`Idempotency-Key` header. The client
does not retry, so reuse the key yourself when repeating a run whose response
was lost: a repeated key returns the first run. Responses from `workflows`,
`executions` and `signals` are checked against their schemas; one that does not
match throws `LineaProtocolError`.

### Run in production

Production starts use an Environment key from the Environment's
**Backend keys** tab, and the Workflow binding must allow backend starts.

Every start names an External Subject, Linea's record of one of your users.
Provision it first with the subject your identity provider issues for that user;
provisioning the same subject again returns the same record. The Environment,
Workflow and External Subject ids are UUIDs.

```ts
import { LineaEnvironment, environmentKey } from "@linealabs/sdk"

const production = new LineaEnvironment({
  environmentId: "8f1d6a52-3c1e-4d1b-b6a5-0d9a7f2c4e31",
  environmentKey: environmentKey(process.env.LINEA_ENVIRONMENT_KEY!),
  baseUrl: "https://api.getlinea.app",
})
const subject = await production.subjects.provision({
  issuerSubject: "user_123", // the user's subject at your identity provider
})
const started = await production.executions.start({
  workflowId: "b3a9d7f2-1c64-4e0b-9a58-7d2f4c6e1a05",
  externalSubjectId: subject.id,
  input: { ticketId: "T-123" },
})
const result = await production.executions.wait(started.id)
console.log(result.status, result.output)
```

### Hold a conversation

A run in a Conversation whose input has a text `prompt` is one turn of a chat.
The prompt is saved as a `user` Message. The Workflow's AI steps answer it with
the earlier turns as history, and the reply is saved as an `assistant` Message
when the run succeeds:

```ts
const workflowId = "b3a9d7f2-1c64-4e0b-9a58-7d2f4c6e1a05"
const conversation = await production.conversations.create({
  workflowId,
  externalSubjectId: subject.id,
})
for (const prompt of ["Where is my refund?", "When will it arrive?"]) {
  const turn = await production.executions.start({
    workflowId,
    externalSubjectId: subject.id,
    conversationId: conversation.id,
    input: { prompt },
  })
  const { status } = await production.executions.wait(turn.id)
  if (status !== "succeeded") throw new Error(`The turn ended as ${status}`)
}

const { data: messages } = await production.messages.list(conversation.id)
for (const { role, content } of messages) console.log(`${role}: ${content}`)
```

Wait for each turn to finish before you start the next. A run sees only the
earlier turns that already have a reply.

`messages.list` returns the newest Messages, oldest first within the page. Pass
`nextCursor` as `cursor` for the page before. Its key needs the
`conversations:read` scope. To show only the reply to one turn, find the Message
whose `role` is `assistant` and whose `executionId` is that run's id.

### Start an Agent

An Agent and a Workflow are different things and start differently. A Workflow
starts with `executions.start`. A deployed Agent starts with `agents.start` on
`LineaEnvironment`, which needs an Environment key. A workspace API key cannot
start an Agent, so `Linea` has no `agents`.

```ts
type ReviewInput = { repository: string }

const started = await production.agents.start<ReviewInput>(
  "5f0c8c4e-8b1a-4f3b-9d55-2a6c1c0e7a10", // the Agent ID
  { externalSubjectId: subject.id, input: { repository: "acme/demo" } }
)
```

The type argument is the shape of the Agent's input contract, written by you: the
SDK cannot read the contract. A missing or mistyped field then fails to compile.
Without the type argument `input` is a `Record<string, unknown>`. The API checks
the input against the contract either way.

`agents.run` starts the Agent and waits for it to finish:

```ts
const finished = await production.agents.run<ReviewInput>(agentId, {
  externalSubjectId: subject.id,
  input: { repository: "acme/demo" },
})
if (finished.status === "succeeded") console.log(finished.output)
```

It returns a failed or cancelled Execution without throwing, so check `status`.
A paused Execution keeps waiting. `timeoutMs` (default five minutes) covers the
start and the wait, `signal` stops both, and neither cancels the Execution. A
`LineaTimeoutError` carries the `executionId` to pass to `executions.wait`.

Both use the route behind `executions.start`, and passing it an `agentId` still
works.

### Start once per intent

A start with no `idempotencyKey` gets a random one. That covers the retries
inside one call and nothing else: a process that restarts, or an agent that runs
the same step again, sends a new key and starts a second run. When something must
happen once, build the key from what it is for and pass the same one every time:

```ts
const pullRequest = { id: 481, repository: "acme/demo" }

await production.agents.start<{ repository: string }>(
  "5f0c8c4e-8b1a-4f3b-9d55-2a6c1c0e7a10",
  {
    externalSubjectId: subject.id,
    input: { repository: pullRequest.repository },
  },
  { idempotencyKey: `review:${pullRequest.id}` }
)
```

A repeated key returns the first run. The same key with a different input rejects
with `idempotency_conflict`. Keys are remembered per Environment key, so a retry
sent with another one, after a rotation for example, is a new request. A key is up
to 255 printable ASCII characters without spaces. `executions.start` takes the
same option.

### Why a run failed

A failed Execution from `LineaEnvironment` or the End-User client has an
`error` with a stable `code` and a fixed `message`. Branch on the code. A later
release can add codes, so check it with `isExecutionErrorCode` and treat one you
do not know as `execution_failed`.

```ts
import { isExecutionErrorCode } from "@linealabs/sdk"

const finished = await production.executions.wait(started.id)
if (finished.error) {
  const code = isExecutionErrorCode(finished.error.code)
    ? finished.error.code
    : "execution_failed"
  console.error(code, finished.error.failedStep?.id)
}
```

| Code                                  | Meaning                                                      | What to do                             |
| ------------------------------------- | ------------------------------------------------------------ | -------------------------------------- |
| `approval_rejected`                   | A person rejected an action and the run stopped              | Do not retry                           |
| `approval_timed_out`                  | Nobody decided in time and the run stopped                   | Start a new run                        |
| `connection_required`                 | No usable Connection: none, more than one, or access removed | Ask the user to connect one account    |
| `connection_reauthorization_required` | The Connection needs a new sign-in                           | Ask the user to reconnect              |
| `connection_scope_insufficient`       | The Connection lacks a permission                            | Ask for the scope                      |
| `action_failed`                       | An outside call was refused or failed                        | Fix the cause, then retry              |
| `action_outcome_unknown`              | A write may or may not have happened                         | Check the other system before retrying |
| `model_failed`                        | The model call failed or its answer was unusable             | Retry later                            |
| `limit_exceeded`                      | A token, time, turn or daily allowance limit                 | Reduce the work or wait                |
| `configuration_invalid`               | A model key or secret is missing or not allowed              | Fix the setup                          |
| `output_invalid`                      | The Agent's result does not match its contract               | Fix the Agent or contract              |
| `authority_revoked`                   | The Environment, End User or deployment was turned off       | Do not retry                           |
| `step_failed`                         | Another step error                                           | Open the run in Linea                  |
| `internal_error`                      | A fault in Linea                                             | Contact support with the run ID        |
| `execution_failed`                    | No code was recorded                                         | Open the run in Linea                  |

A retry is a new run, which repeats any write the failed run already made.

`approval` is the pending Approval Request of the run, or else the newest one,
with its `status`, `outcome` and `reason`. A rejection does not always fail a
run: an Approval step carries on with `approved: false`, so read
`approval.outcome` as well as `status`.

| Field     | Values today                      |
| --------- | --------------------------------- |
| `status`  | `pending`, `decided`, `cancelled` |
| `outcome` | `approved`, `rejected`, or `null` |
| `reason`  | `human`, `timeout`, or `null`     |

A later release can add values, so treat only `outcome === "approved"` as
approved.

`error.failedStep` and `approval` are sent to an Environment key. An End User gets
only the `code` and `message`. Runs listed with a workspace key
(`linea.executions`) report the step's own message instead of a code.

### Hand an approval to a person

While an Approval Request is pending, `approval.reviewUrl` links to a page in
Linea where it is decided, and `approval.expiresAt` is when it expires, or
`null` if it never does. Send the link to the person who should decide. The
`approval_request.created` [webhook](#webhooks) carries the same `reviewUrl`, so
you do not have to poll for it.

```ts
const { approval } = await production.executions.get(started.id)
if (approval?.status === "pending" && approval.reviewUrl) {
  await sendToApprover(approval.reviewUrl, approval.expiresAt)
}
```

Who signs in on that page depends on who decides the request:

- A member of your Linea workspace decides those of an Approval step, and of an
  AI step's write and MCP tools. They sign in to Linea.
- The End User, or an assigned reviewer of a shared Connection, decides a
  connector write. They sign in with your identity provider and need no Linea
  account.

The link grants nothing by itself, and your key cannot decide with it. Linea asks
whoever opens it to sign in and checks that they may decide the request, so
forwarding the link gives nobody a right they did not have. Treat the URL as
opaque.

#### Turn on links for connector writes

A connector write has a `reviewUrl` only when its Environment allows the address
of your Linea dashboard, such as `https://linea.example.com`:

1. Add the address to the Environment's allowed browser origins and allowed
   redirect origins.
2. At your identity provider, register
   `https://linea.example.com/review/callback` as a redirect URI of the
   Environment's client.

Without a link, or alongside it, you can show the request to the End User with
[`LineaUser`](#end-user-client).

A connector write request expires after 15 minutes unless you give the
Environment longer, up to 24 hours. The action runs as it was shown, so with a
longer window an email or a new issue approved hours later is sent as it was
written.

### List executions with cursor pagination

Executions come newest first unless you pass `sort` (`workflow`, `status`,
`trigger`, `duration`, `cost` or `when`, each `.asc` or `.desc`). A cursor is
only valid with the sort that issued it. Duration, cost and status move while
runs are active: when a page reports `changed`, start again from the first page
if you need every run exactly once.

```ts
const query = { status: "failed", sort: "cost.desc" } as const
let page = await linea.executions.list(query)
while (page.nextCursor) {
  page = await linea.executions.list({ ...query, cursor: page.nextCursor })
}
```

### List and resolve signals

```ts
const signals = await linea.signals.list({
  workflowId: "b3a9d7f2-1c64-4e0b-9a58-7d2f4c6e1a05",
})
const detail = await linea.signals.get(signals[0]!.id)
await linea.signals.resolve(detail.id)
```

## Operator client

`LineaOperator` administers the shared Connections of one Environment with a
workspace API key that has the `connections:admin` scope. Import it from
`@linealabs/sdk/server`; it refuses to be constructed in a browser, and it
rejects an Environment key (`lin_env_...`).

```ts
import { LineaOperator } from "@linealabs/sdk/server"

const operator = new LineaOperator({
  environmentId: "8f1d6a52-3c1e-4d1b-b6a5-0d9a7f2c4e31",
  apiKey: process.env.LINEA_API_KEY!,
  baseUrl: "https://api.getlinea.app",
})
const connections = await operator.connections.list()
const authorities = await operator.connections.getAuthorities(
  "3b9f5c2e-6d1a-4e57-8c0b-2f7a9d4e1b63"
)
await operator.connections.grantAccess(
  "3b9f5c2e-6d1a-4e57-8c0b-2f7a9d4e1b63",
  "c4a1e0f2-7b3d-4a8e-9f56-1d2e3c4b5a69"
)
```

Three Connection operations take a key: `connections.list`,
`connections.getAuthorities` and `connections.grantAccess`.
`auditEvents.list` also takes a key, with the `audit:read` scope.

The SDK never holds a dashboard session cookie. Creating a Connection from a
GitHub installation, revoking access, assigning or removing reviewers and
revoking a shared Connection need an admin session, so they are
dashboard-only and the SDK has no method for them.

## Error handling

The SDK's request, wait and session errors extend `LineaError`, so one
`instanceof LineaError` check handles both server and End-User clients. The
base exposes `code` (a string), `status` (an HTTP status number, or the last
known execution status for `LineaTimeoutError`) and `endpoint` (a string).
Metadata that does not apply or is unknown reads as `undefined`.
Invalid arguments, configuration mistakes and caller-supplied abort reasons are
not wrapped.
When a request is refused with `validation_failed`, `issues` on
`LineaApiError` and `LineaUserApiError` lists each field at fault as
`{ path, message }`. It is `undefined` when the API does not name them.

Workspace and Environment calls throw one of four error types — never a raw
`fetch` error:

- `LineaApiError` — a non-2xx status, or (on `Linea` workspace helpers) a
  2xx body that is empty or not JSON
- `LineaNetworkError` — `fetch` failed, or the response body could not be
  read. The server may already have answered.
- `LineaProtocolError` — a response did not match the protocol, from
  `ServerTransport` (Environment, Connection-admin, `linea.regressions`,
  `linea.auditEvents`) or from `linea.workflows`, `executions` and `signals`.
  The message names the first invalid field where available, without its value.
- `LineaTimeoutError` — `executions.wait` hit its deadline

```ts
import {
  LineaApiError,
  LineaNetworkError,
  LineaProtocolError,
  LineaTimeoutError,
} from "@linealabs/sdk"

try {
  await linea.executions.get("00000000-0000-4000-8000-000000000000")
} catch (error) {
  if (error instanceof LineaApiError) {
    // The server responded, but with an error status.
    console.error(error.status, error.code, error.message)
    // error.body is the best-effort parsed response body. Treat it as `unknown`: a proxy in front of the API can answer with anything.
  } else if (error instanceof LineaNetworkError) {
    // fetch failed, or the body could not be read after a response.
    console.error(error.message, error.cause)
  } else if (error instanceof LineaProtocolError) {
    console.error(error.message, error.cause)
  } else if (error instanceof LineaTimeoutError) {
    console.error(error.executionId, error.status)
  } else {
    throw error
  }
}
```

The End-User client (`@linealabs/sdk/user`) throws a parallel set:
`LineaUserApiError`, `LineaUserNetworkError`, `LineaUserProtocolError`, and
`LineaUserSessionError`. Those classes are exported from `@linealabs/sdk/user`,
not from `@linealabs/sdk`, and they are not subclasses of the workspace errors,
so `error instanceof LineaApiError` does not match them. Catch `LineaError`
(exported from both entry points) to handle either set; `instanceof` fails if
the app has two copies of the package.

`LineaApiError.code` is the one the API sent. When the answer is not the API's
own, as from a proxy, `code` is `undefined` and `message` is the HTTP status
text, so decide on `status`.

`LineaUserSessionError.code` can be `session_unavailable`, which is local to
the SDK and is not a public API error code. If a refresh was refused, its HTTP
status and endpoint are also available on the session error.

## Cancellation and deadlines

Every client method takes optional `{ signal, timeoutMs }` as its last
argument (an options bag, next to `idempotencyKey` where a method has one):

```ts
const controller = new AbortController()
const execution = await env.executions.get(id, {
  signal: controller.signal,
  timeoutMs: 10_000,
})
```

- `signal` aborts the request in flight and stops any retry that has not
  started. The call rejects with the signal's own reason, an `AbortError` by
  default, exactly as `fetch` does.
- `timeoutMs` is one deadline for the whole call: every attempt and every wait
  between attempts counts against it. When it passes, the request in flight is
  aborted and the call rejects with `LineaNetworkError` (or
  `LineaUserNetworkError`) whose `cause.name` is `TimeoutError`.
- Neither has a default, so a call that sets neither behaves as it did before.
- `executions.wait` also accepts `signal`. When the wait
  times out or is aborted, the status read still in flight is aborted too.

## Webhooks

Linea sends a `POST` to your endpoint for these events: `execution.completed`,
`execution.failed`, `execution.cancelled`, `approval_request.created`,
`approval_request.decided`,
`approval_request.cancelled`, `action_intent.executed`, `action_intent.failed`
and `connection.revoked`.

### Register an endpoint and get its secret

Call `POST /v1/environments/{environmentId}/webhooks` with
`{ "url": "https://example.com/webhooks/linea" }`. The response holds the
signing `secret`, which is shown only then. The URL must be public HTTPS. An
Environment takes up to 10 endpoints and a workspace up to 100.

The call needs a signed-in workspace admin who confirmed their identity in the
last two hours. API keys are refused, and the dashboard has no form for it yet.

`POST /v1/environments/{environmentId}/webhooks/{webhookId}/rotate` returns a
new secret. Deliveries already queued stay signed with the old one for 24 hours,
so accept both for that long with
`previousSecret: { secret, expiresAt }`. You cannot rotate again until then.

### Verify a request

```ts
import { verifyWebhookRequest } from "@linealabs/sdk/webhooks"

export async function POST(request: Request): Promise<Response> {
  const webhook = await verifyWebhookRequest(request, {
    secret: process.env.LINEA_WEBHOOK_SECRET!,
  })
  if (!webhook.valid) return new Response(null, { status: 400 })
  if (webhook.envelope?.type === "execution.completed") {
    console.log(webhook.envelope.data.executionId)
  }
  return new Response(null, { status: 204 })
}
```

Without a standard `Request`, pass the headers and the raw body. In Express,
read the body with `express.raw({ type: "application/json" })`, then:

```ts
const webhook = await verifyWebhookRequest(
  { headers: req.headers, body: req.body },
  { secret: process.env.LINEA_WEBHOOK_SECRET! }
)
```

A body that was parsed and serialised again no longer matches the signature.
`WebhookEnvelope` and `EventType` are exported from the same entry point, to
type your own handlers.

### Handle events by type

`routeWebhookEvent` calls the handler for a verified event's type, and types each
handler's `data` for you:

```ts
import {
  routeWebhookEvent,
  verifyWebhookRequest,
} from "@linealabs/sdk/webhooks"

export async function POST(request: Request): Promise<Response> {
  const webhook = await verifyWebhookRequest(request, {
    secret: process.env.LINEA_WEBHOOK_SECRET!,
  })
  if (!webhook.valid) return new Response(null, { status: 400 })
  await routeWebhookEvent(webhook.envelope, {
    "approval_request.created": ({ data }) =>
      console.log(data.approvalRequestId, data.reviewUrl),
    "execution.failed": ({ data }) => console.log(data.executionId),
  })
  return new Response(null, { status: 204 })
}
```

An event with no handler does nothing, and so does a type this version of the SDK
does not know. What a handler throws is thrown on, so the request fails and Linea
retries it. [`examples/webhooks`](https://github.com/linea-org/linea/tree/main/examples/webhooks)
is a server you can run.

### Headers

| Header              | Value                                                                           |
| ------------------- | ------------------------------------------------------------------------------- |
| `x-linea-event-id`  | Id of the event, the same on every retry and redelivery                         |
| `x-linea-timestamp` | When this attempt was signed, Unix time in **seconds**                          |
| `x-linea-signature` | `v1=` and the hex HMAC-SHA256 of `{timestamp}.{eventId}.{body}` with the secret |

The verifier refuses a timestamp more than 300 seconds from your clock.

### Retries

- Answer with any `2xx` within 10 seconds. Do slow work after answering.
- A `408`, `425`, `429` or `5xx`, a timeout or a network error is retried, for
  8 attempts in all. The waits are about 15 seconds, 1, 4, 16 and 64 minutes,
  then 4 and 17 hours, so about a day.
- Any other status fails the delivery at once, as does a redirect to another
  origin.
- The same event can arrive more than once, and events can arrive out of order.
  Skip an event id you have already handled.
- Deliveries are kept for 30 days. An admin can send one again from the
  Environment's **Webhook deliveries** section.

### Test your handler

`signTestWebhook` signs an event the way Linea does:

```ts
import { signTestWebhook } from "@linealabs/sdk/webhooks"

const { headers, body } = signTestWebhook({
  secret: process.env.LINEA_WEBHOOK_SECRET!,
  event: {
    id: crypto.randomUUID(),
    type: "execution.completed",
    version: 1,
    createdAt: new Date().toISOString(),
    environmentId: crypto.randomUUID(),
    data: { executionId: crypto.randomUUID(), status: "succeeded" },
  },
})
const response = await POST(
  new Request("http://localhost/webhooks", { method: "POST", headers, body })
)
```

## Newer API versions

The API can add fields and event types at any time. Every client ignores fields it
does not know, `events.stream` skips event types it does not know, and
`verifyWebhook` accepts them with a null `envelope`:

```ts
const webhook = verifyWebhook(input)
if (!webhook.valid) return new Response(null, { status: 400 })
if (webhook.envelope) await handle(webhook.envelope)
return new Response(null, { status: 204 })
```

`webhookDeliveries.list` uses the same rule. It returns
`ReceivedWebhookDelivery` (`envelope` may be null), not protocol
`WebhookDelivery`, whose envelope is always present.

## Testing without a server

`createFakeEnvironment` returns a real `LineaEnvironment` whose requests are
answered in memory, so a test needs no server, network or key:

```ts
import { createFakeEnvironment } from "@linealabs/sdk/testing"

const fake = createFakeEnvironment({
  outcome: () => ({ status: "succeeded", output: "hello" }),
})
const subject = await fake.environment.subjects.provision({
  issuerSubject: "user_1",
})
const run = await fake.environment.executions.start({
  workflowId: crypto.randomUUID(),
  externalSubjectId: subject.id,
  input: {},
})
const finished = await fake.environment.executions.wait(run.id) // output: "hello"
```

Hand `fake.environment` to the code under test. If that code builds its own
client, give it `fetch: fake.fetch` and `environmentId: fake.environmentId`;
every server client takes a `fetch` option.

Return `{ status: "paused" }` from `outcome` to test an approval, then call
`fake.approve(run.id)` or `fake.reject(run.id)`. Approval succeeds the run and
rejection fails it with `error.code` `approval_rejected`. `fake.webhookEvents` lists the events a webhook endpoint
would have received, in order, and `fake.webhookRequests` holds the same events
signed with `fake.webhookSecret`, ready for your
[webhook handler](#webhooks). Set `webhookSecret` to use your own.

The fake covers `LineaEnvironment` only. It applies the API's schemas, so ids
must be UUIDs and a subject must be provisioned before it starts a run, but it
accepts any Workflow or Agent id and checks no key, binding or rate limit.
A run with a `conversationId` and an `input.prompt` saves that prompt as a Message,
and its `output` as the reply when the output is a string.
Audit events and webhook deliveries are always empty.

## A note on `costMicros`

`WorkspaceExecution.costMicros` and `WorkspaceExecutionStep.costMicros` are Postgres `bigint`
columns that arrive over JSON as **decimal strings**, not numbers (JSON has
no native 64-bit integer type). Convert before doing arithmetic:

```ts
const dollars = Number(BigInt(execution.costMicros)) / 1_000_000
```

## Current limitations

- `Linea` helpers that use the workspace request path (`workflows`,
  `executions`, `signals`, including `executions.start`) do not retry.
  Retrying a non-idempotent start risks a duplicate execution, so that is
  left to the caller. `ServerTransport` (Environment and Connection-admin
  clients, plus `linea.regressions` and `linea.auditEvents`) retries GET
  requests and calls that send an idempotency key, up to three total
  attempts, on 429, 502, 503, and 504 and on network errors. `Retry-After` is
  honored; otherwise each wait is a random 50% to 100% of 100 ms doubling per
  attempt, capped at 30 s. The End-User client (`@linealabs/sdk/user`) retries
  the same way for GETs and for writes that carry its generated idempotency
  key, and never retries a write without one.
- `executions.listForWorkflow` is capped at 50 rows server-side with no
  pagination — there's currently no way to read more than that for a single
  workflow.
- `executions.list`' `total` field is informational only (e.g. for display);
  use `hasMore` to decide whether to keep paginating.
- Replaying a step of a run is a dashboard action. It needs a signed-in admin and
  is never open to a workspace API key, so the SDK has no method for it.
- The root and server entry points are intentionally server-only. Browser,
  edge, and native callers use `@linealabs/sdk/user`.
