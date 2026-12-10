import { describe, expect, it } from "vitest"
import { LineaNetworkError } from "./errors.js"
import { LineaUserNetworkError } from "../user/errors.js"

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
