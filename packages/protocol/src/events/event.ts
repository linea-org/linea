import { z } from "zod"

/** Every {@link EventType}, in documentation order. */
export const eventTypes = [
  "execution.completed",
  "execution.failed",
  "execution.cancelled",
  "approval_request.created",
  "approval_request.decided",
  "approval_request.cancelled",
  "action_intent.executed",
  "action_intent.failed",
  "connection.revoked",
] as const

/** Validates an {@link EventType}. */
export const eventTypeSchema = z.enum(eventTypes)

/**
 * Name of an event, such as `execution.completed` or
 * `approval_request.created`. The event stream and webhooks use the same
 * names.
 */
export type EventType = z.infer<typeof eventTypeSchema>
