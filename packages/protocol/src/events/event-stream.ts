import { z } from "zod"
import { conversationIdSchema } from "../shared/identifier"
import { eventTypeSchema } from "./event"

/**
 * Validates an {@link EventStreamQuery}; a lone `eventType` string counts as a
 * one-item list.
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

/** Narrows the event stream to one Conversation and up to eight event types. */
export type EventStreamQuery = z.infer<typeof eventStreamQuerySchema>
