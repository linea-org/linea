import { z } from "zod"

/** Lists every {@link WorkspaceKeyScope} a workspace API key can carry. */
export const workspaceKeyScopes = [
  "workflows:read",
  "workflows:write",
  "workflows:publish",
  "applications:read",
  "executions:read",
  "executions:start",
  "signals:read",
  "signals:write",
  "regressions:read",
  "regressions:write",
  "audit:read",
  "connections:admin",
] as const

/** Validates a {@link WorkspaceKeyScope}. */
export const workspaceKeyScopeSchema = z.enum(workspaceKeyScopes)

/**
 * One permission on a workspace API key, such as `workflows:read` or
 * `connections:admin`. A key can do only what its scopes allow.
 */
export type WorkspaceKeyScope = z.infer<typeof workspaceKeyScopeSchema>
