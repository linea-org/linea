import { z } from "zod"
import { publicErrorCodeSchema } from "./error-code"

/** Validates a {@link PublicError}. */
export const publicErrorSchema = z.strictObject({
  code: publicErrorCodeSchema,
  message: z.string().min(1),
})

/** Validates a {@link PublicErrorResponse}. */
export const publicErrorResponseSchema = z.strictObject({
  error: publicErrorSchema,
})

/** The `code` and developer-facing `message` of one failed call. */
export type PublicError = z.infer<typeof publicErrorSchema>
/** JSON body of every non-2xx response, `{ error: { code, message } }`. */
export type PublicErrorResponse = z.infer<typeof publicErrorResponseSchema>
