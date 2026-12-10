import { describe, expect, it } from "vitest"
import { workspaceKeyScopeSchema, workspaceKeyScopes } from "../src/resources"
import { operationRegistry } from "../src/registry"

const keyCallable = [
  "listEnvironmentConnections",
  "getConnectionAuthorities",
  "grantConnectionAccess",
]
const sessionOnly = [
  "createGithubInstallationConnection",
  "revokeConnectionAccess",
  "assignConnectionReviewer",
  "revokeConnectionReviewer",
  "revokeSharedConnection",
]

function find(operationId: string) {
  const operation = operationRegistry.find(
    (candidate) => candidate.operationId === operationId
  )
  if (!operation) throw new Error(`Unknown operation: ${operationId}`)
  return operation
}

function authOf(operationId: string) {
  return find(operationId).auth
}

describe("connection admin authentication", () => {
  it("lists connections:admin as a workspace key scope", () => {
    expect(workspaceKeyScopes).toContain("connections:admin")
    expect(workspaceKeyScopeSchema.parse("connections:admin")).toBe(
      "connections:admin"
    )
  })

  it.each(keyCallable)("accepts a connections:admin key for %s", (id) => {
    expect(authOf(id)).toEqual({
      kind: "workspace_key",
      scopes: ["connections:admin"],
    })
    expect(find(id)).toMatchObject({ alsoAcceptsWorkspaceSession: true })
  })

  it.each(sessionOnly)("keeps %s session-only", (id) => {
    expect(authOf(id)).toEqual({ kind: "workspace_session", scopes: [] })
    expect(find(id)).not.toHaveProperty("alsoAcceptsWorkspaceSession")
  })

  it("covers every Connection admin operation", () => {
    const admin = operationRegistry
      .filter(({ path }) =>
        path.startsWith("/v1/environments/{environmentId}/connections")
      )
      .map(({ operationId }) => operationId)
    expect(admin.sort()).toEqual([...keyCallable, ...sessionOnly].sort())
  })
})
