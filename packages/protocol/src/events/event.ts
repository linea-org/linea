import { z } from "zod"

/**
 * Every event type the platform emits, shared by the event stream and webhook
 * deliveries.
 */
export const eventTypes = [
  "execution.completed",
  "execution.failed",
  "approval_request.created",
  "approval_request.decided",
  "approval_request.cancelled",
  "action_intent.executed",
  "action_intent.failed",
  "connection.revoked",
] as const

/**
 * Zod enum of the event types; use it to validate a type received over the
 * stream or in a webhook.
 */
export const eventTypeSchema = z.enum(eventTypes)

/**
 * Union of event type names such as `"execution.completed"` or
 * `"approval_request.created"`.
 */
export type EventType = z.infer<typeof eventTypeSchema>
