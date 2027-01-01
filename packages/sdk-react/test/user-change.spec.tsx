import { act, render, renderHook, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import type { LineaUser } from "@linealabs/sdk/user"
import type { ReactElement, ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  LineaUserProvider,
  useApprovalRequests,
  useConversation,
  useDecision,
  useExecution,
} from "../src/index.js"
import { CopilotKitApprovalAction } from "../src/copilotkit.js"
import { authenticatedClient } from "./authenticated-client.js"
import {
  approvalRequest,
  approvalRequestId,
  conversation,
  conversationId,
  execution,
  executionId,
  message,
} from "./fixtures.js"
import {
  apiBaseUrl,
  authorizationState,
  environmentId,
  externalSubjectId,
  firstNonce,
  server,
  sessionNonce,
} from "./server.js"

const otherSubjectId = "91000000-0000-4000-8000-000000000009"
const firstToken = `lnu_${"a".repeat(32)}`
const approvalsUrl = `${apiBaseUrl}/v1/user/approval-requests`
const conversationUrl = `${apiBaseUrl}/v1/user/conversations/${conversationId}`
const executionUrl = `${apiBaseUrl}/v1/user/executions/${executionId}`

const copilotKit = vi.hoisted(
  (): {
    render: ((input: object) => ReactElement | null) | undefined
  } => ({ render: undefined })
)
vi.mock("@copilotkit/react-core/v2", () => ({
  useRenderTool(tool: { render: (input: object) => ReactElement | null }) {
    copilotKit.render = tool.render
  },
}))

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let complete: (value: T) => void = () => undefined
  const promise = new Promise<T>((resolve) => {
    complete = resolve
  })
  return { promise, resolve: (value) => complete(value) }
}

// True for a call by the user the client was first signed in as.
function isFirstUser(request: Request): boolean {
  return request.headers.get("authorization") === `DPoP ${firstToken}`
}

const notFound = () =>
  HttpResponse.json(
    { error: { code: "resource_not_found", message: "Not found" } },
    { status: 404 }
  )
const noApprovals = () => HttpResponse.json({ data: [], nextCursor: null })

async function signInAs(client: LineaUser, subject: string): Promise<void> {
  server.use(
    http.post(`${apiBaseUrl}/v1/user-sessions/exchange`, () =>
      HttpResponse.json(
        {
          environmentId,
          externalSubjectId: subject,
          exchangeToken: `lnx_${"e".repeat(32)}`,
          dpopNonce: firstNonce,
          expiresAt: "2099-01-01T00:00:00.000Z",
        },
        { status: 201 }
      )
    ),
    http.post(`${apiBaseUrl}/v1/user-sessions`, () =>
      HttpResponse.json(
        {
          accessToken: `lnu_${"b".repeat(32)}`,
          tokenType: "DPoP",
          dpopNonce: sessionNonce,
          expiresAt: "2099-01-01T00:00:00.000Z",
        },
        { status: 201 }
      )
    )
  )
  await client.session.startAuthorization({
    redirectUri: "https://app.example/callback",
  })
  await client.session.completeAuthorization({
    code: "provider-authorization-code",
    state: authorizationState,
  })
}

// Renders a hook and keeps every result it gave.
function mount<T>(client: LineaUser, useHook: () => T) {
  const seen: T[] = []
  const hook = renderHook(
    () => {
      const value = useHook()
      seen.push(value)
      return value
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <LineaUserProvider client={client}>{children}</LineaUserProvider>
      ),
    }
  )
  return { ...hook, seen }
}

const quiet = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)))

beforeEach(() => {
  server.use(
    http.get(`${apiBaseUrl}/v1/user/events`, () => new Promise(() => {}))
  )
})

describe("when a different user signs in on the same client", () => {
  // The first user has one decided request, which the hook keeps after it leaves the pending list.
  async function mountDecided() {
    let decided = false
    server.use(
      http.get(approvalsUrl, ({ request }) =>
        isFirstUser(request) && !decided
          ? HttpResponse.json({
              data: [approvalRequest("pending")],
              nextCursor: null,
            })
          : noApprovals()
      ),
      http.get(`${approvalsUrl}/${approvalRequestId}`, ({ request }) =>
        isFirstUser(request)
          ? HttpResponse.json(approvalRequest("approved"))
          : notFound()
      )
    )
    const client = await authenticatedClient()
    const hook = mount(client, () => useApprovalRequests())
    await waitFor(() => expect(hook.result.current.pending).toHaveLength(1))
    decided = true
    await act(() => hook.result.current.refresh())
    expect(hook.result.current.requests[0]?.status).toBe("decided")
    return { client, ...hook }
  }

  it("useApprovalRequests drops the first user's requests at once", async () => {
    const { client, result, seen, unmount } = await mountDecided()
    await act(async () => {
      await signInAs(client, otherSubjectId)
    })
    expect(result.current.requests).toEqual([])
    await waitFor(() => expect(result.current.connection).toBe("ready"))
    await act(() => result.current.refresh())
    expect(result.current.requests).toEqual([])
    // It never flashes up again after the change.
    const firstEmpty = seen.findIndex(
      (state, index) =>
        index > 0 &&
        state.requests.length === 0 &&
        (seen[index - 1]?.requests.length ?? 0) > 0
    )
    expect(
      seen.slice(firstEmpty).every(({ requests }) => requests.length === 0)
    ).toBe(true)
    unmount()
  })

  it("useApprovalRequests keeps its requests when the same user signs in again", async () => {
    const { client, result, seen, unmount } = await mountDecided()
    const before = seen.length
    await act(async () => {
      await signInAs(client, externalSubjectId)
    })
    await quiet()
    await act(() => result.current.refresh())
    expect(result.current.requests[0]?.status).toBe("decided")
    expect(
      seen.slice(before).every(({ requests }) => requests.length === 1)
    ).toBe(true)
    unmount()
  })

  it("useApprovalRequests ignores the first user's list when it arrives late", async () => {
    const late = deferred<Response>()
    server.use(
      http.get(approvalsUrl, ({ request }) =>
        isFirstUser(request) ? late.promise : noApprovals()
      )
    )
    const client = await authenticatedClient()
    const { result, seen, unmount } = mount(client, () => useApprovalRequests())
    await quiet()
    await act(async () => {
      await signInAs(client, otherSubjectId)
    })
    await waitFor(() => expect(result.current.connection).toBe("ready"))
    late.resolve(
      HttpResponse.json({
        data: [approvalRequest("pending")],
        nextCursor: null,
      })
    )
    await quiet()
    expect(seen.every(({ requests }) => requests.length === 0)).toBe(true)
    unmount()
  })

  it("useApprovalRequests closes the first user's stream", async () => {
    server.use(http.get(approvalsUrl, noApprovals))
    const client = await authenticatedClient()
    const signals: (AbortSignal | undefined)[] = []
    const open = client.events.stream.bind(client.events)
    vi.spyOn(client.events, "stream").mockImplementation((options) => {
      signals.push(options?.signal)
      return open(options)
    })
    const { unmount } = mount(client, () => useApprovalRequests())
    await waitFor(() => expect(signals).toHaveLength(1))
    await act(async () => {
      await signInAs(client, otherSubjectId)
    })
    await waitFor(() => expect(signals).toHaveLength(2))
    expect(signals.map((signal) => signal?.aborted)).toEqual([true, false])
    unmount()
  })

  it("useConversation drops the messages, and a send that finishes late", async () => {
    const sent = deferred<Response>()
    server.use(
      http.get(conversationUrl, ({ request }) =>
        isFirstUser(request) ? HttpResponse.json(conversation) : notFound()
      ),
      http.get(`${conversationUrl}/messages`, ({ request }) =>
        isFirstUser(request)
          ? HttpResponse.json({ data: [message], nextCursor: null })
          : notFound()
      ),
      http.post(`${conversationUrl}/messages`, () => sent.promise)
    )
    const client = await authenticatedClient()
    const { result, unmount } = mount(client, () =>
      useConversation(conversationId)
    )
    await waitFor(() => expect(result.current.messages).toHaveLength(1))
    let sending: Promise<unknown> | undefined
    act(() => {
      sending = result.current.sendMessage({ content: "Secret" })
    })
    await quiet()
    await act(async () => {
      await signInAs(client, otherSubjectId)
    })
    expect(result.current.messages).toEqual([])
    expect(result.current.conversation).toBeUndefined()
    expect(result.current.isSending).toBe(false)
    sent.resolve(
      HttpResponse.json(
        { ...message, role: "user", content: "Secret", sequence: 2 },
        { status: 201 }
      )
    )
    await act(async () => {
      await sending
    })
    await waitFor(() => expect(result.current.error).toBeDefined())
    expect(result.current.messages).toEqual([])
    unmount()
  })

  it("useExecution drops the run", async () => {
    server.use(
      http.get(executionUrl, ({ request }) =>
        isFirstUser(request) ? HttpResponse.json(execution) : notFound()
      )
    )
    const client = await authenticatedClient()
    const { result, unmount } = mount(client, () => useExecution(executionId))
    await waitFor(() => expect(result.current.execution).toBeDefined())
    await act(async () => {
      await signInAs(client, otherSubjectId)
    })
    expect(result.current.execution).toBeUndefined()
    await waitFor(() => expect(result.current.error).toBeDefined())
    expect(result.current.execution).toBeUndefined()
    unmount()
  })

  it("useDecision drops a failure and a call in flight, and uses a new key", async () => {
    const first = deferred<Response>()
    const keys: (string | null)[] = []
    server.use(
      http.post(
        `${approvalsUrl}/${approvalRequestId}/decisions`,
        ({ request }) => {
          keys.push(request.headers.get("idempotency-key"))
          return isFirstUser(request) ? first.promise : new Promise(() => {})
        }
      )
    )
    const client = await authenticatedClient()
    const { result, unmount } = mount(client, () => useDecision())
    let settled: Promise<unknown> | undefined
    act(() => {
      settled = result.current
        .decide(approvalRequestId, { decision: "approved" })
        .catch((cause: unknown) => cause)
    })
    await waitFor(() => expect(keys).toHaveLength(1))
    await act(async () => {
      await signInAs(client, otherSubjectId)
    })
    expect(result.current.pendingApprovalRequestIds).toEqual([])
    act(() => {
      // Unmounting aborts it.
      result.current
        .decide(approvalRequestId, { decision: "approved" })
        .catch(() => undefined)
    })
    await waitFor(() => expect(keys).toHaveLength(2))
    expect(keys[1]).not.toBe(keys[0])
    first.resolve(notFound())
    await act(async () => {
      expect(await settled).toMatchObject({ code: "resource_not_found" })
    })
    expect(result.current.error).toBeUndefined()
    expect(result.current.pendingApprovalRequestIds).toEqual([
      approvalRequestId,
    ])
    unmount()
  })

  it("useDecision clears an error the first user saw", async () => {
    server.use(
      http.post(`${approvalsUrl}/${approvalRequestId}/decisions`, notFound)
    )
    const client = await authenticatedClient()
    const { result, unmount } = mount(client, () => useDecision())
    await act(async () => {
      await result.current
        .decide(approvalRequestId, { decision: "approved" })
        .catch(() => undefined)
    })
    expect(result.current.error).toBeDefined()
    await act(async () => {
      await signInAs(client, otherSubjectId)
    })
    expect(result.current.error).toBeUndefined()
    unmount()
  })

  it("the CopilotKit adapter stops showing the first user's request", async () => {
    let decided = false
    server.use(
      http.get(approvalsUrl, ({ request }) =>
        isFirstUser(request) && !decided
          ? HttpResponse.json({
              data: [approvalRequest("pending")],
              nextCursor: null,
            })
          : noApprovals()
      ),
      http.get(`${approvalsUrl}/${approvalRequestId}`, () =>
        HttpResponse.json(approvalRequest("approved"))
      )
    )
    const shown = () =>
      copilotKit.render?.({ parameters: { approvalRequestId } }) ?? null
    const client = await authenticatedClient()
    const { unmount } = render(
      <LineaUserProvider client={client}>
        <CopilotKitApprovalAction />
      </LineaUserProvider>
    )
    await waitFor(() => expect(shown()).not.toBeNull())
    decided = true
    await act(async () => {
      await signInAs(client, otherSubjectId)
    })
    await quiet()
    expect(shown()).toBeNull()
    unmount()
  })
})
