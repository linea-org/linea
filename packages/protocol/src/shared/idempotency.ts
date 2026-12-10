import { z } from "zod"

/**
 * Name of the HTTP header that carries an idempotency key, `idempotency-key`.
 */
export const idempotencyHeaderName = "idempotency-key"
/**
 * Zod schema for an idempotency key: 1 to 255 printable ASCII characters with
 * no spaces.
 */
export const idempotencyKeySchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[!-~]+$/)
/**
 * Zod schema for the headers object holding the idempotency key on a mutating
 * request.
 */
export const idempotencyHeadersSchema = z.strictObject({
  [idempotencyHeaderName]: idempotencyKeySchema,
})

/**
 * Caller-chosen key that makes a retried mutation safe: repeating a request
 * with the same key returns the original result instead of acting twice.
 */
export type IdempotencyKey = z.infer<typeof idempotencyKeySchema>
/** Headers object `{ "idempotency-key": string }` sent on mutating requests. */
export type IdempotencyHeaders = z.infer<typeof idempotencyHeadersSchema>
