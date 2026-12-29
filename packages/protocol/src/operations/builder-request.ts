import { z } from "zod"

export const emptySchema = z.strictObject({})
export const authorizationSchema = z.strictObject({
  authorization: z.string().startsWith("Bearer "),
})
export const builderErrors = [
  "validation_failed",
  "authentication_failed",
  "scope_denied",
  "resource_not_found",
  "rate_limited",
  "conflict",
  "unprocessable",
  "payload_too_large",
  "internal_error",
] as const
