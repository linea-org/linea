import { describe, expect, it } from "vitest"
import { LineaConnectionAdminClient } from "./connection-admin-client.js"
import {
  environmentKey,
  sessionCookieValue,
  workspaceKey,
} from "./credentials.js"
import { Linea } from "../linea.js"

const malformed = [
  "line-break\r\nsecond-line",
  "line\nbreak",
  "carriage\rreturn",
  "null\0byte",
  "with space",
  "tab\tcharacter",
  "non-ascii-é",
]

function failure(run: () => unknown): Error {
  try {
    run()
  } catch (error) {
    if (error instanceof Error) return error
  }
  throw new Error("Expected the call to throw")
}

describe("credential format", () => {
  it("accepts keys made of letters, digits, underscores and hyphens", () => {
    expect(workspaceKey("lin_Abc-123_xyz").value).toBe("lin_Abc-123_xyz")
    expect(environmentKey("lin_env_Abc-123_xyz").value).toBe(
      "lin_env_Abc-123_xyz"
    )
  })

  it.each(malformed)("rejects a workspace key containing %j", (suffix) => {
    const value = `lin_${suffix}`
    const error = failure(() => workspaceKey(value))
    expect(error.message).not.toContain(value)
    expect(error.message).not.toContain(suffix)
  })

  it.each(malformed)("rejects an Environment key containing %j", (suffix) => {
    const value = `lin_env_${suffix}`
    const error = failure(() => environmentKey(value))
    expect(error.message).not.toContain(value)
    expect(error.message).not.toContain(suffix)
  })

  it("does not repeat a key that has the wrong prefix", () => {
    expect(
      failure(() => workspaceKey("wrong_prefix_value")).message
    ).not.toContain("wrong_prefix_value")
    expect(
      failure(() => environmentKey("wrong_prefix_value")).message
    ).not.toContain("wrong_prefix_value")
  })

  it("accepts an ordinary session cookie header value", () => {
    expect(sessionCookieValue("session=abc.def%3D; theme=dark")).toBe(
      "session=abc.def%3D; theme=dark"
    )
  })

  it.each(["a=b\r\nX-Other: 1", "a=b\nc", "a=b\0", "", "   "])(
    "rejects the session cookie %j without repeating it",
    (value) => {
      const error = failure(() => sessionCookieValue(value))
      expect(error.message).not.toContain(value.trim() || "\u0000unmatched")
    }
  )

  it("applies the same checks when a client is constructed", () => {
    const badKey = "lin_first-line\r\nsecond-line"
    expect(failure(() => new Linea({ apiKey: badKey })).message).not.toContain(
      "second-line"
    )
    const error = failure(
      () =>
        new LineaConnectionAdminClient({
          environmentId: "env_1",
          sessionCookie: "session=abc\r\nsecond-line",
        })
    )
    expect(error.message).not.toContain("second-line")
  })
})
