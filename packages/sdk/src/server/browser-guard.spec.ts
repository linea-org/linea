import { afterEach, describe, expect, it, vi } from "vitest"
import { Linea } from "../linea.js"
import { LineaConnectionAdminClient } from "./connection-admin-client.js"
import { environmentKey } from "./credentials.js"
import { LineaEnvironmentClient } from "./environment-client.js"

function pretendToBeABrowser(): void {
  vi.stubGlobal("window", { document: {} })
  vi.stubGlobal("document", {})
  vi.stubGlobal("navigator", { userAgent: "test-browser" })
}

const constructors = {
  Linea: (allow?: boolean) =>
    new Linea({ apiKey: "lin_test", dangerouslyAllowBrowser: allow }),
  LineaEnvironmentClient: (allow?: boolean) =>
    new LineaEnvironmentClient({
      environmentId: "env_1",
      environmentKey: environmentKey("lin_env_test"),
      dangerouslyAllowBrowser: allow,
    }),
  LineaConnectionAdminClient: (allow?: boolean) =>
    new LineaConnectionAdminClient({
      environmentId: "env_1",
      sessionCookie: "session=test",
      dangerouslyAllowBrowser: allow,
    }),
}

describe("server-only clients in a browser", () => {
  afterEach(() => vi.unstubAllGlobals())

  describe.each(Object.entries(constructors))("%s", (name, construct) => {
    it("is constructed normally outside a browser", () => {
      expect(() => construct()).not.toThrow()
    })

    it("refuses to be constructed in a browser", () => {
      pretendToBeABrowser()
      expect(() => construct()).toThrow(/server-side/)
      expect(() => construct()).toThrow(name)
      expect(() => construct(false)).toThrow(/server-side/)
    })

    it("can be constructed in a browser when the caller opts in", () => {
      pretendToBeABrowser()
      expect(() => construct(true)).not.toThrow()
    })
  })

  it("does not mistake a server runtime that defines `window` for a browser", () => {
    vi.stubGlobal("window", globalThis)
    expect(() => constructors.Linea()).not.toThrow()
  })
})
