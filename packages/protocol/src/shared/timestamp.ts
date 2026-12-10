import { z } from "zod"

/** Zod schema for an ISO 8601 date-time string, with a UTC offset allowed. */
export const timestampSchema = z.iso.datetime({ offset: true })

/** ISO 8601 date-time string such as `"2026-01-31T12:00:00Z"`. */
export type Timestamp = z.infer<typeof timestampSchema>
