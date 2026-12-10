import { z } from "zod"

/** Validates a {@link Timestamp}. */
export const timestampSchema = z.iso.datetime({ offset: true })

/**
 * ISO 8601 date-time string such as `2026-01-31T12:00:00Z`; a UTC offset is
 * allowed.
 */
export type Timestamp = z.infer<typeof timestampSchema>
