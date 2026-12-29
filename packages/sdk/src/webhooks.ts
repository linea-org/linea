import { createHmac, timingSafeEqual } from "node:crypto"
import type { EventType } from "@linealabs/protocol/events"
import { eventIdSchema } from "@linealabs/protocol/shared"
import {
  webhookEnvelopeSchema,
  type WebhookEnvelope,
} from "@linealabs/protocol/webhooks"
import {
  parseWebhook,
  type ReceivedWebhook,
} from "./events/received-webhook.js"

export type { EventType, WebhookEnvelope }

/**
 * The raw `body` bytes, the event id, timestamp and signature from the
 * request, the current and previous secrets, and the clock and tolerance to
 * check them against.
 */
export type VerifyWebhookOptions = {
  body: Uint8Array
  eventId: string
  timestamp: string
  signature: string
  currentSecret: string
  previousSecret: string | null
  previousSecretExpiresAt: Date | null
  now: Date
  timestampToleranceSeconds: number
}

/** Whether a webhook signature checked out, and which secret matched. */
export type WebhookSignatureVerification =
  { valid: true; secret: "current" | "previous" } | { valid: false }

/**
 * A webhook that passed verification. `envelope` is null for an event type
 * this SDK version does not know; accept it and do nothing.
 */
export type VerifiedWebhook = {
  valid: true
  secret: "current" | "previous"
  /** Null for an event type this version of the SDK does not know: accept it and do nothing. */
  envelope: WebhookEnvelope | null
}

/**
 * The result of {@link verifyWebhook}: a {@link VerifiedWebhook}, or invalid
 * with a `reason` such as `signature_invalid` or `body_invalid`.
 */
export type WebhookVerification =
  | VerifiedWebhook
  | {
      valid: false
      reason:
        | "signature_invalid"
        | "body_invalid"
        | "event_id_invalid"
        | "event_id_mismatch"
    }

function expectedSignature(
  secret: string,
  timestamp: string,
  eventId: string,
  body: Uint8Array
): Buffer {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${eventId}.`)
    .update(body)
    .digest()
}

function matches(
  signature: string,
  secret: string,
  timestamp: string,
  eventId: string,
  body: Uint8Array
): boolean {
  const match = /^v1=([a-f0-9]{64})$/.exec(signature)
  if (!match?.[1]) return false
  const received = Buffer.from(match[1], "hex")
  const expected = expectedSignature(secret, timestamp, eventId, body)
  return timingSafeEqual(received, expected)
}

/**
 * Checks a webhook's HMAC-SHA256 signature and timestamp, trying the previous
 * secret while a rotation is in progress.
 *
 * @throws {Error} `timestampToleranceSeconds` is not an integer from 1 to 300.
 */
export function verifyWebhookSignature(
  input: VerifyWebhookOptions
): WebhookSignatureVerification {
  if (
    !Number.isInteger(input.timestampToleranceSeconds) ||
    input.timestampToleranceSeconds < 1 ||
    input.timestampToleranceSeconds > 300
  ) {
    throw new Error("Timestamp tolerance must be between 1 and 300 seconds")
  }
  const timestampSeconds = Number(input.timestamp)
  if (!Number.isInteger(timestampSeconds)) return { valid: false }
  const ageSeconds = Math.abs(input.now.getTime() / 1_000 - timestampSeconds)
  if (ageSeconds > input.timestampToleranceSeconds) return { valid: false }
  if (
    matches(
      input.signature,
      input.currentSecret,
      input.timestamp,
      input.eventId,
      input.body
    )
  ) {
    return { valid: true, secret: "current" }
  }
  if (
    input.previousSecret &&
    input.previousSecretExpiresAt &&
    input.previousSecretExpiresAt >= input.now &&
    matches(
      input.signature,
      input.previousSecret,
      input.timestamp,
      input.eventId,
      input.body
    )
  ) {
    return { valid: true, secret: "previous" }
  }
  return { valid: false }
}

/**
 * Verifies a webhook and parses its body, in one call, for use in a webhook
 * endpoint.
 *
 * Pass the raw bytes: a re-serialised body no longer matches the signature.
 *
 * @throws {Error} `timestampToleranceSeconds` is not an integer from 1 to 300.
 *
 * @example
 * const webhook = verifyWebhook({
 *   body: new Uint8Array(await request.arrayBuffer()),
 *   eventId, timestamp, signature, // from the request headers
 *   currentSecret: process.env.LINEA_WEBHOOK_SECRET!,
 *   previousSecret: null,
 *   previousSecretExpiresAt: null,
 *   now: new Date(),
 *   timestampToleranceSeconds: 300,
 * })
 * if (!webhook.valid) return new Response(null, { status: 400 })
 * if (webhook.envelope) await handle(webhook.envelope)
 */
export function verifyWebhook(
  input: VerifyWebhookOptions
): WebhookVerification {
  if (!eventIdSchema.safeParse(input.eventId).success) {
    return { valid: false, reason: "event_id_invalid" }
  }
  const signature = verifyWebhookSignature(input)
  if (!signature.valid) return { valid: false, reason: "signature_invalid" }
  let received: ReceivedWebhook
  try {
    received = parseWebhook(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(input.body))
    )
  } catch {
    return { valid: false, reason: "body_invalid" }
  }
  if (received.id !== input.eventId) {
    return { valid: false, reason: "event_id_mismatch" }
  }
  return {
    valid: true,
    secret: signature.secret,
    envelope: received.envelope,
  }
}

/**
 * A standard `Request`, or the headers and raw body of a request from a
 * framework that does not give you one. Header names match in any case.
 */
export type WebhookRequest =
  | Request
  | {
      headers: Headers | Record<string, string | string[] | undefined>
      body: Uint8Array | string
    }

/** The secrets and clock {@link verifyWebhookRequest} checks a request against. */
export type VerifyWebhookRequestOptions = {
  /** The endpoint's signing secret. */
  secret: string
  /** The secret a rotation replaced, accepted until `expiresAt`. */
  previousSecret?: { secret: string; expiresAt: Date }
  /** Defaults to the current time. */
  now?: Date
  /** How far the request's timestamp may be from `now`, from 1 to 300. Defaults to 300. */
  timestampToleranceSeconds?: number
}

function headerValue(
  headers: Headers | Record<string, string | string[] | undefined>,
  name: string
): string {
  if (typeof headers.get === "function") return headers.get(name) ?? ""
  const entries: [string, unknown][] = Object.entries(headers)
  const value = entries.find(([key]) => key.toLowerCase() === name)?.[1]
  return typeof value === "string" ? value : ""
}

/**
 * {@link verifyWebhook} for a whole request: reads the signature headers and
 * the raw body itself. It consumes the body of a `Request`.
 *
 * A missing header makes the result invalid.
 *
 * @throws {Error} `secret` is empty, the `Request` body was already read, or
 * `timestampToleranceSeconds` is not an integer from 1 to 300.
 *
 * @example
 * const webhook = await verifyWebhookRequest(request, {
 *   secret: process.env.LINEA_WEBHOOK_SECRET!,
 * })
 * if (!webhook.valid) return new Response(null, { status: 400 })
 * if (webhook.envelope) await handle(webhook.envelope)
 */
export async function verifyWebhookRequest(
  request: WebhookRequest,
  options: VerifyWebhookRequestOptions
): Promise<WebhookVerification> {
  if (!options.secret) throw new Error("A webhook secret is required")
  let body: Uint8Array
  if ("arrayBuffer" in request) {
    body = new Uint8Array(await request.arrayBuffer())
  } else {
    body =
      typeof request.body === "string"
        ? new TextEncoder().encode(request.body)
        : request.body
  }
  return verifyWebhook({
    body,
    eventId: headerValue(request.headers, "x-linea-event-id"),
    timestamp: headerValue(request.headers, "x-linea-timestamp"),
    signature: headerValue(request.headers, "x-linea-signature"),
    currentSecret: options.secret,
    previousSecret: options.previousSecret?.secret ?? null,
    previousSecretExpiresAt: options.previousSecret?.expiresAt ?? null,
    now: options.now ?? new Date(),
    timestampToleranceSeconds: options.timestampToleranceSeconds ?? 300,
  })
}

/**
 * A function for each event type you act on; its argument is that event, with
 * its own `data`.
 */
export type WebhookHandlers = {
  [Type in EventType]?: (
    event: Extract<WebhookEnvelope, { type: Type }>
  ) => unknown
}

/**
 * Calls the handler for a verified event's type and waits for it. An event with
 * no handler does nothing, and so does the null `envelope` of a type this
 * version of the SDK does not know.
 *
 * What a handler throws is thrown on, so your endpoint answers with an error and
 * Linea retries the delivery.
 *
 * @example
 * import {
 *   routeWebhookEvent,
 *   type VerifiedWebhook,
 * } from "@linealabs/sdk/webhooks"
 *
 * export function handleVerified({ envelope }: VerifiedWebhook) {
 *   return routeWebhookEvent(envelope, {
 *     "approval_request.created": ({ data }) =>
 *       console.log(data.approvalRequestId, data.reviewUrl),
 *     "execution.failed": ({ data }) => console.log(data.executionId),
 *   })
 * }
 */
export async function routeWebhookEvent(
  envelope: WebhookEnvelope | null,
  handlers: WebhookHandlers
): Promise<void> {
  if (!envelope) return
  // TypeScript cannot tie the looked-up handler to this envelope's type.
  const handler = handlers[envelope.type] as
    ((event: WebhookEnvelope) => unknown) | undefined
  await handler?.(envelope)
}

/** The headers and body of a signed test webhook. */
export type SignedWebhook = {
  headers: Record<string, string>
  body: string
}

/**
 * Signs an event the way Linea does, to test a webhook endpoint without one
 * being registered.
 *
 * @throws {Error} `secret` is empty or `event` is not a valid
 * {@link WebhookEnvelope}.
 *
 * @example
 * const { headers, body } = signTestWebhook({
 *   event: envelope,
 *   secret: "test-secret",
 * })
 * const request = new Request("http://localhost/webhooks", {
 *   method: "POST",
 *   headers,
 *   body,
 * })
 */
export function signTestWebhook({
  event,
  secret,
  now = new Date(),
}: {
  event: WebhookEnvelope
  secret: string
  now?: Date
}): SignedWebhook {
  if (!secret) throw new Error("A webhook secret is required")
  const envelope = webhookEnvelopeSchema.parse(event)
  const body = JSON.stringify(envelope)
  const timestamp = String(Math.floor(now.getTime() / 1_000))
  const signature = expectedSignature(
    secret,
    timestamp,
    envelope.id,
    new TextEncoder().encode(body)
  ).toString("hex")
  return {
    headers: {
      "content-type": "application/json",
      "x-linea-event-id": envelope.id,
      "x-linea-timestamp": timestamp,
      "x-linea-signature": `v1=${signature}`,
    },
    body,
  }
}
