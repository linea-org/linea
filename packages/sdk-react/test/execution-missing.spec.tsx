import { act, renderHook, screen, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import type { ReactNode } from "react"
import { beforeEach, expect, it, vi } from "vitest"
import { LineaUserProvider, useExecution } from "../src/index.js"
import { RunStatus } from "../src/ui.js"
import { authenticatedClient } from "./authenticated-client.js"
import { execution, executionId } from "./fixtures.js"
import { apiBaseUrl, server } from "./server.js"
import { renderWithLinea } from "./ui-fixtures.js"

vi.mock("../src/hooks/follow-timing.js", () => ({ pollIntervalMs: 20 }))

let reads = 0
let exists = false
let isNextUnanswered = false
beforeEach(() => {
  reads = 0
  exists = false
  isNextUnanswered = false
  server.use(
    http.get(`${apiBaseUrl}/v1/user/executions/${executionId}`, () => {
      reads += 1
      if (isNextUnanswered) {
        isNextUnanswered = false
        return new Promise<never>(() => undefined)
      }
      return exists
        ? HttpResponse.json(execution)
        : HttpResponse.json(
            { error: { code: "resource_not_found", message: "No such run" } },
            { status: 404 }
          )
    }),
    http.get(
      `${apiBaseUrl}/v1/user/events`,
      () =>
        new HttpResponse(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(": connected\n\n"))
            },
          }),
          { headers: { "content-type": "text/event-stream" } }
        )
    )
  )
})

async function mountExecution() {
  const client = await authenticatedClient()
  const seen: { error: unknown; isLoading: boolean }[] = []
  const hook = renderHook(
    () => {
      const state = useExecution(executionId)
      seen.push(state)
      return state
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <LineaUserProvider client={client}>{children}</LineaUserProvider>
      ),
    }
  )
  return { ...hook, seen }
}

it("useExecution keeps saying that a run does not exist", async () => {
  const { result, seen, unmount } = await mountExecution()
  await waitFor(() => expect(result.current.error).toBeDefined())
  const { error } = result.current
  expect(error).toMatchObject({ code: "resource_not_found", status: 404 })
  seen.length = 0
  await waitFor(() => expect(reads).toBeGreaterThan(6), { timeout: 3_000 })
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
  expect(result.current).toMatchObject({
    execution: undefined,
    isLoading: false,
  })
  // The same error, so that an effect on it runs once.
  expect(result.current.error).toBe(error)
  expect(seen.every((state) => state.error === error)).toBe(true)

  // Also when a read in the background takes the place of this one.
  await act(() =>
    Promise.all([result.current.refresh(), result.current.refresh()])
  )
  await waitFor(() => expect(result.current.error).toBeDefined())

  exists = true
  await waitFor(() => expect(result.current.execution).toBeDefined())
  expect(result.current.error).toBeUndefined()
  unmount()
})

it("useExecution reports what a read in the background found, when refresh() gets no answer", async () => {
  const { result, unmount } = await mountExecution()
  await waitFor(() => expect(result.current.error).toBeDefined())
  // Past the retries that follow the opening of the stream, which report by themselves.
  await act(() => new Promise((resolve) => setTimeout(resolve, 2_000)))
  isNextUnanswered = true
  act(() => void result.current.refresh())
  expect(result.current.error).toBeUndefined()
  await waitFor(() => expect(result.current.isLoading).toBe(false))
  expect(result.current.error).toMatchObject({ status: 404 })
  unmount()
})

it("RunStatus keeps saying that the progress is unavailable, and reports it once", async () => {
  const onError = vi.fn()
  renderWithLinea(
    await authenticatedClient(),
    <RunStatus executionId={executionId} onError={onError} />
  )
  await screen.findByText("Progress is unavailable")
  await waitFor(() => expect(reads).toBeGreaterThan(6), { timeout: 3_000 })
  expect(screen.getByText("Progress is unavailable")).toBeTruthy()
  expect(onError).toHaveBeenCalledOnce()
})
