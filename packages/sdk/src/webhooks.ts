import { createHmac, timingSafeEqual } from "node:crypto"
import { eventIdSchema } from "@linealabs/protocol/shared"
import type { WebhookEnvelope } from "@linealabs/protocol/webhooks"
import {
  parseWebhook,
  type ReceivedWebhook,
} from "./events/received-webhook.js"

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
