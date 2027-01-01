# `@linealabs/sdk-react`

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
npm install @linealabs/sdk-react @linealabs/sdk react
```

React 18.3 or 19. Ships ESM and CommonJS with types.

`@linealabs/sdk-react` provides headless React hooks and optional presentation for Linea end-user sessions.

## Server Components

The published entry points (`@linealabs/sdk-react` and `@linealabs/sdk-react/copilotkit`) start with a `"use client"` directive, so a Next.js App Router Server Component can import `LineaUserProvider`, the hooks, `ApprovalRequestCard`, and `CopilotKitApprovalAction` directly. They still run only in the browser: the provider takes a `LineaUser`, which needs Web Crypto and browser storage, so create the client inside a Client Component and keep the session there. Server Components cannot call the hooks themselves; render a Client Component that does.

```tsx
// app/linea-providers.tsx
"use client"

import { LineaUser } from "@linealabs/sdk/user"
import { LineaUserProvider } from "@linealabs/sdk-react"
import { useState, type ReactNode } from "react"

export function LineaProviders({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new LineaUser({
        environmentId: "8f1d6a52-3c1e-4d1b-b6a5-0d9a7f2c4e31",
        baseUrl: "https://api.getlinea.app", // local stack: "http://localhost:3000"
      })
  )
  return <LineaUserProvider client={client}>{children}</LineaUserProvider>
}
```

## Live updates and decisions

`useApprovalRequests` follows the End-User event stream and polls every 15 seconds. When the stream fails or the session has none to spare, the poll keeps the list current and each successful poll tries the stream again. At the stream limit `connection` stays `ready`; any other failure is reported once.

`useExecution` loads the execution, then follows `execution.completed`, `execution.failed` and `execution.cancelled` events for it and reloads when one arrives, and stops following once the execution has finished. A paused execution is still followed. The API has no event for `running` or `paused`, so `useExecution` also polls: every 2 seconds, then 4, 8 and 16 while the execution reads the same, and every 2 seconds again after a change or one of its approval events. When the session has no event stream to spare, it only polls.

When a decision fails, `ApprovalRequestCard` shows "Decision failed" with the reason and keeps its controls, so the user can try again. The `error` prop is for a request that could not be loaded and removes them.

### What `useConversation` follows

It loads the Conversation and all its Messages once, and adds the ones you send
with its `sendMessage`. It does not follow anything else: the API has no event for
a new Message, so a Message written by a run, another tab or another device
appears only after `refresh()`.

A Message you send starts its reply. `sendMessage` returns it with the
`executionId` of that run, which `useExecution` can follow; call `refresh()` when
the run succeeds to load the reply.

Call `refresh()` when you have another reason to think something changed, such as
when the user returns to the page. To poll, call it on your own interval, and know what
each call costs: it reads the Conversation and every page of Messages, 100 to a
page, and sets `isLoading` while it does.

```tsx
import { useConversation } from "@linealabs/sdk-react"
import { useEffect } from "react"

function useConversationRefreshOnFocus(conversationId: string) {
  const conversation = useConversation(conversationId)
  const { refresh } = conversation
  useEffect(() => {
    const onFocus = () => void refresh()
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [refresh])
  return conversation
}
```

`useDecision` sends one idempotency key per approval request and outcome while a call is in flight, so a double click replays the first call instead of failing with `approval_request_already_decided`. The key is released when the call settles. Unmounting the component aborts the calls in flight, which then reject with an `AbortError`. An abort does not undo a decision the API already received, and one aborted before it was sent is not made, so keep `useDecision` mounted in a component that outlives the call.

## Session refresh and signing in again

`useApprovalRequests` and `useDecision` refresh the signed-in session in the last minute before it expires, once, using `session.refresh()` from `@linealabs/sdk/user`. They do nothing when nobody is signed in, try each session once, and stop when the component unmounts. A user who signs in after the hook mounted is picked up on the feed's next poll or reconnect, which also opens the event stream again, or on the next `decide`. Hooks that mount together share one request.

When the API refuses a refresh, the session has ended: the hook reports a `LineaUserSessionError` with `code` `session_expired` in its `error` (and `useApprovalRequests` moves `connection` to `error`). Ask the user to sign in again. A session that has already expired is not refreshed, and the next call fails with the same error.

When the user signs out with `session.revoke()`, every hook drops what it loaded at once, closes its event stream and ignores calls still in flight. It does the same when a different user signs in on the same `LineaUser`, and then loads again. A session that expires is not a sign-out: the hooks keep their data, and the same user signing in again carries on with it. Call `session.revoke()` from your own sign-out, also when the session may have expired.

## CopilotKit adapter

Install CopilotKit and Zod alongside the React SDK, then mount the adapter inside the existing CopilotKit and Linea providers:

```tsx
import { CopilotKit } from "@copilotkit/react-core/v2"
import { LineaUserProvider } from "@linealabs/sdk-react"
import { CopilotKitApprovalAction } from "@linealabs/sdk-react/copilotkit"

function App() {
  return (
    <CopilotKit runtimeUrl="/api/copilotkit">
      <LineaUserProvider client={lineaUser}>
        <CopilotKitApprovalAction />
        <ExistingCopilotApplication />
      </LineaUserProvider>
    </CopilotKit>
  )
}
```

The CopilotKit agent or backend emits a `linea_approval_request` tool call with an `approvalRequestId` parameter. The adapter renders the matching request from `useApprovalRequests` and submits approve or reject responses through `useDecision`. CopilotKit does not become the source of request, connection, or Decision state.

Pass `conversationId` to scope requests to one conversation. Pass `render` to replace the default card; its presentation covers `pending`, `approved`, `rejected`, `timeout-decided`, `cancelled`, `reconnecting`, and `error`, and provides `approve` and `reject` callbacks backed by the same Decision operation. After a failed decision the `state` stays `pending` and actionable, with the `label` "Decision failed" and the cause in `error`.
