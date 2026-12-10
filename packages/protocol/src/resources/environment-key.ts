import { z } from "zod"

/** Lists every {@link EnvironmentKeyScope} an Environment key can carry. */
export const environmentKeyScopes = [
  "subjects:provision",
  "executions:read",
  "executions:start",
  "executions:cancel",
  "conversations:read",
  "conversations:write",
  "events:read",
  "audit:read",
  "webhooks:read",
] as const

/** Validates an {@link EnvironmentKeyScope}. */
export const environmentKeyScopeSchema = z.enum(environmentKeyScopes)

/**
 * One permission on an Environment key, such as `executions:start`. A key can
 * do only what its scopes allow.
 */
export type EnvironmentKeyScope = z.infer<typeof environmentKeyScopeSchema>
