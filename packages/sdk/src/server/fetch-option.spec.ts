import { describe, expect, it } from "vitest"
import { Linea } from "../linea.js"
import { environmentKey } from "./credentials.js"
import { LineaEnvironment } from "./environment.js"
import { LineaOperator } from "./operator.js"

const baseUrl = "https://linea.invalid"
const environmentId = "00000000-0000-4000-8000-000000000001"

function recorder() {
  const urls: string[] = []
  const fetch: typeof globalThis.fetch = async (input) => {
    urls.push(input instanceof Request ? input.url : String(input))
    return new Response(
      JSON.stringify({ error: { code: "scope_denied", message: "no" } }),
      { status: 403 }
    )
  }
  return { urls, fetch }
}

describe("the fetch option of the server clients", () => {
  it("carries every Linea request", async () => {
    const { urls, fetch } = recorder()
    const linea = new Linea({ apiKey: "lin_key", baseUrl, fetch })

    await expect(linea.executions.get("run")).rejects.toThrow()
    await expect(linea.auditEvents.list()).rejects.toThrow()

    expect(urls).toHaveLength(2)
    expect(urls.every((url) => url.startsWith(baseUrl))).toBe(true)
  })

  it("carries LineaEnvironment requests", async () => {
    const { urls, fetch } = recorder()
    const environment = new LineaEnvironment({
      environmentId,
      environmentKey: environmentKey("lin_env_key"),
      baseUrl,
      fetch,
    })

    await expect(environment.conversations.list()).rejects.toThrow()

    expect(urls).toHaveLength(1)
  })

  it("carries LineaOperator requests", async () => {
    const { urls, fetch } = recorder()
    const operator = new LineaOperator({
      environmentId,
      apiKey: "lin_key",
      baseUrl,
      fetch,
    })

    await expect(operator.connections.list()).rejects.toThrow()

    expect(urls).toHaveLength(1)
  })
})
