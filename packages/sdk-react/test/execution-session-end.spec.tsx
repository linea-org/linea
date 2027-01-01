import { act, renderHook, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import type { ReactNode } from "react"
import { expect, it, vi } from "vitest"
import { LineaUserProvider, useExecution } from "../src/index.js"
import { authenticatedClient } from "./authenticated-client.js"
import { execution, executionId } from "./fixtures.js"
import { apiBaseUrl, externalSubjectId, server } from "./server.js"
import { isFirstUser, signInAs } from "./sign-in-as.js"

vi.mock("../src/hooks/follow-timing.js", () => ({ pollIntervalMs: 20 }))

it("useExecution keeps the run when the session expires, and follows it again once the same user is back", async () => {
  let hasExpired = false
  let isDone = false
  let streams = 0
  const expired = (request: Request) =>
    hasExpired && isFirstUser(request)
      ? HttpResponse.json(
          { error: { code: "session_expired", message: "Expired" } },
          { status: 401 }
        )
      : undefined
  let endStream = () => {}
  server.use(
    http.get(
      `${apiBaseUrl}/v1/user/executions/${executionId}`,
      ({ request }) =>
        expired(request) ??
        HttpResponse.json(
          isDone
            ? {
                ...execution,
                status: "succeeded",
                completedAt: "2026-09-18T12:05:00.000Z",
              }
            : execution
        )
    ),
    http.get(`${apiBaseUrl}/v1/user/events`, ({ request }) => {
      const refused = expired(request)
      if (refused) return refused
      streams += 1
      return new HttpResponse(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(": connected\n\n"))
            endStream = () => controller.close()
          },
        }),
        { headers: { "content-type": "text/event-stream" } }
      )
    })
  )
  const client = await authenticatedClient()
  const { result, unmount } = renderHook(() => useExecution(executionId), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <LineaUserProvider client={client}>{children}</LineaUserProvider>
    ),
  })
  await waitFor(() => expect(streams).toBe(1))
  hasExpired = true
  endStream()
  await waitFor(() => expect(result.current.error).toBeDefined(), {
    timeout: 4_000,
  })
  const { error } = result.current
  await act(() => new Promise((resolve) => setTimeout(resolve, 150)))
  // Each failed read is not reported again.
  expect(result.current.error).toBe(error)
  expect(result.current.execution?.status).toBe("paused")

  await act(() => signInAs(client, externalSubjectId))
  // A dropped connection is tried again after a second.
  await waitFor(() => expect(streams).toBe(2), { timeout: 4_000 })
  expect(result.current.error).toBeUndefined()
  isDone = true
  await waitFor(() =>
    expect(result.current.execution?.status).toBe("succeeded")
  )
  unmount()
})
