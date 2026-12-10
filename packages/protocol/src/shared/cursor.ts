import { z } from "zod"

/** Validates a {@link Cursor}: 1 to 2048 URL-safe characters. */
export const cursorSchema = z
  .string()
  .min(1)
  .max(2048)
  .regex(/^[A-Za-z0-9_-]+$/)
/** Validates an {@link EventCursor}. */
export const eventCursorSchema = cursorSchema

/**
 * Opaque position in a paginated list. Send it back as `cursor` unchanged;
 * never parse it.
 */
export type Cursor = z.infer<typeof cursorSchema>
/**
 * Opaque position in the event stream. Send it back unchanged; never parse it.
 */
export type EventCursor = z.infer<typeof eventCursorSchema>
