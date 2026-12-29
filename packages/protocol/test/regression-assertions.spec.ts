import { describe, expect, it } from "vitest"
import { updateRegressionCaseAssertionsSchema } from "../src/resources/regression"

const accepts = (assertions: unknown[]) =>
  updateRegressionCaseAssertionsSchema.safeParse({ assertions }).success

describe("regression case assertions", () => {
  it("accepts every assertion type, and none at all", () => {
    expect(
      accepts([
        { type: "contains", config: { value: "refund", target: "text" } },
        { type: "not_contains", config: { value: "sorry" } },
        { type: "regex", config: { pattern: "^ok", flags: "i" } },
        { type: "llm_judge", config: { rubric: "Answers the question." } },
      ])
    ).toBe(true)
    expect(accepts([])).toBe(true)
  })

  it.each([
    ["an unknown type", { type: "equals", config: { value: "a" } }],
    ["an empty value", { type: "contains", config: { value: "" } }],
    ["a missing rubric", { type: "llm_judge", config: {} }],
    [
      "a flag RE2 does not take",
      { type: "regex", config: { pattern: "a", flags: "g" } },
    ],
    [
      "a setting of another type",
      { type: "contains", config: { value: "a", rubric: "b" } },
    ],
  ])("rejects %s", (_, assertion) => {
    expect(accepts([assertion])).toBe(false)
  })
})
