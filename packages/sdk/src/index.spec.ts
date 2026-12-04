import { describe, expect, it } from "vitest"
import * as sdk from "./index.js"
import type { ReceivedWebhookDelivery } from "./index.js"
import * as server from "./server.js"

describe("public SDK surface", () => {
  it("does not export nextExecutionsCursor", () => {
    expect(sdk).not.toHaveProperty("nextExecutionsCursor")
    expect(server).not.toHaveProperty("nextExecutionsCursor")
  })

  it("exports ReceivedWebhookDelivery whose envelope may be null", () => {
    const envelope: ReceivedWebhookDelivery["envelope"] = null
    expect(envelope).toBeNull()
  })
})
