import { z } from "zod"

/**
 * Every scope an Environment key can carry. A key grants only the scopes it
 * was created with.
 */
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

/** Zod enum of Environment key scopes. */
export const environmentKeyScopeSchema = z.enum(environmentKeyScopes)

/** One permission on an Environment key, for example `"executions:start"`. */
export type EnvironmentKeyScope = z.infer<typeof environmentKeyScopeSchema>
