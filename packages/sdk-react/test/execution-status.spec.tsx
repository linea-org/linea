import { renderHook, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import type { Execution, LineaUser } from "@linealabs/sdk/user"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import { LineaUserProvider, useExecution } from "../src/index.js"
import { authenticatedClient } from "./authenticated-client.js"
import { approvalRequestId, execution, executionId } from "./fixtures.js"
import { apiBaseUrl, environmentId, server } from "./server.js"

// No other timer in the test uses 37 ms or its multiples, so the poll waits can be picked out.
vi.mock("../src/hooks/follow-timing.js", () => ({ pollIntervalMs: 37 }))

const executionUrl = `${apiBaseUrl}/v1/user/executions/${executionId}`
const eventsUrl = `${apiBaseUrl}/v1/user/events`

const queued: Execution = { ...execution, status: "queued", startedAt: null }
const running: Execution = { ...execution, status: "running" }
const succeeded: Execution = {
  ...execution,
  status: "succeeded",
  completedAt: "2026-09-18T12:05:00.000Z",
}

function mountExecution(client: LineaUser) {
  return renderHook(() => useExecution(executionId), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <LineaUserProvider client={client}>{children}</LineaUserProvider>
    ),
  })
}

// An open connection that says nothing until the test does: the API has no event for running or paused.
function serveStream(): {
  opened: () => number
  announceDecided: () => void
} {
  const encoder = new TextEncoder()
  let opened = 0
  let body: ReadableStreamDefaultController<Uint8Array> | undefined
  server.use(
    http.get(eventsUrl, () => {
      opened += 1
      return new HttpResponse(
        new ReadableStream<Uint8Array>({
          start(controller) {
            body = controller
            controller.enqueue(encoder.encode(": connected\n\n"))
          },
        }),
        { headers: { "content-type": "text/event-stream" } }
      )
    })
  )
  return {
    opened: () => opened,
    announceDecided() {
      const event = {
        id: "e0000000-0000-4000-8000-00000000000e",
        type: "approval_request.decided",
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

describe("useExecution status while the stream is open", () => {
  it("reports running and paused, which have no event of their own", async () => {
    let current = queued
    server.use(http.get(executionUrl, () => HttpResponse.json(current)))
    const stream = serveStream()
    const { result, unmount } = mountExecution(await authenticatedClient())
    await waitFor(() => expect(stream.opened()).toBe(1))
    await waitFor(() => expect(result.current.execution?.status).toBe("queued"))
    for (const next of [running, execution, running, succeeded]) {
      current = next
      await waitFor(() =>
        expect(result.current.execution?.status).toBe(next.status)
      )
    }
    expect(stream.opened()).toBe(1)
    expect(result.current.error).toBeUndefined()
    unmount()
  })

  it("reads often again once the approval a paused run waits for is decided", async () => {
    let current = execution
    let reads = 0
    server.use(
      http.get(executionUrl, () => {
        reads += 1
        return HttpResponse.json(current)
      })
    )
    const stream = serveStream()
    const client = await authenticatedClient()
    const timers = vi.spyOn(globalThis, "setTimeout")
    const waits = () =>
      timers.mock.calls
        .map(([, delay]) => delay)
        .filter((delay) => [37, 74, 148, 296].includes(delay ?? 0))
    const { result, unmount } = mountExecution(client)
    await waitFor(() => expect(waits()).toEqual([37, 74, 148, 296]))
    const readsBefore = reads
    stream.announceDecided()
    await waitFor(() => expect(reads).toBeGreaterThan(readsBefore))
    expect(waits().slice(0, 5)).toEqual([37, 74, 148, 296, 37])
    // The run is still paused when the event arrives and resumes just after.
    current = running
    await waitFor(() =>
      expect(result.current.execution?.status).toBe("running")
    )
    timers.mockRestore()
    unmount()
  })

  it("does not report a background read that fails while the stream is open", async () => {
    let answer = () => HttpResponse.json<Execution>(queued)
    let refused = 0
    server.use(http.get(executionUrl, () => answer()))
    const stream = serveStream()
    const { result, unmount } = mountExecution(await authenticatedClient())
    await waitFor(() => expect(stream.opened()).toBe(1))
    await waitFor(() => expect(result.current.execution?.status).toBe("queued"))
    const errors: unknown[] = []
    answer = () => {
      refused += 1
      errors.push(result.current.error)
      return HttpResponse.json(
        { error: { code: "internal_error", message: "Failed" } },
        { status: 500 }
      ) as never
    }
    await waitFor(() => expect(refused).toBeGreaterThanOrEqual(2))
    answer = () => HttpResponse.json<Execution>(running)
    await waitFor(() =>
      expect(result.current.execution?.status).toBe("running")
    )
    expect(errors.every((error) => error === undefined)).toBe(true)
    expect(result.current.error).toBeUndefined()
    unmount()
  })
})
