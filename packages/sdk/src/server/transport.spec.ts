import {
  cancelEnvironmentExecutionOperation,
  getEnvironmentExecutionOperation,
} from "@linealabs/protocol/operations"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { hangUntilAborted } from "../test-support/hang-until-aborted.js"
import { LineaApiError, LineaNetworkError } from "../http/errors.js"
import { ServerTransport } from "./transport.js"

const executionId = "00000000-0000-4000-8000-000000000001"
const execution = {
  id: executionId,
  environmentId: "00000000-0000-4000-8000-000000000002",
  workflowId: "00000000-0000-4000-8000-000000000003",
  externalSubjectId: "00000000-0000-4000-8000-000000000004",
  conversationId: null,
  status: "queued",
  output: null,
  error: null,
  createdAt: "2026-09-18T10:00:00.000Z",
  startedAt: null,
  completedAt: null,
}

function ok(): Response {
  return new Response(JSON.stringify(execution), {
    status: 200,
    headers: { "content-type": "application/json" },
  })
}

function unavailable(headers: Record<string, string> = {}): Response {
  return new Response(
    JSON.stringify({
      error: { code: "service_unavailable", message: "later" },
    }),
    { status: 503, headers: { "content-type": "application/json", ...headers } }
  )
}

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>

function hangUntilAbortedFetch(
  _url: string | URL | Request,
  init?: RequestInit
): Promise<Response> {
  return hangUntilAborted(init?.signal)
}

function transport(fetchMock: FetchMock): ServerTransport {
  return new ServerTransport("https://api.example", "lin_env_secret", fetchMock)
}

function read(
  target: ServerTransport,
  options: { signal?: AbortSignal; timeoutMs?: number } = {}
) {
  return target.execute(getEnvironmentExecutionOperation, {
    path: { executionId },
    ...options,
  })
}

async function settle(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error
  )
}

describe("server transport abort, deadline and retry", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("hands fetch no signal when the caller sets neither option", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(ok())
    await read(transport(fetchMock))
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeUndefined()
  })

  it("aborts the in-flight fetch when the caller aborts and rejects with the abort reason", async () => {
    const fetchMock = vi.fn<typeof fetch>(hangUntilAbortedFetch)
    const controller = new AbortController()
    const pending = settle(
      read(transport(fetchMock), { signal: controller.signal })
    )
    await vi.advanceTimersByTimeAsync(10)
    controller.abort()
    const error = await pending
    expect(error).toMatchObject({ name: "AbortError" })
    expect(error).not.toBeInstanceOf(LineaNetworkError)
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
  })

  it("never sends when the signal is already aborted", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(ok())
    const controller = new AbortController()
    controller.abort()
    const error = await settle(
      read(transport(fetchMock), { signal: controller.signal })
    )
    expect(error).toMatchObject({ name: "AbortError" })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("stops retrying when the caller aborts during the backoff wait", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(unavailable({ "retry-after": "5" }))
      .mockResolvedValue(ok())
    const controller = new AbortController()
    const pending = settle(
      read(transport(fetchMock), { signal: controller.signal })
    )
    await vi.advanceTimersByTimeAsync(1_000)
    controller.abort()
    expect(await pending).toMatchObject({ name: "AbortError" })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("puts the total of all attempts and waits under one deadline", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(() =>
        Promise.resolve(unavailable({ "retry-after": "10" }))
      )
    const pending = settle(read(transport(fetchMock), { timeoutMs: 15_000 }))
    await vi.advanceTimersByTimeAsync(15_000)
    const error = await pending
    expect(error).toBeInstanceOf(LineaNetworkError)
    expect((error as LineaNetworkError).cause).toMatchObject({
      name: "TimeoutError",
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("aborts the in-flight fetch at the deadline", async () => {
    const fetchMock = vi.fn<typeof fetch>(hangUntilAbortedFetch)
    const pending = settle(read(transport(fetchMock), { timeoutMs: 1_000 }))
    await vi.advanceTimersByTimeAsync(1_000)
    const error = await pending
    expect(error).toBeInstanceOf(LineaNetworkError)
    expect((error as LineaNetworkError).cause).toMatchObject({
      name: "TimeoutError",
    })
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
  })

  it("still ends at the deadline when the fetch implementation ignores the signal", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(() => new Promise<Response>(() => undefined))
    const pending = settle(read(transport(fetchMock), { timeoutMs: 500 }))
    await vi.advanceTimersByTimeAsync(500)
    expect(await pending).toBeInstanceOf(LineaNetworkError)
  })

  it("does not let a finished request's deadline fire later", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(ok())
    await read(transport(fetchMock), { timeoutMs: 1_000 })
    const signal = fetchMock.mock.calls[0]?.[1]?.signal
    await vi.advanceTimersByTimeAsync(5_000)
    expect(signal?.aborted).toBe(false)
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects timeoutMs %s before sending",
    async (timeoutMs) => {
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(ok())
      await expect(
        read(transport(fetchMock), { timeoutMs })
      ).rejects.toBeInstanceOf(RangeError)
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )

  it("spreads each retry over [base/2, base] of the exponential backoff", async () => {
    const random = vi.spyOn(Math, "random")
    for (const [sample, delay] of [
      [0, 50],
      [0.999, 99],
    ] as const) {
      random.mockReturnValue(sample)
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(unavailable())
        .mockResolvedValue(ok())
      const pending = read(transport(fetchMock))
      await vi.advanceTimersByTimeAsync(delay - 1)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(2)
      expect(fetchMock).toHaveBeenCalledTimes(2)
      await pending
    }
  })

  it("makes three attempts at most and surfaces the last API error", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.999)
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(() => Promise.resolve(unavailable()))
    const pending = settle(read(transport(fetchMock)))
    await vi.advanceTimersByTimeAsync(100 + 200)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(await pending).toBeInstanceOf(LineaApiError)
  })

  it("waits exactly Retry-After when the server sends it", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0)
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(unavailable({ "retry-after": "2" }))
      .mockResolvedValue(ok())
    const pending = read(transport(fetchMock))
    await vi.advanceTimersByTimeAsync(1_999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await pending
  })

  it("retries a keyed write with the same key on a transient status and on a network error", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(unavailable())
      .mockRejectedValueOnce(new TypeError("connection reset"))
      .mockResolvedValue(ok())
    const pending = transport(fetchMock).execute(
      cancelEnvironmentExecutionOperation,
      { path: { executionId }, idempotencyKey: "cancel-1" }
    )
    await vi.advanceTimersByTimeAsync(1_000)
    await pending
    const keys = fetchMock.mock.calls.map(
      ([, init]) =>
        (init?.headers as Record<string, string> | undefined)?.[
          "Idempotency-Key"
        ]
    )
    expect(keys).toEqual(["cancel-1", "cancel-1", "cancel-1"])
  })

  it("never retries a write that has no idempotency key", async () => {
    const unavailableMock = vi
      .fn<typeof fetch>()
      .mockImplementation(() => Promise.resolve(unavailable()))
    const error = await settle(
      transport(unavailableMock).execute(cancelEnvironmentExecutionOperation, {
        path: { executionId },
      })
    )
    expect(error).toBeInstanceOf(LineaApiError)
    expect(unavailableMock).toHaveBeenCalledTimes(1)

    const droppedMock = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError("connection reset"))
    const dropped = await settle(
      transport(droppedMock).execute(cancelEnvironmentExecutionOperation, {
        path: { executionId },
      })
    )
    expect(dropped).toBeInstanceOf(LineaNetworkError)
    expect(droppedMock).toHaveBeenCalledTimes(1)
  })
})
