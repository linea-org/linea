import { createHmac, timingSafeEqual } from "node:crypto"
import { eventIdSchema } from "@linealabs/protocol/shared"
import type { WebhookEnvelope } from "@linealabs/protocol/webhooks"
import {
  parseWebhook,
  type ReceivedWebhook,
} from "./events/received-webhook.js"

/** Raw request bytes and headers for HMAC verification. `body` must be the
 * exact bytes received — do not re-serialize JSON first. */
export type VerifyWebhookSignatureInput = {
  body: Uint8Array
  eventId: string
  timestamp: string
  signature: string
  currentSecret: string
  previousSecret: string | null
  previousSecretExpiresAt: Date | null
  now: Date
  /** Inclusive age window in seconds. Must be an integer from 1 to 300. */
  timestampToleranceSeconds: number
}

/** Signature check only: no envelope parse. `valid: false` has no reason field. */
export type WebhookVerificationResult =
  { valid: true; secret: "current" | "previous" } | { valid: false }

/** Successful `verifyWebhook` result. */
export type VerifiedWebhook = {
  valid: true
  secret: "current" | "previous"
  /** Null for an event type this version of the SDK does not know: accept it and do nothing. */
  envelope: WebhookEnvelope | null
}

/** Result of `verifyWebhook`: either a parsed envelope or a reason the delivery was rejected. */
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

/** Checks `v1=` HMAC signatures against current and unexpired previous secrets.
 * Does not parse the body. */
export function verifyWebhookSignature(
  input: VerifyWebhookSignatureInput
): WebhookVerificationResult {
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

/** Verifies the signature and parses the body. Unknown event types succeed with
 * `envelope: null` — accept them and do nothing. */
export function verifyWebhook(
  input: VerifyWebhookSignatureInput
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
