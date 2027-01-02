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

`@linealabs/sdk-react` provides headless React hooks for Linea end-user sessions, and [designed components](#designed-components) you can use as they are, restyle or take apart.

## Server Components

The published entry points (`@linealabs/sdk-react`, `@linealabs/sdk-react/ui` and `@linealabs/sdk-react/copilotkit`) start with a `"use client"` directive, so a Next.js App Router Server Component can import `LineaUserProvider`, the hooks, `ApprovalRequestCard`, and `CopilotKitApprovalAction` directly. They still run only in the browser: the provider takes a `LineaUser`, which needs Web Crypto and browser storage, so create the client inside a Client Component and keep the session there. Server Components cannot call the hooks themselves; render a Client Component that does.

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

## Designed components

Import the components from `/ui` and the stylesheet once, inside your `LineaUserProvider`:

```tsx
import { ApprovalQueue } from "@linealabs/sdk-react/ui"
import "@linealabs/sdk-react/styles.css"

export function Inbox() {
  return <ApprovalQueue />
}
```

| Component          | Shows                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `ApprovalCard`     | One Approval Request, from pending to its outcome, with a retry when an answer is not sent  |
| `ApprovalQueue`    | Every pending request, one open at a time, and those answered while it is on the page       |
| `ConversationView` | A Conversation and its message box. A pending approval sits on the box until it is answered |
| `RunStatus`        | One line for a run: its status, its time and why it failed                                  |

`ApprovalCard` and its `useApprovalCard` hook are the ones to start with. `ApprovalRequestCard`, in the main entry, is the older card with plain markup, no stylesheet, and a `render` function to draw your own. Keep it where you use it; it works as before.

They show what the API has and no more. It lists pending requests only, so `ApprovalQueue` cannot show older answers. It has no steps or title for a run, so `RunStatus` takes a `title` from you. It does not stream replies, so `ConversationView` shows each one when its run is done. `ConversationView` fills its container, so give that a height.

Nobody should approve a request they have not read, so a request never takes the place of another by itself. `ConversationView` keeps the one that was answered, cancelled or ran out of time on the message box, and **Show next** goes on. `ApprovalQueue` opens the first request once, and after that only what the user opens. A mouse or touch press counts once the buttons have been in the same place on the screen for a second. Until then, just after a card appears or moves, they look disabled and have `aria-disabled="true"`. A press on an overlay that covers them starts the second again, so that a double click which closes it does not reach them. An overlay that goes by itself does not, so leave it until the user closes it. Scrolling by the user does not count as moving. A card that never stops moving takes only keyboard presses. A press of the keyboard always counts, and so does one of a screen reader that sends it without a pointer; we have not tested screen readers on phones, which may send a touch. If you draw your own with `useApprovalCard`, take the same care.

Nobody should approve what they cannot see either. While part of a waiting request is out of view, its title stays at the top, shortened if it is long, and a line says "Scroll to see it all". Change that text with the `scrollForMore` label. In `ConversationView` a request takes the room of the messages before it gets too small for its title, a detail and its buttons. Where even that does not fit, the whole card scrolls with its buttons.

A card on an ordinary page scrolls with the page, so a person can scroll until the buttons show without a detail. The title and the line stay in view then. If a fixed header of yours covers the top of the page, set `--linea-sticky-top` to its height, and the title stays below it. All this needs the stylesheet: if you draw your own, keep the title and the buttons in view together yourself.

**In your tests**, a click on a card that has just appeared does nothing. Enter on the focused button always counts, so the simplest is `await approve.press("Enter")` in Playwright, and `fireEvent.click(approve)` or Enter in Testing Library.

To click as a person does, wait until the button has `aria-disabled="false"`. Playwright's `click()` does that by itself, but not when it scrolls to the button first: scroll to it in a step before. With Testing Library's `user-event`:

```tsx
import { waitFor } from "@testing-library/react"

export async function untilReady(button: HTMLElement) {
  await waitFor(
    () => {
      if (button.getAttribute("aria-disabled") !== "false")
        throw new Error("The button is not ready")
    },
    { timeout: 3000 }
  )
}
```

Mount them once the user is signed in. One that was there before shows that it could not load, and a feed tries again within 15 seconds.

Every component takes `onError`. Use it to sign the user in again when it receives a `LineaUserSessionError`.

To list Conversations, draw your own list from `useConversations()` in the main entry.

When the user signs out, or someone else signs in on the same `LineaUser`, every component clears at once: requests, messages and runs, and also typed comments, unsent messages, answers and failures. `onSend` and `onError` are not called for what was still in flight. Leaving the page stops an answer that is being sent and reports nothing; going to another Conversation in the same `ConversationView` does not stop it. A message goes on being sent in both cases. One that fails is reported to `onError` and waits in its Conversation, with **Try again**, until the page is loaded again. `ApprovalCard` shows nothing until you pass it a new `request` object, but a `title`, or anything else you pass, is yours to clear. After a session that only expired, the same user finds it all as they left it.

There are four ways to change the look, from least work to most control.

### 1. Theme values

Set any of these on `:root`, or on an element around one component. The stylesheet reads them and never sets them, so the import order does not matter.

```css
:root {
  --linea-accent: oklch(43.7% 0.078 188.216);
  --linea-radius: 0.75rem;
}
```

| Value                                   | Used for                                            |
| --------------------------------------- | --------------------------------------------------- |
| `--linea-font`                          | All text. Your page's font by default               |
| `--linea-surface`, `--linea-hover`      | Backgrounds                                         |
| `--linea-text`, `--linea-muted`         | Text                                                |
| `--linea-line`, `--linea-line-strong`   | Inner lines, and the outline of what needs the user |
| `--linea-accent`, `--linea-accent-text` | The approve and send buttons                        |
| `--linea-positive`, `--linea-negative`  | Outcomes and failures                               |
| `--linea-radius`                        | Corners                                             |
| `--linea-sticky-top`                    | The height of a fixed header over the page          |

Dark values apply inside `.dark` or `[data-theme="dark"]`. To follow the system instead, put `data-linea-theme="system"` on an element around the components. A value you set applies in both, so set it again in your dark rule if it should differ.

### 2. Your class names

`classNames` adds your classes to a part. The stylesheet is in the `components.linea` cascade layer, so Tailwind 4 utilities win over it with no setup, and so does any CSS that is in no layer.

CSS Modules, Sass, Emotion and other libraries that make class names need no setup either. These do:

**A reset that is in no layer**, such as Tailwind 3's, Bootstrap's or normalize.css, wins over the stylesheet too and takes away colors, borders and sizes. Put it in the `reset` layer, which the stylesheet has below its own. For Tailwind 3:

```css
@layer reset {
  @tailwind base;
}
@tailwind components;
@tailwind utilities;
```

For any other, start your CSS with the order of the layers, so that it does not depend on which file loads first:

```css
@layer reset, theme, base, components, utilities;
@import "bootstrap/dist/css/bootstrap.css" layer(reset);
```

With Tailwind 4, put its `@import "tailwindcss";` after that first line too.

**Your CSS in a layer of your own** wins when your layer comes after `components`. Say so first, before any other CSS:

```css
@layer components, app;
```

**PostCSS with `postcss-preset-env`** rewrites layers one file at a time, and your classes in another file then lose. Import the stylesheet in the same CSS file as your classes, or keep the layers as they are:

```js
postcssPresetEnv({ features: { "cascade-layers": false } })
```

The stylesheet needs Chrome or Edge 111, Firefox 113, or Safari 16.2. In Chrome and Edge before 120 and Safari before 16.4, the arrow of a closed request in `ApprovalQueue` points the wrong way in right-to-left text.

```tsx
import { ApprovalQueue } from "@linealabs/sdk-react/ui"

export function Inbox() {
  return (
    <ApprovalQueue
      classNames={{ heading: "text-2xl" }}
      approval={{
        classNames: { approve: "bg-indigo-600 hover:bg-indigo-700" },
        labels: { approve: "Go ahead", reject: "Not now" },
      }}
    />
  )
}
```

`labels` changes or translates the words. In `ConversationView`, `approval` takes what `ApprovalCard` takes, and `run` does the same for `RunStatus`. In `ApprovalQueue`, `approval` takes the same without `Header`, `Deadline` and the class names of the card, its header, title and deadline, because the queue draws a row in their place.

### 3. Your parts

`components` replaces a part and keeps the rest. A part of `ApprovalCard` (`Header`, `Details`, `Deadline`, `Comment`, `Actions`, `Outcome`) receives the `request`, its text to draw in `display`, its `status` and `intent`, whether it `isDecidedByYou`, the `comment` with `setComment`, `canDecide` and `decide`, and the card's `labels` and `classNames`. `Actions` also receives `approveButtonProps` and `rejectButtonProps` to spread on its buttons, and `isReady`, which is false while a mouse or touch press is ignored. On a button without those props, show it with `aria-disabled={!canDecide || !isReady}`, not `disabled`, which drops keyboard focus and blocks keyboard presses, and those always count. `ConversationView` takes `Message`, for Markdown, and `Empty`, for before the first message. `ConversationView` shows a message that `Empty` could not send, and offers it again. Define a part outside your component, so that it is not a new one on each render.

```tsx
import {
  ApprovalCard,
  type ApprovalCardPartProps,
  type ApprovalCardProps,
} from "@linealabs/sdk-react/ui"

function Amount({ display }: ApprovalCardPartProps) {
  const amount = display.details.find(({ key }) => key === "Amount")
  return <p className="amount">{amount?.value}</p>
}

export function RefundCard({ request }: Pick<ApprovalCardProps, "request">) {
  return <ApprovalCard request={request} components={{ Details: Amount }} />
}
```

**Draw `display`, not `request`.** An agent's text can hold characters that show nothing or turn the text around them, and so mislead the person who approves. `display` has the `title`, `description` and `details` of the request with those written as codes, such as `[U+202E]`. Each of its `details` has a `label` and `value` to draw, and a `key`, which is the label as the agent sent it:

```tsx
import type { ApprovalCardPartProps } from "@linealabs/sdk-react/ui"

export function Rows({ display }: ApprovalCardPartProps) {
  return display.details.map(({ key, label, value }) => (
    <p key={key}>
      {label}: <b>{value}</b>
    </p>
  ))
}
```

`request` is the request as the API sent it, for what you compare, look up or put in a link.

Anywhere else you draw a request's text yourself, as in a list from `useApprovalRequests` or the `render` of `ApprovalRequestCard` or `CopilotKitApprovalAction`, use `showHiddenCharacters` from the main entry, in a Client Component:

```tsx
"use client"

import { showHiddenCharacters, useApprovalRequests } from "@linealabs/sdk-react"

export function Titles() {
  const { requests } = useApprovalRequests()
  return requests.map(({ id, display }) => (
    <li key={id}>{showHiddenCharacters(display.title)}</li>
  ))
}
```

It writes control characters, characters that show nothing and those that set the direction of text as codes. It helps people read a request and proves nothing about it: lookalike letters stay, and so do joiners and variation selectors where a script or an emoji uses them, and a code that was typed out reads the same as one from a hidden character. The designed components use it for approval requests, the names of Conversations and why a run failed. Messages are shown as they were written, because ordinary Arabic and Hebrew text can hold direction marks; pass `Message` to change that.

**Spread `approveButtonProps` and `rejectButtonProps`** on the buttons of your own `Actions`, as in the next section. Buttons inside the card that call `decide` themselves on a click are guarded too. In a dialog that `Actions` opens elsewhere on the page, only the second after the press that opened it is, so use the props there.

### 4. Only the hooks

`useApprovalCard` is the state of the card with no markup: it keeps the comment, sends one answer at a time and remembers one that failed, for each request it is given. Its `status` is `pending`, `sending`, `failed`, `approved`, `rejected`, `timeout-decided` or `cancelled`; what a `timeout-decided` request came to is in `request.decision.outcome`. It needs no stylesheet.

Draw `display`, as in a part of your own, and spread `approveButtonProps` and `rejectButtonProps` on your buttons:

```tsx
import { useDecision, type ApprovalRequest } from "@linealabs/sdk-react"
import { useApprovalCard } from "@linealabs/sdk-react/ui"

export function Ticket({ request }: { request: ApprovalRequest }) {
  const { decide } = useDecision()
  const card = useApprovalCard({
    request,
    onDecide: (input) => decide(request.id, input),
  })
  return (
    <article>
      <h2>{card.display.title}</h2>
      {card.status === "failed" ? <p role="alert">Not sent</p> : null}
      <button {...card.rejectButtonProps}>Reject</button>
      <button {...card.approveButtonProps}>Approve</button>
    </article>
  )
}
```

The props answer when the button is pressed, and hold `aria-disabled` while a press does not count. A mouse or touch press counts once all the buttons with these props have been in the same place for a second, as in `ApprovalCard`. A button that comes, goes, shows, hides or changes places starts the second again.

- Spread all of them on a `<button>`, or on a component that passes them all to one, `ref` included. Without the `ref`, a mouse or touch press is ignored. Without `data-linea-answer`, the button is guarded, but a button of yours that later takes its place can be too. The console tells you about both.
- In a form, put `type="submit"` and `onClick={undefined}` after them on a `<button>` or an `<input>`, and call `decide` in `onSubmit`. The press is still guarded, but only if the element gets the `ref`: a form that submits without it answers at once, and nothing says so.
- A dialog that confirms the answer gets them on its own button, wherever on the page it is.
- The keyboard, and a screen reader's press, count at once, because they go by focus. So does `decide`, which is for a shortcut or code of yours: a button that calls it without these props has no guard.
- Put the button on the page when it can be pressed. One that is fully transparent counts as in place, and a cover that goes away by itself, such as a loading layer, does not start the second again.
- Do not give the button a `<label>`. In Safari, a press on the label looks like one from the keyboard and counts at once.

## Live updates and decisions

`useApprovalRequests` follows the End-User event stream and polls every 15 seconds. When the stream fails or the session has none to spare, the poll keeps the list current and each successful poll tries the stream again. At the stream limit `connection` stays `ready`; any other failure is reported once. Until the first list has arrived, `connection` is `loading` or `error` and never `reconnecting`, so check it before you say that nothing is pending. `ApprovalQueue` does.

`useExecution` loads the execution, then follows `execution.completed`, `execution.failed` and `execution.cancelled` events for it and reloads when one arrives, and stops following once the execution has finished. A paused execution is still followed. The API has no event for `running` or `paused`, so `useExecution` also polls: every 2 seconds, then 4, 8 and 16 while the execution reads the same, and every 2 seconds again after a change or one of its approval events. When the session has no event stream to spare, it only polls. `error` stays until a read works. A run that does not exist has no `execution`, `isLoading` is `false`, and its `error` is a `LineaUserApiError` with `status` 404, while a run that is still loading has no `error`. When the session ends it reports that once, keeps the execution, and follows it again after the same user has signed in.

When a decision fails, `ApprovalRequestCard` shows "Decision failed" with the reason and keeps its controls, so the user can try again. The `error` prop is for a request that could not be loaded and removes them.

### What `useConversation` follows

It loads the Conversation and all its Messages once, and adds the ones you send
with its `sendMessage`. It does not follow anything else: the API has no event for
a new Message, so a Message written by a run, another tab or another device
appears only after `refresh()`.

A Message you send starts its reply. `sendMessage` returns it with the
`executionId` of that run, which `useExecution` can follow; call `refresh()` when
the run succeeds to load the reply.

Each call of `sendMessage` is a new Message. To send one again that failed, give
both calls the same key, and the API keeps only one of it even if the first did
arrive:

```tsx
import { useConversation, useLineaUser } from "@linealabs/sdk-react"
import { useState } from "react"

export function ShipIt({ conversationId }: { conversationId: string }) {
  const client = useLineaUser()
  const { sendMessage } = useConversation(conversationId)
  const [idempotencyKey] = useState(() => client.newIdempotencyKey())
  const send = () => sendMessage({ content: "Ship it" }, { idempotencyKey })
  return <button onClick={() => void send()}>Ship it</button>
}
```

`ConversationView` does this for its **Try again**. The API remembers a key for
the signed-in session.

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

`useApprovalRequests` and `useDecision` refresh the signed-in session in the last minute before it expires, once, using `session.refresh()` from `@linealabs/sdk/user`. They do nothing when nobody is signed in, try each session once, and stop when the component unmounts. A user who signs in after the hook mounted, in this tab or another, is picked up at once. The same user signing in again after their session ended is picked up on the feed's next poll or reconnect, which also opens the event stream again, or on the next `decide`. Hooks that mount together share one request.

When the API refuses a refresh, the session has ended: the hook reports a `LineaUserSessionError` with `code` `session_expired` in its `error` (and `useApprovalRequests` moves `connection` to `error`). Ask the user to sign in again. A session that has already expired is not refreshed, and the next call fails with the same error.

When the user signs out with `session.revoke()`, every hook drops what it loaded at once, closes its event stream and ignores calls still in flight. It does the same when a different user signs in on the same `LineaUser`, and then loads again. A session that expires is not a sign-out: the hooks keep their data, and the same user signing in again carries on with it. Call `session.revoke()` from your own sign-out, also when the session may have expired.

Use one `LineaUser` for the whole page rather than one per component: a client that was used with a hook watches the other tabs until the page closes.

This holds for every open tab of your app: when the user signs out or someone else signs in in one of them, the hooks and components in the others drop the data too, and a decision pressed there is not sent.

To clear data you load or keep yourself, use `client.session.onUserChange(listener)`.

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

### The designed card in the chat

`CopilotKitApprovalCard` answers the same tool call with `ApprovalCard`, and takes the same `classNames`, `components` and `labels`. Mount it in place of `CopilotKitApprovalAction`, not next to it, and import the stylesheet.

```tsx
import { CopilotKitApprovalCard } from "@linealabs/sdk-react/copilotkit"
import "@linealabs/sdk-react/styles.css"

export function ChatApprovals() {
  return <CopilotKitApprovalCard labels={{ approve: "Refund" }} />
}
```

### Results of your agent's own tools

`useRenderToolResult` draws a tool's result as your component. CopilotKit's `useRenderTool` does this too, and is enough for a tool whose result you do not read. It passes the result as text and mounts the component again when its dependencies change. This helper checks the result, read as JSON or else as text, against a Zod schema, so a bad one is `failed` and does not break the chat, and keeps what the user did in the component.

```tsx
import { useRenderToolResult } from "@linealabs/sdk-react/copilotkit"
import { z } from "zod"

const orderSchema = z.object({ number: z.string(), total: z.string() })

export function OrderTool() {
  useRenderToolResult({
    name: "show_order",
    result: orderSchema,
    render: ({ status, result }) => {
      if (status === "loading") return <p>Looking up the order</p>
      if (status === "failed") return <p>No order to show</p>
      return <p>{`Order ${result.number}: ${result.total}`}</p>
    },
  })
  return null
}
```

### Clear the chat when the user changes

`CopilotKitApprovalCard` and `useRenderToolResult` draw nothing for a tool call from before the user signed out or someone else signed in, when they are inside `LineaUserProvider`. For `useRenderToolResult` that includes a call the chat had not drawn yet, because it was closed or long, and what a run of the previous user still adds. It goes by CopilotKit's run, so it also holds when both users have one going. It cannot tell for a call that came before the hook was first mounted, or for a thread your runtime loads again later: those count as the current user's.

CopilotKit does not know about your users and keeps the messages themselves, so you must clear those in your app. The simplest way is a new `key`, which starts CopilotKit again with an empty chat:

```tsx
import { CopilotKit } from "@copilotkit/react-core/v2"
import { useLineaUser } from "@linealabs/sdk-react"
import { useEffect, useState, type ReactNode } from "react"

export function UserCopilot({ children }: { children: ReactNode }) {
  const client = useLineaUser()
  const [chat, setChat] = useState(0)
  useEffect(
    () => client.session.onUserChange(() => setChat((count) => count + 1)),
    [client]
  )
  return (
    <CopilotKit key={chat} runtimeUrl="/api/copilotkit">
      {children}
    </CopilotKit>
  )
}
```

Mount it inside `LineaUserProvider`. If you pass CopilotKit a `threadId`, give the next user another one, and check in your Copilot runtime that a thread belongs to the user who asks for it.
