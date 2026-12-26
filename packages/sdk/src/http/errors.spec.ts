import { describe, expect, it } from "vitest"
import { z } from "zod"
import { safeParseResponse } from "./parse-response.js"
import {
  LineaApiError,
  LineaError,
  LineaNetworkError,
  LineaProtocolError,
  LineaTimeoutError,
} from "./errors.js"
import {
  LineaUserApiError,
  LineaUserNetworkError,
  LineaUserProtocolError,
  LineaUserSessionError,
} from "../user/errors.js"

describe("network errors", () => {
  const cause = new TypeError('Headers.append: "marker-value" is invalid')

  it("keeps the underlying error on `cause` and out of the message", () => {
    const error = new LineaNetworkError({ endpoint: "/v1/x", cause })
    expect(error.cause).toBe(cause)
    expect(error.message).toBe("Network error calling /v1/x (TypeError)")
    expect(error.message).not.toContain("marker-value")
  })

  it("does the same for the end-user client", () => {
    const error = new LineaUserNetworkError("/v1/x", cause)
    expect(error.cause).toBe(cause)
    expect(error.message).toBe("Network error calling /v1/x (TypeError)")
  })

  it("names a deadline as a timeout and tolerates a non-Error cause", () => {
    const timeout = new DOMException("deadline", "TimeoutError")
    expect(
      new LineaNetworkError({ endpoint: "/v1/x", cause: timeout }).message
    ).toBe("Network error calling /v1/x (TimeoutError)")
    expect(
      new LineaNetworkError({ endpoint: "/v1/x", cause: "marker-value" })
        .message
    ).toBe("Network error calling /v1/x")
  })
})

describe("error base class", () => {
  it("is shared by the workspace and the End User error classes", () => {
    const errors: LineaError[] = [
      new LineaApiError({
        status: 500,
        endpoint: "/v1/x",
        body: {},
        message: "m",
      }),
      new LineaNetworkError({ endpoint: "/v1/x", cause: undefined }),
      new LineaProtocolError({ endpoint: "/v1/x", cause: undefined }),
      new LineaTimeoutError({ executionId: "e", status: "running" }),
      new LineaUserApiError({
        code: "rate_limited",
        status: 429,
        endpoint: "/v1/x",
        message: "m",
        retryAfter: undefined,
      }),
      new LineaUserNetworkError("/v1/x", undefined),
      new LineaUserProtocolError("/v1/x", "invalid"),
      new LineaUserSessionError("session_unavailable"),
    ]
    for (const error of errors) {
      expect(error).toBeInstanceOf(LineaError)
      expect(error).toBeInstanceOf(Error)
    }
    expect(errors.map((error) => error.name)).toEqual([
      "LineaApiError",
      "LineaNetworkError",
      "LineaProtocolError",
      "LineaTimeoutError",
      "LineaUserApiError",
      "LineaUserNetworkError",
      "LineaUserProtocolError",
      "LineaUserSessionError",
    ])
    expect(
      errors.map(({ code, status, endpoint }) => [code, status, endpoint])
    ).toEqual([
      [undefined, 500, "/v1/x"],
      [undefined, undefined, "/v1/x"],
      [undefined, undefined, "/v1/x"],
      [undefined, "running", undefined],
      ["rate_limited", 429, "/v1/x"],
      [undefined, undefined, "/v1/x"],
      [undefined, undefined, "/v1/x"],
      ["session_unavailable", undefined, undefined],
    ])
  })

  it("keeps the HTTP metadata from a refused session refresh", () => {
    const cause = new LineaUserApiError({
      code: "session_revoked",
      status: 401,
      endpoint: "/v1/user-sessions/refresh",
      message: "Session revoked",
      retryAfter: undefined,
    })
    const error: LineaError = new LineaUserSessionError("session_expired", {
      cause,
    })
    expect(error).toBeInstanceOf(LineaUserSessionError)
    expect(error.code).toBe("session_expired")
    expect(error.status).toBe(401)
    expect(error.endpoint).toBe(cause.endpoint)
    expect(error.cause).toBe(cause)
  })

  it("keeps the two families apart", () => {
    const userError = new LineaUserNetworkError("/v1/x", undefined)
    expect(userError).not.toBeInstanceOf(LineaNetworkError)
  })
})

describe("protocol errors", () => {
  function failure(schema: z.ZodType, value: unknown): z.ZodError {
    const result = safeParseResponse(schema, value)
    if (result.success) throw new Error("expected validation failure")
    return result.error
  }

  it("keeps the bare message when the cause has no issues", () => {
    expect(
      new LineaProtocolError({ endpoint: "/v1/x", cause: undefined }).message
    ).toBe("Invalid protocol response from /v1/x")
    expect(
      new LineaProtocolError({
        endpoint: "/v1/x",
        cause: new Error("Expected HTTP 200"),
      }).message
    ).toBe("Invalid protocol response from /v1/x")
  })

  it("names the first failing field", () => {
    const cause = failure(
      z.object({ data: z.array(z.object({ id: z.string() })) }),
      { data: [{ id: 1 }] }
    )
    const error = new LineaProtocolError({
      endpoint: "/v1/x",
      cause,
    })
    expect(error.message).toBe(
      "Invalid protocol response from /v1/x (data[i].id)"
    )
    expect(error.cause).toBe(cause)
  })

  it("masks record keys and never includes issue messages or values", () => {
    const secret = "secret-looking-hostile-key"
    const cause = failure(
      z.object({ data: z.record(z.string(), z.object({ id: z.string() })) }),
      { data: { [secret]: { id: 3 } } }
    )
    const error = new LineaProtocolError({ endpoint: "/v1/x", cause })
    expect(error.message).toBe(
      "Invalid protocol response from /v1/x (data.<key>.id)"
    )
    expect(error.message).not.toContain(secret)
    expect(error.message).not.toContain(cause.issues[0]?.message)
    expect(error.cause).toBe(cause)
  })

  it("names the field of the closest union member", () => {
    const schema = z.object({
      data: z.array(
        z.union([
          z.strictObject({ id: z.string(), workflowId: z.string() }),
          z.strictObject({
            id: z.string(),
            workflowId: z.null(),
            agentId: z.string(),
          }),
        ])
      ),
    })
    const message = (value: unknown) =>
      new LineaProtocolError({
        endpoint: "/v1/x",
        cause: failure(schema, value),
      }).message
    expect(message({ data: [{}] })).toBe(
      "Invalid protocol response from /v1/x (data[i].id)"
    )
    expect(
      message({ data: [{ id: "e", workflowId: null, agentId: 1, added: 1 }] })
    ).toBe("Invalid protocol response from /v1/x (data[i].agentId)")
    expect(message({ data: [1] })).toBe(
      "Invalid protocol response from /v1/x (data[i])"
    )
  })

  it("does not trust arbitrary issue-shaped causes", () => {
    const cause = { issues: [{ path: ["secret"], message: "secret" }] }
    expect(new LineaProtocolError({ endpoint: "/v1/x", cause }).message).toBe(
      "Invalid protocol response from /v1/x"
    )
  })

  it("does the same for the end-user client", () => {
    expect(new LineaUserProtocolError("/v1/x", undefined).message).toBe(
      "Invalid response from /v1/x"
    )
    const cause = failure(z.object({ id: z.string() }), { id: 1 })
    expect(new LineaUserProtocolError("/v1/x", cause).message).toBe(
      "Invalid response from /v1/x (id)"
    )
  })
})
