import { renderHook, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import { LineaUserProvider, useExecution } from "../src/index.js"
import { authenticatedClient } from "./authenticated-client.js"
import { execution, executionId } from "./fixtures.js"
import { apiBaseUrl, server } from "./server.js"

// No other timer in the test uses 7 ms or its multiples, so the poll waits can be picked out.
vi.mock("../src/hooks/follow-timing.js", () => ({ pollIntervalMs: 7 }))

describe("useExecution polling", () => {
  it("backs off while a paused run is unchanged and starts over when it changes", async () => {
    const running = { ...execution, status: "running" }
    const succeeded = {
      ...execution,
      status: "succeeded",
      completedAt: "2026-09-18T12:05:00.000Z",
    }
    const answers = [
      ...Array.from({ length: 5 }, () => execution),
      running,
      running,
      succeeded,
    ]
    let reads = 0
    server.use(
      http.get(`${apiBaseUrl}/v1/user/executions/${executionId}`, () =>
        HttpResponse.json(answers[reads++] ?? succeeded)
      ),
      http.get(`${apiBaseUrl}/v1/user/events`, () =>
        HttpResponse.json(
          { error: { code: "rate_limited", message: "Too many streams" } },
          { status: 429 }
        )
      )
    )
    const client = await authenticatedClient()
    const timers = vi.spyOn(globalThis, "setTimeout")
    const { result } = renderHook(() => useExecution(executionId), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <LineaUserProvider client={client}>{children}</LineaUserProvider>
      ),
    })

    await waitFor(
      () => expect(result.current.execution?.status).toBe("succeeded"),
      { timeout: 3_000 }
    )

    const waits = timers.mock.calls
      .map(([, delay]) => delay)
      .filter((delay) => [7, 14, 28, 56, 112].includes(delay ?? 0))
    timers.mockRestore()
    expect(waits).toEqual([7, 14, 28, 56, 56, 7, 14])
    expect(result.current.error).toBeUndefined()
  })
})
