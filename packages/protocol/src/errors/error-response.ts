import { z } from "zod"
import { publicErrorCodeSchema } from "./error-code"

/** Validates a {@link PublicIssue}. */
export const publicIssueSchema = z.strictObject({
  path: z.string(),
  message: z.string().min(1),
})

/** Validates a {@link PublicError}. */
export const publicErrorSchema = z.strictObject({
  code: publicErrorCodeSchema,
  message: z.string().min(1),
  issues: z.array(publicIssueSchema).optional(),
})

/** Validates a {@link PublicErrorResponse}. */
export const publicErrorResponseSchema = z.strictObject({
  error: publicErrorSchema,
})

/**
 * One field that failed validation. `path` reads like `input.items[0].name` and
 * is empty for the whole body or query.
 */
export type PublicIssue = z.infer<typeof publicIssueSchema>
/**
 * The `code` and developer-facing `message` of a failed call, with `issues` when
 * the API can name the fields.
 */
export type PublicError = z.infer<typeof publicErrorSchema>
/** JSON body of every non-2xx response, `{ error: { code, message, issues? } }`. */
export type PublicErrorResponse = z.infer<typeof publicErrorResponseSchema>
