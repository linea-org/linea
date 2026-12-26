import { createHmac } from "node:crypto"
import type { IncomingHttpHeaders } from "node:http"
import { describe, expect, it } from "vitest"
import {
  signTestWebhook,
  verifyWebhookRequest,
  type WebhookEnvelope,
} from "./webhooks.js"

const secret = "test-secret"
const now = new Date("2026-09-18T12:00:00.000Z")
const event: WebhookEnvelope = {
  id: "event-1",
  type: "execution.completed",
  version: 1,
  createdAt: now.toISOString(),
  environmentId: "environment-1",
  data: {
    executionId: "00000000-0000-4000-8000-000000000001",
    status: "succeeded",
  },
}

function request(signed = signTestWebhook({ event, secret, now })): Request {
  return new Request("http://localhost/webhooks", { method: "POST", ...signed })
}

const verified = { valid: true, secret: "current", envelope: event }

describe("signTestWebhook", () => {
  it("signs the way the platform does, with a timestamp in seconds", () => {
    const { headers, body } = signTestWebhook({ event, secret, now })

    const timestamp = String(now.getTime() / 1_000)
    const digest = createHmac("sha256", secret)
      .update(`${timestamp}.event-1.${body}`)
      .digest("hex")
    expect(headers).toEqual({
      "content-type": "application/json",
      "x-linea-event-id": "event-1",
      "x-linea-timestamp": timestamp,
      "x-linea-signature": `v1=${digest}`,
    })
    expect(JSON.parse(body)).toEqual(event)
  })

  it("refuses an empty secret", () => {
    expect(() => signTestWebhook({ event, secret: "" })).toThrow("secret")
  })

  it("refuses an event that is not a webhook envelope", () => {
    const invalid = { ...event, data: { executionId: "not-a-uuid" } }

    expect(() =>
      signTestWebhook({ event: invalid as WebhookEnvelope, secret })
    ).toThrow()
  })
})

describe("verifyWebhookRequest", () => {
  it("verifies a Request", async () => {
    expect(await verifyWebhookRequest(request(), { secret, now })).toEqual(
      verified
    )
  })

  it("defaults the clock to now", async () => {
    const signed = signTestWebhook({ event, secret })

    expect(await verifyWebhookRequest(request(signed), { secret })).toEqual(
      verified
    )
  })

  it("verifies Node headers with a raw body", async () => {
    const { headers, body } = signTestWebhook({ event, secret, now })
    const incoming: IncomingHttpHeaders = headers

    expect(
      await verifyWebhookRequest(
        { headers: incoming, body: Buffer.from(body) },
        { secret, now }
      )
    ).toEqual(verified)
  })

  it("matches header names in any case and takes a string body", async () => {
    const { headers, body } = signTestWebhook({ event, secret, now })
    const shouted = Object.fromEntries(
      Object.entries(headers).map(([name, value]) => [
        name.toUpperCase(),
        value,
      ])
    )

    expect(
      await verifyWebhookRequest({ headers: shouted, body }, { secret, now })
    ).toEqual(verified)
  })

  it("accepts the previous secret until it expires", async () => {
    const options = (expiresAt: Date) => ({
      secret: "rotated",
      previousSecret: { secret, expiresAt },
      now,
    })

    expect(await verifyWebhookRequest(request(), options(now))).toMatchObject({
      valid: true,
      secret: "previous",
    })
    expect(
      await verifyWebhookRequest(
        request(),
        options(new Date(now.getTime() - 1))
      )
    ).toEqual({ valid: false, reason: "signature_invalid" })
  })

  it("rejects an old timestamp", async () => {
    const later = new Date(now.getTime() + 301_000)

    expect(
      await verifyWebhookRequest(request(), { secret, now: later })
    ).toEqual({ valid: false, reason: "signature_invalid" })
  })

  it.each([
    ["x-linea-event-id", "event_id_invalid"],
    ["x-linea-timestamp", "signature_invalid"],
    ["x-linea-signature", "signature_invalid"],
  ])("rejects a request without %s", async (name, reason) => {
    const incoming = request()
    incoming.headers.delete(name)

    expect(await verifyWebhookRequest(incoming, { secret, now })).toEqual({
      valid: false,
      reason,
    })
  })

  it("refuses an empty secret", async () => {
    await expect(
      verifyWebhookRequest(request(), { secret: "" })
    ).rejects.toThrow("secret")
  })
})
