import { z } from "zod"
import { environmentIdSchema, eventIdSchema } from "../shared/identifier"
import { jsonValueSchema } from "../shared/json-value"
import { timestampSchema } from "../shared/timestamp"
import { eventTypeSchema } from "./event"

/**
 * Zod schema for one event delivered over the end-user event stream: id, type,
 * creation time, Environment and a JSON `data` payload.
 */
export const eventEnvelopeSchema = z.strictObject({
  id: eventIdSchema,
  type: eventTypeSchema,
  version: z.literal(1),
  createdAt: timestampSchema,
  environmentId: environmentIdSchema,
  data: z.record(z.string(), jsonValueSchema),
})

/**
 * One event from the end-user event stream. Switch on `type` before reading
 * `data`.
 */
export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>
