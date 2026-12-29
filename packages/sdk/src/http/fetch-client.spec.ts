import { afterEach, describe, expect, it, vi } from "vitest"
import { hangUntilAborted } from "../test-support/hang-until-aborted.js"
import { request } from "./fetch-client.js"
import { LineaApiError, LineaNetworkError } from "./errors.js"

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: { "content-type": "application/json" },
  })
}

const baseConfig = { baseUrl: "http://localhost:3000", apiKey: "lin_test" }

describe("request", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("resolves with the parsed JSON body on success", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({ ok: true }))

    const result = await request<{ ok: boolean }>({
      ...baseConfig,
      method: "GET",
      path: "/executions/abc",
    })

    expect(result).toEqual({ ok: true })
  })

  it("always sends the Authorization header, and only sends a JSON body when one is passed", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() => Promise.resolve(jsonResponse({ ok: true })))

    await request({ ...baseConfig, method: "GET", path: "/signals" })
    const [, getInit] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect((getInit.headers as Record<string, string>).Authorization).toBe(
      "Bearer lin_test"
    )
    expect(getInit.body).toBeUndefined()

    await request({
      ...baseConfig,
      method: "POST",
      path: "/triggers/my-slug",
      body: { foo: "bar" },
    })
    const [, postInit] = fetchSpy.mock.calls[1] as [string, RequestInit]
    expect((postInit.headers as Record<string, string>)["Content-Type"]).toBe(
      "application/json"
    )
    expect(postInit.body).toBe(JSON.stringify({ foo: "bar" }))
  })

  it("omits undefined query params from the URL", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse([]))

    await request({
      ...baseConfig,
      method: "GET",
      path: "/signals",
      query: { workflowId: undefined },
    })

    const [url] = fetchSpy.mock.calls[0] as [string]
    expect(url).toBe("http://localhost:3000/v1/signals")
  })

  it("throws LineaApiError with the parsed body and the code and message it sends", async () => {
    const body = {
      error: { code: "resource_not_found", message: "Execution not found" },
    }
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(body, 404))

    await expect(
      request({ ...baseConfig, method: "GET", path: "/executions/missing" })
    ).rejects.toMatchObject({
      name: "LineaApiError",
      status: 404,
      code: "resource_not_found",
      message: "Execution not found",
      body,
    })
  })

  it.each([401, 404, 429, 503])(
    "guesses no code or message for a %s that is not the API's answer",
    async (status) => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(JSON.stringify({ message: "upstream said no" }), {
          status,
          statusText: "Refused By Proxy",
        })
      )

      await expect(
        request({ ...baseConfig, method: "GET", path: "/workflows" })
      ).rejects.toMatchObject({
        status,
        code: undefined,
        message: "Refused By Proxy",
        body: { message: "upstream said no" },
      })
    }
  )

  it("prefers the code and message the body sends over the status", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse(
        { error: { code: "idempotency_conflict", message: "Key reused" } },
        409
      )
    )

    await expect(
      request({
        ...baseConfig,
        method: "POST",
        path: "/workflows/w/executions",
      })
    ).rejects.toMatchObject({
      code: "idempotency_conflict",
      message: "Key reused",
    })
  })

  it("falls back to a raw body and statusText when the error response isn't JSON", async () => {
    const response = new Response("<html>Bad Gateway</html>", {
      status: 502,
      statusText: "Bad Gateway",
    })
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response)

    let error: unknown
    try {
      await request({ ...baseConfig, method: "GET", path: "/signals" })
    } catch (e) {
      error = e
    }

    expect(error).toBeInstanceOf(LineaApiError)
    expect((error as LineaApiError).status).toBe(502)
    expect((error as LineaApiError).message).toBe("Bad Gateway")
    expect((error as LineaApiError).body).toEqual({
      raw: "<html>Bad Gateway</html>",
    })
  })

  it("throws LineaApiError, not silently undefined, when a 2xx response has an empty body", async () => {
    const response = new Response("", { status: 200, statusText: "OK" })
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response)

    await expect(
      request({ ...baseConfig, method: "GET", path: "/executions/new-count" })
    ).rejects.toThrow(/empty/)
  })

  it("throws LineaNetworkError, not a raw fetch error, when the request never reaches the server", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new TypeError("fetch failed")
    )

    await expect(
      request({ ...baseConfig, method: "GET", path: "/signals" })
    ).rejects.toBeInstanceOf(LineaNetworkError)
  })

  it("throws LineaNetworkError, not a raw TypeError, when the request body can't be serialized", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch")

    const circular: Record<string, unknown> = {}
    circular.self = circular

    await expect(
      request({
        ...baseConfig,
        method: "POST",
        path: "/triggers/my-slug",
        body: circular,
      })
    ).rejects.toBeInstanceOf(LineaNetworkError)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("throws LineaNetworkError, not a raw stream error, when reading the response body fails", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        statusText: "OK",
        text: () => Promise.reject(new TypeError("terminated")),
      } as unknown as Response)
    )

    await expect(
      request({ ...baseConfig, method: "GET", path: "/signals" })
    ).rejects.toBeInstanceOf(LineaNetworkError)
  })

  it("throws LineaApiError, not a raw SyntaxError, when a 2xx response body isn't valid JSON", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(
        new Response("not json", {
          status: 200,
          statusText: "OK",
          headers: { "content-type": "application/json" },
        })
      )
    )

    let error: unknown
    try {
      await request({ ...baseConfig, method: "GET", path: "/signals" })
    } catch (e) {
      error = e
    }

    expect(error).toBeInstanceOf(LineaApiError)
    expect((error as LineaApiError).status).toBe(200)
    expect((error as LineaApiError).body).toEqual({ raw: "not json" })
  })

  describe("abort and deadline", () => {
    const hangUntilAbortedFetch = (
      _url: string | URL | Request,
      init?: RequestInit
    ) => hangUntilAborted(init?.signal)

    afterEach(() => {
      vi.useRealTimers()
    })

    it("aborts the in-flight fetch and rejects with the abort reason when the caller aborts", async () => {
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(hangUntilAbortedFetch)
      const controller = new AbortController()
      const pending = request({
        ...baseConfig,
        method: "GET",
        path: "/signals",
        signal: controller.signal,
      }).catch((error: unknown) => error)
      controller.abort()
      const error = await pending
      expect(error).toMatchObject({ name: "AbortError" })
      expect(error).not.toBeInstanceOf(LineaNetworkError)
      const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(init.signal?.aborted).toBe(true)
    })

    it("aborts the in-flight fetch at the deadline with a LineaNetworkError whose cause is a TimeoutError", async () => {
      vi.useFakeTimers()
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(hangUntilAbortedFetch)
      const pending = request({
        ...baseConfig,
        method: "GET",
        path: "/signals",
        timeoutMs: 1_000,
      }).catch((error: unknown) => error)
      await vi.advanceTimersByTimeAsync(1_000)
      const error = await pending
      expect(error).toBeInstanceOf(LineaNetworkError)
      expect((error as LineaNetworkError).cause).toMatchObject({
        name: "TimeoutError",
      })
      const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(init.signal?.aborted).toBe(true)
    })

    it("never starts fetch for an already-aborted signal and leaks no unhandled rejection", async () => {
      const unhandled = vi.fn()
      process.on("unhandledRejection", unhandled)
      try {
        const fetchSpy = vi
          .spyOn(globalThis, "fetch")
          .mockImplementation((_url, init) =>
            init?.signal?.aborted
              ? Promise.reject(new Error("fetch saw an aborted signal"))
              : Promise.resolve(jsonResponse({ ok: true }))
          )
        const controller = new AbortController()
        controller.abort()
        await expect(
          request({
            ...baseConfig,
            method: "GET",
            path: "/signals",
            signal: controller.signal,
          })
        ).rejects.toMatchObject({ name: "AbortError" })
        await new Promise((resolve) => setImmediate(resolve))
        await new Promise((resolve) => setImmediate(resolve))
        expect(fetchSpy).not.toHaveBeenCalled()
        expect(unhandled).not.toHaveBeenCalled()
      } finally {
        process.off("unhandledRejection", unhandled)
      }
    })

    it("hands fetch no signal when neither option is set", async () => {
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(() => Promise.resolve(jsonResponse({ ok: true })))
      await request({ ...baseConfig, method: "GET", path: "/signals" })
      const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
      expect(init.signal).toBeUndefined()
    })
  })
})
