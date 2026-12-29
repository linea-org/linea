import { describe, expect, it } from "vitest"
import { formatIssuePath } from "./issue-path.js"

describe("formatIssuePath", () => {
  it.each<[PropertyKey[], string]>([
    [["input", "items", 0, "name"], "input.items[0].name"],
    [["items", 0, 1], "items[0][1]"],
    [[0], "[0]"],
    [[], ""],
  ])("writes %j as %j", (path, written) => {
    expect(formatIssuePath(path)).toBe(written)
  })
})
