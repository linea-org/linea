import { z } from "zod"

/**
 * Zod schema for an opaque pagination cursor. Pass back exactly what a
 * previous page returned in `nextCursor`.
 */
export const cursorSchema = z
  .string()
  .min(1)
  .max(2048)
  .regex(/^[A-Za-z0-9_-]+$/)
/**
 * Zod schema for an opaque position in the event stream. Same shape as
 * `cursorSchema`.
 */
export const eventCursorSchema = cursorSchema

/**
 * Opaque pagination cursor. Treat it as a string you only echo back, never
 * parse.
 */
export type Cursor = z.infer<typeof cursorSchema>
/**
 * Opaque position in the event stream. Treat it as a string you only echo back.
 */
export type EventCursor = z.infer<typeof eventCursorSchema>
