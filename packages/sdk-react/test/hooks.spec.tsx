import { act, renderHook, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import type { LineaUser } from "@linealabs/sdk/user"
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

// Long enough that the event tests below finish on the stream, before the first poll.
vi.mock("../src/hooks/follow-timing.js", () => ({ pollIntervalMs: 1_000 }))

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

const approvedDecision = {
  id: "60000000-0000-4000-8000-000000000006",
  outcome: "approved",
  reason: "human",
  comment: null,
  decidedAt: "2026-09-18T12:02:00.000Z",
}

function providerFor(client: LineaUser) {
  return function wrapper({ children }: { children: ReactNode }): ReactNode {
    return <LineaUserProvider client={client}>{children}</LineaUserProvider>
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
    const wrapper = providerFor(client)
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
    const wrapper = providerFor(client)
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
  it("sends a Message under the idempotency key it is given", async () => {
    const sent = { ...message, role: "user" as const, content: "Ship it" }
    const keys: (string | null)[] = []
    server.use(
      http.post(
        `${apiBaseUrl}/v1/user/conversations/${conversationId}/messages`,
        ({ request }) => {
          keys.push(request.headers.get("idempotency-key"))
          return HttpResponse.json(sent, { status: 201 })
        }
      )
    )
    const wrapper = providerFor(await authenticatedClient())
    const { result } = renderHook(() => useConversation(conversationId), {
      wrapper,
    })
    await act(async () => {
      await result.current.sendMessage(
        { content: "Ship it" },
        { idempotencyKey: "ship-1" }
      )
      await result.current.sendMessage({ content: "Ship it" })
    })
    expect(keys[0]).toBe("ship-1")
    expect(keys[1]).not.toBe("ship-1")
  })

  it("keeps messages in order when they span several pages", async () => {
    const stored = Array.from({ length: 250 }, (_, index) => ({
      ...message,
      id: `20000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      sequence: index + 1,
    }))
    server.use(
      http.get(`${apiBaseUrl}/v1/user/conversations/${conversationId}`, () =>
        HttpResponse.json(conversation)
      ),
      // Like the API: the newest page first, each page oldest first.
      http.get(
        `${apiBaseUrl}/v1/user/conversations/${conversationId}/messages`,
        ({ request }) => {
          const query = new URL(request.url).searchParams
          const end = Number(query.get("cursor") ?? stored.length)
          const start = Math.max(0, end - Number(query.get("limit")))
          return HttpResponse.json({
            data: stored.slice(start, end),
            nextCursor: start > 0 ? String(start) : null,
          })
        }
      )
    )
    const client = await authenticatedClient()
    const { result } = renderHook(() => useConversation(conversationId), {
      wrapper: providerFor(client),
    })
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.error).toBeUndefined()
    expect(result.current.messages.map(({ sequence }) => sequence)).toEqual(
      stored.map(({ sequence }) => sequence)
    )
  })
  it("shows a message written elsewhere only after refresh", async () => {
    const stored = [message]
    server.use(
      http.get(`${apiBaseUrl}/v1/user/conversations/${conversationId}`, () =>
        HttpResponse.json(conversation)
      ),
      http.get(
        `${apiBaseUrl}/v1/user/conversations/${conversationId}/messages`,
        () => HttpResponse.json({ data: stored, nextCursor: null })
      )
    )
    const client = await authenticatedClient()
    const { result } = renderHook(() => useConversation(conversationId), {
      wrapper: providerFor(client),
    })
    await waitFor(() => expect(result.current.messages).toEqual([message]))
    const elsewhere = {
      ...message,
      id: "d0000000-0000-4000-8000-00000000000d",
      sequence: message.sequence + 1,
    }
    stored.push(elsewhere)

    expect(result.current.messages).toEqual([message])
    await act(() => result.current.refresh())

    expect(result.current.messages).toEqual([message, elsewhere])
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
    const wrapper = providerFor(client)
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
    const otherExecutionId = "d0000000-0000-4000-8000-00000000000d"
    const succeeded = {
      ...execution,
      status: "succeeded",
      completedAt: "2026-09-18T12:05:00.000Z",
    }
    const executionUrl = `${apiBaseUrl}/v1/user/executions/${executionId}`
    const eventsUrl = `${apiBaseUrl}/v1/user/events`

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
    // The body stays open after the chunks, like a live connection.
    function liveStream(...chunks: string[]): Response {
      const encoder = new TextEncoder()
      // A comment line makes the headers reach the client before any event.
      chunks.unshift(": open\n\n")
      return new HttpResponse(
        new ReadableStream({
          start(controller) {
            for (const chunk of chunks)
              controller.enqueue(encoder.encode(chunk))
          },
        }),
        { headers: { "content-type": "text/event-stream" } }
      )
    }
    function neverResponds(): Promise<Response> {
      return new Promise<Response>(() => {})
    }
    // Reads answer from the list in order, then keep repeating the last answer.
    function readsInOrder(answers: (() => Response)[]): {
      reads: () => number
      handler: () => Response
    } {
      let reads = 0
      return {
        reads: () => reads,
        handler: () => {
          const answer = answers[Math.min(reads, answers.length - 1)]
          reads += 1
          if (!answer) throw new Error("No answer configured")
          return answer()
        },
      }
    }
    const paused = () => HttpResponse.json(execution)
    const finished = () => HttpResponse.json(succeeded)
    async function mountExecution(client?: LineaUser) {
      client ??= await authenticatedClient()
      const streamSignals: (AbortSignal | undefined)[] = []
      const streamEvents = client.events.stream.bind(client.events)
      vi.spyOn(client.events, "stream").mockImplementation((options) => {
        streamSignals.push(options?.signal)
        return streamEvents(options)
      })
      const wrapper = providerFor(client)
      const hook = renderHook(() => useExecution(executionId), { wrapper })
      return { ...hook, streamSignals }
    }
    async function waitForStatus(
      result: { current: { execution?: { status: string } } },
      status: string
    ) {
      await waitFor(
        () => expect(result.current.execution?.status).toBe(status),
        {
          timeout: 3_000,
        }
      )
    }

    it("refetches when the stream reports this execution finished", async () => {
      let eventTypes: string[] = []
      const read = readsInOrder([paused, paused, finished])
      let opened = 0
      server.use(
        http.get(executionUrl, read.handler),
        http.get(eventsUrl, ({ request }) => {
          eventTypes = new URL(request.url).searchParams.getAll("eventType")
          opened += 1
          return opened === 1
            ? liveStream(finishedEvent("event_1", executionId))
            : neverResponds()
        })
      )
      const { result, unmount } = await mountExecution()
      await waitForStatus(result, "succeeded")
      expect(result.current.error).toBeUndefined()
      expect(eventTypes.sort()).toEqual([
        "approval_request.created",
        "approval_request.decided",
        "execution.cancelled",
        "execution.completed",
        "execution.failed",
      ])
      unmount()
    })
    it("ignores finish events for other executions", async () => {
      const read = readsInOrder([paused, paused, finished])
      server.use(
        http.get(executionUrl, read.handler),
        http.get(eventsUrl, () =>
          read.reads() === 0
            ? neverResponds()
            : liveStream(
                finishedEvent("event_1", otherExecutionId),
                finishedEvent("event_2", executionId)
              )
        )
      )
      const { result, unmount } = await mountExecution()
      await waitForStatus(result, "succeeded")
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(read.reads()).toBe(3)
      unmount()
    })
    it("does not open a stream for an execution that already finished", async () => {
      const { handler } = readsInOrder([finished])
      let streams = 0
      server.use(
        http.get(executionUrl, handler),
        http.get(eventsUrl, () => {
          streams += 1
          return neverResponds()
        })
      )
      const { result, unmount } = await mountExecution()
      await waitForStatus(result, "succeeded")
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(streams).toBe(0)
      unmount()
    })
    it("closes the stream when the run is already finished once it connects", async () => {
      const read = readsInOrder([paused, finished])
      server.use(
        http.get(executionUrl, read.handler),
        http.get(eventsUrl, () => liveStream())
      )
      const { result, streamSignals, unmount } = await mountExecution()
      await waitForStatus(result, "succeeded")
      await waitFor(() => expect(streamSignals[0]?.aborted).toBe(true))
      unmount()
    })
    it("closes the stream when refresh shows the run finished", async () => {
      const read = readsInOrder([paused, paused, finished])
      server.use(
        http.get(executionUrl, read.handler),
        http.get(eventsUrl, () => liveStream())
      )
      const { result, streamSignals, unmount } = await mountExecution()
      await waitFor(() => expect(read.reads()).toBe(2))
      expect(streamSignals[0]?.aborted).toBe(false)
      await act(async () => {
        await result.current.refresh()
      })
      expect(result.current.execution?.status).toBe("succeeded")
      await waitFor(() => expect(streamSignals[0]?.aborted).toBe(true))
      unmount()
    })
    it("does not report its own abort as an error when refresh shows the run finished", async () => {
      const read = readsInOrder([paused, paused, finished])
      server.use(http.get(executionUrl, read.handler))
      // Like a browser, the body fails with an AbortError once the request is aborted.
      const client = await authenticatedClient((input, init) => {
        const url = input instanceof Request ? input.url : input.toString()
        if (!url.startsWith(eventsUrl)) return undefined
        const signal = init?.signal
        return Promise.resolve(
          new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(new TextEncoder().encode(": open\n\n"))
                signal?.addEventListener("abort", () =>
                  controller.error(new DOMException("Aborted", "AbortError"))
                )
              },
            }),
            { headers: { "content-type": "text/event-stream" } }
          )
        )
      })
      const { result, streamSignals, unmount } = await mountExecution(client)
      await waitFor(() => expect(read.reads()).toBe(2))
      await act(async () => {
        await result.current.refresh()
      })
      await waitFor(() => expect(streamSignals[0]?.aborted).toBe(true))
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(result.current.execution?.status).toBe("succeeded")
      expect(result.current.error).toBeUndefined()
      unmount()
    })
    it("retries a failed read after a finish event without waiting for another event", async () => {
      const read = readsInOrder([
        paused,
        paused,
        () => HttpResponse.error(),
        finished,
      ])
      server.use(
        http.get(executionUrl, read.handler),
        http.get(eventsUrl, () =>
          liveStream(finishedEvent("event_1", executionId))
        )
      )
      const { result, unmount } = await mountExecution()
      await waitForStatus(result, "succeeded")
      expect(read.reads()).toBe(4)
      expect(result.current.error).toBeUndefined()
      unmount()
    })
    it("keeps following by polling when the session's stream limit is reached", async () => {
      const read = readsInOrder([paused, paused, finished])
      server.use(
        http.get(executionUrl, read.handler),
        http.get(eventsUrl, () =>
          HttpResponse.json(
            { error: { code: "rate_limited", message: "Too many streams" } },
            { status: 429 }
          )
        )
      )
      const { result, unmount } = await mountExecution()
      await waitFor(
        () => expect(result.current.execution?.status).toBe("succeeded"),
        { timeout: 8_000 }
      )
      expect(read.reads()).toBe(3)
      expect(result.current.error).toBeUndefined()
      unmount()
    }, 10_000)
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
    const wrapper = providerFor(client)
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
    const wrapper = providerFor(client)
    const { result } = renderHook(() => useDecision(), { wrapper })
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
      response.resolve(HttpResponse.json(approvedDecision, { status: 201 }))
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
    responses[3]?.resolve(HttpResponse.json(approvedDecision, { status: 201 }))
    await afterSettle
  })
  describe("useDecision key source", () => {
    async function mountDecision() {
      const client = await authenticatedClient()
      const wrapper = providerFor(client)
      return { client, ...renderHook(() => useDecision(), { wrapper }) }
    }
    it("takes the key from the client's crypto when globalThis.crypto is missing", async () => {
      let key: string | null = null
      server.use(
        http.post(
          `${apiBaseUrl}/v1/user/approval-requests/${approvalRequestId}/decisions`,
          ({ request }) => {
            key = request.headers.get("idempotency-key")
            return HttpResponse.json(approvedDecision, { status: 201 })
          }
        )
      )
      const { result } = await mountDecision()
      vi.stubGlobal("crypto", undefined)
      try {
        await result.current.decide(approvalRequestId, {
          decision: "approved",
        })
      } finally {
        vi.unstubAllGlobals()
      }
      expect(key).toBeTruthy()
    })
    it("clears the pending approval when no key can be made", async () => {
      const { client, result } = await mountDecision()
      vi.spyOn(client, "newIdempotencyKey").mockImplementation(() => {
        throw new Error("Web Crypto unavailable")
      })
      await expect(
        result.current.decide(approvalRequestId, { decision: "approved" })
      ).rejects.toThrow("Web Crypto unavailable")
      // The pending list starts empty, so wait on the error to know the update landed.
      await waitFor(() => expect(result.current.error).toBeInstanceOf(Error))
      expect(result.current.pendingApprovalRequestIds).toEqual([])
    })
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
    const wrapper = providerFor(client)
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
    const wrapper = providerFor(client)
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
    const wrapper = providerFor(client)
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
