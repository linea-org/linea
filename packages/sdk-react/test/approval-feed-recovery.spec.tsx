import { act, renderHook, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import type { LineaUser } from "@linealabs/sdk/user"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { LineaUserProvider, useApprovalRequests } from "../src/index.js"
import { authenticatedClient } from "./authenticated-client.js"
import { approvalRequest, approvalRequestId, executionId } from "./fixtures.js"
import { revokeUrl } from "./sign-in-as.js"
import {
  apiBaseUrl,
  authorizationState,
  environmentId,
  server,
} from "./server.js"

const eventsUrl = `${apiBaseUrl}/v1/user/events`
const listUrl = `${apiBaseUrl}/v1/user/approval-requests`

function refusal(code: string, status: number): Response {
  return HttpResponse.json({ error: { code, message: code } }, { status })
}

// A connection the test can write to and close, like the API's.
function openStream() {
  const encoder = new TextEncoder()
  let body: ReadableStreamDefaultController<Uint8Array> | undefined
  const response = new HttpResponse(
    new ReadableStream<Uint8Array>({
      start(controller) {
        body = controller
        controller.enqueue(encoder.encode(": connected\n\n"))
      },
    }),
    { headers: { "content-type": "text/event-stream" } }
  )
  return {
    response,
    close: () => body?.close(),
    announceCreated() {
      const event = {
        id: "e0000000-0000-4000-8000-00000000000e",
        type: "approval_request.created",
        version: 1,
        createdAt: "2026-09-18T12:02:00.000Z",
        environmentId,
        data: { approvalRequestId, executionId },
      }
      body?.enqueue(
        encoder.encode(`id: ${event.id}\ndata: ${JSON.stringify(event)}\n\n`)
      )
    },
  }
}

// Answers the connections in order, then keeps giving the last answer.
function serveEvents(answers: (() => Response)[]): { opened: () => number } {
  let opened = 0
  server.use(
    http.get(eventsUrl, () => {
      const answer = answers[Math.min(opened, answers.length - 1)]
      opened += 1
      if (!answer) throw new Error("No answer configured")
      return answer()
    })
  )
  return { opened: () => opened }
}

function serveList(): { show: () => void } {
  let visible = false
  server.use(
    http.get(listUrl, () =>
      HttpResponse.json({
        data: visible ? [approvalRequest("pending")] : [],
        nextCursor: null,
      })
    ),
    http.get(`${listUrl}/${approvalRequestId}`, () =>
      HttpResponse.json(approvalRequest("pending"))
    )
  )
  return {
    show: () => {
      visible = true
    },
  }
}

async function signIn(client: LineaUser): Promise<void> {
  await client.session.startAuthorization({
    redirectUri: "https://app.example/callback",
  })
  await client.session.completeAuthorization({
    code: "provider-authorization-code",
    state: authorizationState,
  })
}

function mountFeed(client: LineaUser) {
  return renderHook(() => useApprovalRequests(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <LineaUserProvider client={client}>{children}</LineaUserProvider>
    ),
  })
}

const quiet = (milliseconds: number) =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)))

describe("useApprovalRequests when the stream cannot stay open", () => {
  const intervals = vi.spyOn(globalThis, "setInterval")
  beforeEach(() => {
    intervals.mockClear()
  })

  // Runs the 15-second poll now.
  async function poll(): Promise<void> {
    const tick = intervals.mock.calls.find(([, delay]) => delay === 15_000)?.[0]
    if (typeof tick !== "function") throw new Error("Polling timer missing")
    await act(async () => {
      tick()
    })
  }

  it("opens the stream again after the session ends and the user signs in", async () => {
    serveList()
    const first = openStream()
    const second = openStream()
    const events = serveEvents([
      () => first.response,
      () => refusal("session_expired", 401),
      () => second.response,
    ])
    const client = await authenticatedClient()
    const { result, unmount } = mountFeed(client)
    await waitFor(() => expect(result.current.connection).toBe("ready"))
    await waitFor(() => expect(events.opened()).toBe(1))
    first.close()
    await waitFor(() => expect(result.current.connection).toBe("error"), {
      timeout: 3_000,
    })
    await expect(client.session.get()).resolves.toBeUndefined()

    await signIn(client)
    await poll()
    await waitFor(() => expect(events.opened()).toBe(3))
    await waitFor(() => expect(result.current.connection).toBe("ready"))
    expect(result.current.error).toBeUndefined()

    // Only the stream can bring this one: the list still answers without it.
    expect(result.current.pending).toEqual([])
    await quiet(50)
    second.announceCreated()
    await waitFor(() => expect(result.current.pending).toHaveLength(1))
    unmount()
  })

  it("does not say reconnecting before the next user's first list", async () => {
    serveList()
    const first = openStream()
    const events = serveEvents([
      () => first.response,
      () => {
        const dropped = openStream()
        setTimeout(dropped.close, 20)
        return dropped.response
      },
    ])
    const client = await authenticatedClient()
    const { result, unmount } = mountFeed(client)
    await waitFor(() => expect(result.current.connection).toBe("ready"))

    server.use(
      http.get(listUrl, () => refusal("service_unavailable", 503)),
      http.delete(revokeUrl, () => new HttpResponse(null, { status: 204 }))
    )
    await act(async () => {
      await client.session.revoke()
      await signIn(client)
    })
    const opened = events.opened()
    const shown = new Set<string>()
    await waitFor(
      () => {
        shown.add(result.current.connection)
        expect(events.opened()).toBeGreaterThan(opened + 1)
      },
      { interval: 5, timeout: 4_000 }
    )
    expect(shown).toContain("error")
    expect(shown).not.toContain("reconnecting")
    unmount()
  })

  it("does not ask for a stream while nobody is signed in", async () => {
    serveList()
    const events = serveEvents([() => refusal("session_expired", 401)])
    const { result, unmount } = mountFeed(await authenticatedClient())
    await waitFor(() => expect(result.current.connection).toBe("error"))
    await poll()
    await poll()
    expect(events.opened()).toBe(1)
    expect(result.current.connection).toBe("error")
    unmount()
  })

  it("keeps polling when the session's stream limit is reached, then goes live", async () => {
    const list = serveList()
    const live = openStream()
    const limited = () => refusal("rate_limited", 429)
    const events = serveEvents([limited, limited, () => live.response])
    const { result, unmount } = mountFeed(await authenticatedClient())
    await waitFor(() => expect(events.opened()).toBe(1))
    await quiet(50)
    expect(result.current.connection).toBe("ready")
    expect(result.current.error).toBeUndefined()

    list.show()
    await poll()
    await waitFor(() => expect(result.current.pending).toHaveLength(1))
    await waitFor(() => expect(events.opened()).toBe(2))
    await quiet(50)
    expect(events.opened()).toBe(2)
    expect(result.current.connection).toBe("ready")

    await poll()
    await waitFor(() => expect(events.opened()).toBe(3))
    await quiet(50)
    await poll()
    await quiet(50)
    expect(events.opened()).toBe(3)
    expect(result.current.connection).toBe("ready")
    unmount()
  })

  it("is ready, not reconnecting, when a dropped stream finds the limit reached", async () => {
    const list = serveList()
    const first = openStream()
    const events = serveEvents([
      () => first.response,
      () => refusal("rate_limited", 429),
    ])
    const { result, unmount } = mountFeed(await authenticatedClient())
    await waitFor(() => expect(events.opened()).toBe(1))
    await quiet(50)
    first.close()
    await waitFor(() => expect(result.current.connection).toBe("reconnecting"))
    list.show()
    await waitFor(() => expect(events.opened()).toBe(2), { timeout: 3_000 })
    await waitFor(() => expect(result.current.connection).toBe("ready"))
    expect(result.current.pending).toHaveLength(1)
    expect(result.current.error).toBeUndefined()
    unmount()
  })

  it("reports a failing stream once, then stays ready while polling works", async () => {
    serveList()
    const events = serveEvents([() => refusal("service_unavailable", 503)])
    const { result, unmount } = mountFeed(await authenticatedClient())
    await waitFor(() => expect(result.current.connection).toBe("error"))
    await poll()
    await waitFor(() => expect(events.opened()).toBe(2))
    await quiet(50)
    expect(result.current.connection).toBe("ready")
    expect(result.current.error).toBeUndefined()
    unmount()
  })
})
