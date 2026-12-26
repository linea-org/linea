import { describe, expect, it } from "vitest"
import * as sdk from "./index.js"
import type { ReceivedWebhookDelivery } from "./index.js"
import * as server from "./server.js"
import * as user from "./user.js"

describe("public SDK surface", () => {
  it("does not export nextExecutionsCursor", () => {
    expect(sdk).not.toHaveProperty("nextExecutionsCursor")
    expect(server).not.toHaveProperty("nextExecutionsCursor")
  })

  it("exports ReceivedWebhookDelivery whose envelope may be null", () => {
    const envelope: ReceivedWebhookDelivery["envelope"] = null
    expect(envelope).toBeNull()
  })

  it("exports the Execution error codes from every entry point", () => {
    for (const entry of [sdk, server, user]) {
      expect(entry.executionErrorCodes).toContain("approval_rejected")
      expect(entry.isExecutionErrorCode("later_code")).toBe(false)
    }
  })

  it("exports the error base class from every entry point", () => {
    expect(sdk.LineaError).toBe(server.LineaError)
    expect(user.LineaError).toBe(sdk.LineaError)
  })

  it("groups every client's methods under the same resource names", () => {
    const expectResources = (client: object, names: string[]) => {
      expect(Object.keys(client)).toEqual(expect.arrayContaining(names))
      for (const name of names) {
        expect(Object.getOwnPropertyDescriptor(client, name)?.value).toBeTypeOf(
          "object"
        )
      }
    }
    expectResources(new sdk.Linea({ apiKey: "lin_secret" }), [
      "auditEvents",
      "executions",
      "regressions",
      "signals",
      "workflows",
    ])
    expectResources(
      new sdk.LineaEnvironment({
        environmentId: "env",
        environmentKey: sdk.environmentKey("lin_env_secret"),
      }),
      [
        "auditEvents",
        "conversations",
        "executions",
        "subjects",
        "webhookDeliveries",
      ]
    )
    expectResources(
      new sdk.LineaOperator({ environmentId: "env", apiKey: "lin_secret" }),
      ["auditEvents", "connections"]
    )
    expectResources(new user.LineaUser({ environmentId: "env" }), [
      "approvalRequests",
      "auditEvents",
      "connections",
      "conversations",
      "events",
      "executions",
      "messages",
      "pendingActionIntents",
      "session",
    ])
  })
})
