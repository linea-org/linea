import { describe, expect, expectTypeOf, it, vi } from "vitest"
import { routeWebhookEvent, type WebhookEnvelope } from "./webhooks.js"

const failed: WebhookEnvelope = {
  id: "event-1",
  type: "execution.failed",
  version: 1,
  createdAt: "2026-09-18T12:00:00.000Z",
  environmentId: "environment-1",
  data: {
    executionId: "00000000-0000-4000-8000-000000000001",
    status: "failed",
  },
}

describe("routeWebhookEvent", () => {
  it("calls only the handler for the event's type", async () => {
    const onFailed = vi.fn()
    const onCompleted = vi.fn()

    await routeWebhookEvent(failed, {
      "execution.failed": onFailed,
      "execution.completed": onCompleted,
    })

    expect(onFailed).toHaveBeenCalledExactlyOnceWith(failed)
    expect(onCompleted).not.toHaveBeenCalled()
  })

  it("does nothing for an event without a handler or an unknown one", async () => {
    const onCompleted = vi.fn()
    const handlers = { "execution.completed": onCompleted }

    await routeWebhookEvent(failed, handlers)
    await routeWebhookEvent(null, handlers)

    expect(onCompleted).not.toHaveBeenCalled()
  })

  it("waits for the handler and passes on what it throws", async () => {
    const handled = routeWebhookEvent(failed, {
      "execution.failed": async () => {
        await Promise.resolve()
        throw new Error("database is down")
      },
    })

    await expect(handled).rejects.toThrow("database is down")
  })

  it("types each handler with its own data", async () => {
    await routeWebhookEvent(failed, {
      "connection.revoked": ({ data }) => {
        expectTypeOf(data).toEqualTypeOf<{ connectionId: string }>()
      },
    })
    await routeWebhookEvent(failed, {
      // @ts-expect-error not an event type
      "execution.started": () => undefined,
    })
  })
})
