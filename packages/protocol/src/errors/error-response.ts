import { z } from "zod"
import { publicErrorCodeSchema } from "./error-code"

/**
 * Zod schema for the error object inside an error response: a machine-readable
 * `code` plus a human-readable `message`.
 */
export const publicErrorSchema = z.strictObject({
  code: publicErrorCodeSchema,
  message: z.string().min(1),
})

/**
 * Zod schema for the JSON body of every non-2xx API response, `{ error: {
 * code, message } }`.
 */
export const publicErrorResponseSchema = z.strictObject({
  error: publicErrorSchema,
})

/** The `code` and `message` pair describing one API failure. */
export type PublicError = z.infer<typeof publicErrorSchema>
/** Full JSON body of an API error response, `{ error: PublicError }`. */
export type PublicErrorResponse = z.infer<typeof publicErrorResponseSchema>
