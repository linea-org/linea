import { act, renderHook, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import {
  LineaUserProvider,
  useApprovalRequests,
  useConversation,
  useDecision,
  useExecution,
} from "../src/index.js"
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
import { apiBaseUrl, environmentId, server } from "./server.js"

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let complete: ((value: T) => void) | undefined
  const promise = new Promise<T>((resolve) => {
    complete = resolve
  })
  return {
    promise,
    resolve(value) {
      if (!complete) throw new Error("Deferred operation is unavailable")
      complete(value)
    },
  }
}

describe("headless React hooks", () => {
  it("refreshes shared reviewer approvals without requester stream events", async () => {
    const intervals = vi.spyOn(globalThis, "setInterval")
    const stream = deferred<Response>()
    let visible = false
    server.use(
      http.get(`${apiBaseUrl}/v1/user/approval-requests`, () =>
        HttpResponse.json({
          data: visible ? [approvalRequest("pending")] : [],
          nextCursor: null,
        })
      ),
      http.get(`${apiBaseUrl}/v1/user/events`, () => stream.promise)
    )
    const client = await authenticatedClient()
    function wrapper({ children }: { children: ReactNode }) {
      return <LineaUserProvider client={client}>{children}</LineaUserProvider>
    }
    const { result, unmount } = renderHook(() => useApprovalRequests(), {
      wrapper,
    })
    await waitFor(() => expect(result.current.connection).toBe("ready"))
    expect(result.current.pending).toEqual([])
    visible = true
    const polling = intervals.mock.calls.find(
      ([, delay]) => delay === 15000
    )?.[0]
    if (typeof polling !== "function")
      throw new Error("Reviewer polling timer missing")
    await act(async () => {
      polling()
    })
    await waitFor(() => expect(result.current.pending).toHaveLength(1))
    unmount()
    stream.resolve(
      new HttpResponse("", { headers: { "content-type": "text/event-stream" } })
    )
    intervals.mockRestore()
  })
  it("loads a conversation and sends a message through the public client", async () => {
    server.use(
      http.get(`${apiBaseUrl}/v1/user/conversations/${conversationId}`, () =>
        HttpResponse.json(conversation)
      ),
      http.get(
        `${apiBaseUrl}/v1/user/conversations/${conversationId}/messages`,
        () => HttpResponse.json({ data: [message], nextCursor: null })
      ),
      http.post(
        `${apiBaseUrl}/v1/user/conversations/${conversationId}/messages`,
        () =>
          HttpResponse.json(
            {
              ...message,
              id: "70000000-0000-4000-8000-000000000007",
              role: "user",
              content: "Ship it",
              sequence: 2,
            },
            { status: 201 }
          )
      )
    )
    const client = await authenticatedClient()
    function wrapper({ children }: { children: ReactNode }): ReactNode {
      return <LineaUserProvider client={client}>{children}</LineaUserProvider>
    }
    const { result } = renderHook(() => useConversation(conversationId), {
      wrapper,
    })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.error).toBeUndefined()
    expect(result.current.conversation).toEqual(conversation)
    expect(result.current.messages).toEqual([message])
    await result.current.sendMessage({ content: "Ship it" })
    await waitFor(() =>
      expect(result.current.messages.at(-1)?.content).toBe("Ship it")
    )
  })
  it("loads executions and submits decisions", async () => {
    server.use(
      http.get(`${apiBaseUrl}/v1/user/events`, () => new Promise(() => {})),
      http.get(`${apiBaseUrl}/v1/user/executions/${executionId}`, () =>
        HttpResponse.json(execution)
      ),
      http.post(
        `${apiBaseUrl}/v1/user/approval-requests/${approvalRequestId}/decisions`,
        () =>
          HttpResponse.json(
            {
              id: "60000000-0000-4000-8000-000000000006",
              outcome: "approved",
              reason: "human",
              comment: "Reviewed",
              decidedAt: "2026-09-18T12:02:00.000Z",
            },
            { status: 201 }
          )
      )
    )
    const client = await authenticatedClient()
    function wrapper({ children }: { children: ReactNode }): ReactNode {
      return <LineaUserProvider client={client}>{children}</LineaUserProvider>
    }
    const executionHook = renderHook(() => useExecution(executionId), {
      wrapper,
    })
    const decisionHook = renderHook(() => useDecision(), { wrapper })
    await waitFor(() =>
      expect(executionHook.result.current.isLoading).toBe(false)
    )
    expect(executionHook.result.current.error).toBeUndefined()
    expect(executionHook.result.current.execution).toEqual(execution)
    await expect(
      decisionHook.result.current.decide(approvalRequestId, {
        decision: "approved",
        comment: "Reviewed",
      })
    ).resolves.toMatchObject({ outcome: "approved" })
    expect(decisionHook.result.current.error).toBeUndefined()
  })
  describe("useExecution follows the run", () => {
    function finishedEvent(id: string, finishedExecutionId: string): string {
      const envelope = {
        id,
        type: "execution.completed",
        version: 1,
        createdAt: "2026-09-18T12:05:00.000Z",
        environmentId,
        data: {
          executionId: finishedExecutionId,
          status: "succeeded",
          conversationId,
        },
      }
      return `id: ${id}\nevent: execution.completed\ndata: ${JSON.stringify(envelope)}\n\n`
    }
    const succeeded = {
      ...execution,
      status: "succeeded",
      completedAt: "2026-09-18T12:05:00.000Z",
    }

    it("refetches when the stream reports this execution finished", async () => {
      let reads = 0
      let eventTypes: string[] = []
      const streams = [
        () =>
          new HttpResponse(finishedEvent("event_1", executionId), {
            headers: { "content-type": "text/event-stream" },
          }),
      ]
      server.use(
        http.get(`${apiBaseUrl}/v1/user/executions/${executionId}`, () => {
          reads += 1
          return HttpResponse.json(reads < 3 ? execution : succeeded)
        }),
        http.get(`${apiBaseUrl}/v1/user/events`, ({ request }) => {
          eventTypes = new URL(request.url).searchParams.getAll("eventType")
          const next = streams.shift()
          return next ? next() : new Promise<Response>(() => {})
        })
      )
      const client = await authenticatedClient()
      function wrapper({ children }: { children: ReactNode }): ReactNode {
        return <LineaUserProvider client={client}>{children}</LineaUserProvider>
      }
      const { result, unmount } = renderHook(() => useExecution(executionId), {
        wrapper,
      })
      await waitFor(() =>
        expect(result.current.execution?.status).toBe("succeeded")
      )
      expect(result.current.error).toBeUndefined()
      expect(eventTypes.sort()).toEqual([
        "execution.completed",
        "execution.failed",
      ])
      unmount()
    })
    it("ignores finish events for other executions", async () => {
      const otherExecutionId = "d0000000-0000-4000-8000-00000000000d"
      let reads = 0
      server.use(
        http.get(`${apiBaseUrl}/v1/user/executions/${executionId}`, () => {
          reads += 1
          return HttpResponse.json(reads < 3 ? execution : succeeded)
        }),
        http.get(`${apiBaseUrl}/v1/user/events`, () =>
          reads === 0
            ? new Promise<Response>(() => {})
            : new HttpResponse(
                finishedEvent("event_1", otherExecutionId) +
                  finishedEvent("event_2", executionId),
                { headers: { "content-type": "text/event-stream" } }
              )
        )
      )
      const client = await authenticatedClient()
      function wrapper({ children }: { children: ReactNode }): ReactNode {
        return <LineaUserProvider client={client}>{children}</LineaUserProvider>
      }
      const { result, unmount } = renderHook(() => useExecution(executionId), {
        wrapper,
      })
      await waitFor(() =>
        expect(result.current.execution?.status).toBe("succeeded")
      )
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(reads).toBe(3)
      unmount()
    })
    it("does not open a stream for an execution that already finished", async () => {
      let streams = 0
      server.use(
        http.get(`${apiBaseUrl}/v1/user/executions/${executionId}`, () =>
          HttpResponse.json(succeeded)
        ),
        http.get(`${apiBaseUrl}/v1/user/events`, () => {
          streams += 1
          return new Promise<Response>(() => {})
        })
      )
      const client = await authenticatedClient()
      function wrapper({ children }: { children: ReactNode }): ReactNode {
        return <LineaUserProvider client={client}>{children}</LineaUserProvider>
      }
      const { result, unmount } = renderHook(() => useExecution(executionId), {
        wrapper,
      })
      await waitFor(() =>
        expect(result.current.execution?.status).toBe("succeeded")
      )
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(streams).toBe(0)
      unmount()
    })
  })
  it("keeps pending decision state until every overlapping request settles", async () => {
    const secondApprovalRequestId = "a0000000-0000-4000-8000-00000000000a"
    const firstResponse = deferred<Response>()
    const secondResponse = deferred<Response>()
    server.use(
      http.post(
        `${apiBaseUrl}/v1/user/approval-requests/${approvalRequestId}/decisions`,
        () => firstResponse.promise
      ),
      http.post(
        `${apiBaseUrl}/v1/user/approval-requests/${secondApprovalRequestId}/decisions`,
        () => secondResponse.promise
      )
    )
    const client = await authenticatedClient()
    function wrapper({ children }: { children: ReactNode }): ReactNode {
      return <LineaUserProvider client={client}>{children}</LineaUserProvider>
    }
    const { result } = renderHook(() => useDecision(), { wrapper })
    const first = result.current.decide(approvalRequestId, {
      decision: "approved",
    })
    const second = result.current.decide(secondApprovalRequestId, {
      decision: "rejected",
    })
    await waitFor(() =>
      expect(result.current.pendingApprovalRequestIds).toEqual([
        approvalRequestId,
        secondApprovalRequestId,
      ])
    )
    firstResponse.resolve(
      HttpResponse.json(
        {
          id: "60000000-0000-4000-8000-000000000006",
          outcome: "approved",
          reason: "human",
          comment: null,
          decidedAt: "2026-09-18T12:02:00.000Z",
        },
        { status: 201 }
      )
    )
    await first
    await waitFor(() =>
      expect(result.current.pendingApprovalRequestIds).toEqual([
        secondApprovalRequestId,
      ])
    )
    secondResponse.resolve(
      HttpResponse.json(
        {
          id: "b0000000-0000-4000-8000-00000000000b",
          outcome: "rejected",
          reason: "human",
          comment: null,
          decidedAt: "2026-09-18T12:03:00.000Z",
        },
        { status: 201 }
      )
    )
    await second
    await waitFor(() =>
      expect(result.current.pendingApprovalRequestIds).toEqual([])
    )
  })
  it("replays one decision key for overlapping submissions of the same outcome", async () => {
    const keys: { outcome: string; key: string | null }[] = []
    const responses: ReturnType<typeof deferred<Response>>[] = []
    server.use(
      http.post(
        `${apiBaseUrl}/v1/user/approval-requests/${approvalRequestId}/decisions`,
        async ({ request }) => {
          const body = (await request.json()) as { decision: string }
          keys.push({
            outcome: body.decision,
            key: request.headers.get("idempotency-key"),
          })
          const response = deferred<Response>()
          responses.push(response)
          return response.promise
        }
      )
    )
    const client = await authenticatedClient()
    function wrapper({ children }: { children: ReactNode }): ReactNode {
      return <LineaUserProvider client={client}>{children}</LineaUserProvider>
    }
    const { result } = renderHook(() => useDecision(), { wrapper })
    const decided = {
      id: "60000000-0000-4000-8000-000000000006",
      outcome: "approved",
      reason: "human",
      comment: null,
      decidedAt: "2026-09-18T12:02:00.000Z",
    }
    const first = result.current.decide(approvalRequestId, {
      decision: "approved",
    })
    const doubleClick = result.current.decide(approvalRequestId, {
      decision: "approved",
    })
    const opposite = result.current.decide(approvalRequestId, {
      decision: "rejected",
    })
    await waitFor(() => expect(keys).toHaveLength(3))
    const approved = keys.filter((entry) => entry.outcome === "approved")
    expect(approved[0]?.key).toBeTruthy()
    expect(approved[0]?.key).toBe(approved[1]?.key)
    const rejected = keys.find((entry) => entry.outcome === "rejected")
    expect(rejected?.key).toBeTruthy()
    expect(rejected?.key).not.toBe(approved[0]?.key)
    for (const response of responses) {
      response.resolve(HttpResponse.json(decided, { status: 201 }))
    }
    await Promise.all([first, doubleClick, opposite])
    await waitFor(() =>
      expect(result.current.pendingApprovalRequestIds).toEqual([])
    )
    const afterSettle = result.current.decide(approvalRequestId, {
      decision: "approved",
    })
    await waitFor(() => expect(keys).toHaveLength(4))
    expect(keys[3]?.key).toBeTruthy()
    expect(keys[3]?.key).not.toBe(approved[0]?.key)
    responses[3]?.resolve(HttpResponse.json(decided, { status: 201 }))
    await afterSettle
  })
  it("does not append a completed send to a new conversation", async () => {
    const nextConversationId = "c0000000-0000-4000-8000-00000000000c"
    const sendResponse = deferred<Response>()
    server.use(
      http.get(`${apiBaseUrl}/v1/user/conversations/${conversationId}`, () =>
        HttpResponse.json(conversation)
      ),
      http.get(
        `${apiBaseUrl}/v1/user/conversations/${conversationId}/messages`,
        () => HttpResponse.json({ data: [message], nextCursor: null })
      ),
      http.post(
        `${apiBaseUrl}/v1/user/conversations/${conversationId}/messages`,
        () => sendResponse.promise
      ),
      http.get(
        `${apiBaseUrl}/v1/user/conversations/${nextConversationId}`,
        () =>
          HttpResponse.json({
            ...conversation,
            id: nextConversationId,
            title: "Next review",
          })
      ),
      http.get(
        `${apiBaseUrl}/v1/user/conversations/${nextConversationId}/messages`,
        () => HttpResponse.json({ data: [], nextCursor: null })
      )
    )
    const client = await authenticatedClient()
    function wrapper({ children }: { children: ReactNode }): ReactNode {
      return <LineaUserProvider client={client}>{children}</LineaUserProvider>
    }
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useConversation(id),
      { initialProps: { id: conversationId }, wrapper }
    )
    await waitFor(() =>
      expect(result.current.conversation).toEqual(conversation)
    )
    const sending = result.current.sendMessage({ content: "Old conversation" })
    rerender({ id: nextConversationId })
    await waitFor(() =>
      expect(result.current.conversation?.title).toBe("Next review")
    )
    sendResponse.resolve(
      HttpResponse.json(
        {
          ...message,
          id: "d0000000-0000-4000-8000-00000000000d",
          role: "user",
          content: "Old conversation",
          sequence: 2,
        },
        { status: 201 }
      )
    )
    await sending
    expect(result.current.messages).toEqual([])
    expect(result.current.isSending).toBe(false)
  })
  it("ignores approval reconciliation from a previous conversation", async () => {
    const nextConversationId = "c0000000-0000-4000-8000-00000000000c"
    const stalePage = deferred<Response>()
    let staleRequests = 0
    server.use(
      http.get(`${apiBaseUrl}/v1/user/approval-requests`, ({ request }) => {
        const selectedConversation = new URL(request.url).searchParams.get(
          "conversationId"
        )
        if (selectedConversation === conversationId) {
          staleRequests += 1
          return stalePage.promise
        }
        return HttpResponse.json({ data: [], nextCursor: null })
      }),
      http.get(
        `${apiBaseUrl}/v1/user/events`,
        () =>
          new HttpResponse("", {
            headers: { "content-type": "text/event-stream" },
          })
      )
    )
    const client = await authenticatedClient()
    function wrapper({ children }: { children: ReactNode }): ReactNode {
      return <LineaUserProvider client={client}>{children}</LineaUserProvider>
    }
    const { result, rerender, unmount } = renderHook(
      ({ id }: { id: string }) => useApprovalRequests({ conversationId: id }),
      { initialProps: { id: conversationId }, wrapper }
    )
    await waitFor(() => expect(staleRequests).toBe(1))
    rerender({ id: nextConversationId })
    await waitFor(() => expect(result.current.connection).not.toBe("loading"))
    stalePage.resolve(
      HttpResponse.json({
        data: [approvalRequest("pending")],
        nextCursor: null,
      })
    )
    await stalePage.promise
    expect(result.current.requests).toEqual([])
    unmount()
  })
  it("reconciles pending approvals from resources after reconnect", async () => {
    let listCalls = 0
    server.use(
      http.get(`${apiBaseUrl}/v1/user/approval-requests`, () => {
        listCalls += 1
        return HttpResponse.json({
          data: listCalls < 3 ? [approvalRequest("pending")] : [],
          nextCursor: null,
        })
      }),
      http.get(
        `${apiBaseUrl}/v1/user/approval-requests/${approvalRequestId}`,
        () => HttpResponse.json(approvalRequest("approved"))
      ),
      http.get(`${apiBaseUrl}/v1/user/events`, () => {
        return new HttpResponse("", {
          headers: { "content-type": "text/event-stream" },
        })
      })
    )
    const client = await authenticatedClient()
    function wrapper({ children }: { children: ReactNode }): ReactNode {
      return <LineaUserProvider client={client}>{children}</LineaUserProvider>
    }
    const { result, unmount } = renderHook(
      () => useApprovalRequests({ conversationId }),
      { wrapper }
    )
    await waitFor(() => expect(result.current.connection).not.toBe("loading"))
    expect(result.current.error).toBeUndefined()
    await waitFor(() => expect(listCalls).toBeGreaterThanOrEqual(3), {
      timeout: 3_000,
    })
    expect(result.current.error).toBeUndefined()
    await waitFor(() =>
      expect(result.current.requests[0]?.decision?.outcome).toBe("approved")
    )
    expect(listCalls).toBeGreaterThanOrEqual(3)
    expect(result.current.pending).toEqual([])
    expect(result.current.connection).toBe("reconnecting")
    unmount()
  })
})
