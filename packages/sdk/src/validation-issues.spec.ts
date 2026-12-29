import { getEnvironmentExecutionOperation } from "@linealabs/protocol/operations"
import { describe, expect, it, vi } from "vitest"
import { request } from "./http/fetch-client.js"
import { ServerTransport } from "./server/transport.js"
import { parseErrorResponse } from "./user/transport.js"

const issues = [{ path: "input.items[0]", message: "Required" }]

function refusal(extra: object = { issues }): Response {
  const error = {
    code: "validation_failed",
    message: "Request validation failed",
    ...extra,
  }
  return new Response(JSON.stringify({ error }), {
    status: 400,
    headers: { "content-type": "application/json" },
  })
}

const answering = (response: Response) =>
  vi.fn<typeof fetch>().mockResolvedValue(response)

const clients: [string, (response: Response) => Promise<unknown>][] = [
  [
    "a workspace call",
    (response) =>
      request({
        baseUrl: "https://api.example",
        apiKey: "lin_test",
        method: "GET",
        path: "/signals",
        fetch: answering(response),
      }),
  ],
  [
    "an Environment call",
    (response) =>
      new ServerTransport(
        "https://api.example",
        "lin_env_secret",
        answering(response)
      ).execute(getEnvironmentExecutionOperation, {
        path: { executionId: "00000000-0000-4000-8000-000000000001" },
      }),
  ],
  [
    "an End User call",
    async (response) => {
      throw await parseErrorResponse(response, "/v1/user/executions")
    },
  ],
]

describe.each(clients)("%s refused by validation", (_name, call) => {
  it("names the fields that failed", async () => {
    await expect(call(refusal())).rejects.toMatchObject({
      code: "validation_failed",
      issues,
    })
  })

  it("leaves issues undefined when the API sends none", async () => {
    await expect(call(refusal({}))).rejects.toMatchObject({
      code: "validation_failed",
      issues: undefined,
    })
  })

  it.each<[string, unknown]>([
    ["an issue with an empty message", [...issues, { path: "", message: "" }]],
    ["an issue without a path", [{ message: "Required" }]],
    ["issues that are not a list", "Required"],
  ])("drops %s and keeps the code and message", async (_case, malformed) => {
    await expect(call(refusal({ issues: malformed }))).rejects.toMatchObject({
      code: "validation_failed",
      message: expect.stringContaining("Request validation failed") as string,
      issues: undefined,
    })
  })

  it("reads an error carrying a field it does not know", async () => {
    await expect(
      call(refusal({ issues, hint: "added later" }))
    ).rejects.toMatchObject({ code: "validation_failed", issues })
  })
})
