import { z } from "zod"

/** Header that carries the {@link IdempotencyKey}, `idempotency-key`. */
export const idempotencyHeaderName = "idempotency-key"
/**
 * Validates an {@link IdempotencyKey}: 1 to 255 printable ASCII characters, no
 * spaces.
 */
export const idempotencyKeySchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[!-~]+$/)
/** Validates the {@link IdempotencyHeaders} object. */
export const idempotencyHeadersSchema = z.strictObject({
  [idempotencyHeaderName]: idempotencyKeySchema,
})

/**
 * Caller-chosen string that makes a retried mutation take effect once. Reuse
 * it for a retry; use a new one for a new action.
 */
export type IdempotencyKey = z.infer<typeof idempotencyKeySchema>
/** Request headers `{ "idempotency-key": string }` for a mutating call. */
export type IdempotencyHeaders = z.infer<typeof idempotencyHeadersSchema>
