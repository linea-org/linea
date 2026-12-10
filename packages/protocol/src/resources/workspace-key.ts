import { z } from "zod"

/**
 * Every scope a workspace key can carry. A key grants only the scopes it was
 * created with.
 */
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

/** Zod enum of workspace key scopes. */
export const workspaceKeyScopeSchema = z.enum(workspaceKeyScopes)

/**
 * One permission on a workspace key, for example `"workflows:read"` or
 * `"connections:admin"`.
 */
export type WorkspaceKeyScope = z.infer<typeof workspaceKeyScopeSchema>
