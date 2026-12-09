import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { hangUntilAborted } from "../test-support/hang-until-aborted.js"
import { LineaTimeoutError } from "../http/errors.js"
import { Linea } from "../linea.js"
import { environmentKey } from "./credentials.js"
import { LineaEnvironmentClient } from "./environment-client.js"

const executionId = "00000000-0000-4000-8000-000000000001"

function hangUntilAbortedFetch(
  _url: string | URL | Request,
  init?: RequestInit
): Promise<Response> {
  return hangUntilAborted(init?.signal)
}

describe("waiting for an execution aborts its in-flight read", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("on the Environment client when the wait times out", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(hangUntilAbortedFetch)
    const client = new LineaEnvironmentClient({
      environmentId: "00000000-0000-4000-8000-000000000002",
      environmentKey: environmentKey("lin_env_secret"),
      baseUrl: "https://api.example",
    })
    const pending = client
      .waitForExecution(executionId, { timeoutMs: 1_000 })
      .catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(await pending).toBeInstanceOf(LineaTimeoutError)
    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(init.signal?.aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it("on the workspace client when the caller aborts", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(hangUntilAbortedFetch)
    const linea = new Linea({
      apiKey: "lin_workspace_secret",
      baseUrl: "https://api.example",
    })
    const controller = new AbortController()
    const pending = linea.executions
      .wait(executionId, { signal: controller.signal })
      .catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(10)
    controller.abort()
    expect(await pending).toMatchObject({ name: "AbortError" })
    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(init.signal?.aborted).toBe(true)
  })
})
