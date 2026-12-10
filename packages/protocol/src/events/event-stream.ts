import { z } from "zod"
import { conversationIdSchema } from "../shared/identifier"
import { eventTypeSchema } from "./event"

/**
 * Zod schema for the event stream query string. Optionally narrows the stream
 * to one Conversation and up to eight event types.
 */
export const eventStreamQuerySchema = z.strictObject({
  conversationId: conversationIdSchema.optional(),
  eventType: z
    .preprocess(
      (value) => (typeof value === "string" ? [value] : value),
      z.array(eventTypeSchema).min(1).max(8)
    )
    .optional(),
})

/**
 * Filters accepted by the end-user event stream: an optional `conversationId`
 * and `eventType` list.
 */
export type EventStreamQuery = z.infer<typeof eventStreamQuerySchema>
