import { describe, expect, it } from "vitest"
import { main } from "./main.js"
import { testContext } from "./test-support.js"

describe("usage", () => {
  it.each([
    [[]],
    [["run"]],
    [["run", "a", "b"]],
    [["run", "a", "--yes"]],
    [["dev", "start"]],
    [["dev", "--input", "{}"]],
    [["run", "a", "--unknown"]],
    [["deploy"]],
  ])("exits 2 for %j", async (args) => {
    const { context, err } = testContext()

    expect(await main(context, args)).toBe(2)
    expect(err.join()).toContain("Usage:")
  })

  it("prints the usage and exits 0 for --help", async () => {
    const { context, out } = testContext()

    expect(await main(context, ["--help"])).toBe(0)
    expect(out.join()).toContain("linea dev reset")
  })
})
