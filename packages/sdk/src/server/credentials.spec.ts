import { describe, expect, it } from "vitest"
import { LineaOperator } from "./operator.js"
import { environmentKey, workspaceKey } from "./credentials.js"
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

  it("applies the same checks when a client is constructed", () => {
    const badKey = "lin_first-line\r\nsecond-line"
    expect(failure(() => new Linea({ apiKey: badKey })).message).not.toContain(
      "second-line"
    )
    const error = failure(
      () =>
        new LineaOperator({
          environmentId: "env_1",
          apiKey: badKey,
        })
    )
    expect(error.message).toMatch(/Workspace keys/)
    expect(error.message).not.toContain("second-line")
  })

  it("does not let an Environment key authenticate the Operator client", () => {
    expect(
      failure(
        () =>
          new LineaOperator({
            environmentId: "env_1",
            apiKey: "lin_env_secret",
          })
      ).message
    ).not.toContain("lin_env_secret")
  })
})
