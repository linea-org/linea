import { z } from "zod"
import { describe, expect, it } from "vitest"
import type { OperationDefinition } from "../src/operations"
import {
  createOperationRegistry,
  operationImpacts,
  registerOperation,
} from "../src/operations"
import { operationRegistry } from "../src/registry"

const request = {
  path: z.strictObject({}),
  query: z.strictObject({}),
  headers: z.strictObject({}),
  body: z.undefined(),
}

const response = { status: 200, body: z.strictObject({ ok: z.literal(true) }) }

function operation(
  operationId: string,
  method: OperationDefinition["method"],
  path: OperationDefinition["path"]
): OperationDefinition {
  return {
    operationId,
    method,
    path,
    plane: "control",
    auth: { kind: "environment_key", scopes: ["executions:read"] },
    request,
    response,
    errors: ["rate_limited"],
  }
}

describe("operation registry", () => {
  it("publishes the public protocol", () => {
    expect(operationRegistry.map(({ operationId }) => operationId)).toEqual([
      "listEnvironmentConnections",
      "createGithubInstallationConnection",
      "getConnectionAuthorities",
      "grantConnectionAccess",
      "revokeConnectionAccess",
      "assignConnectionReviewer",
      "revokeConnectionReviewer",
      "revokeSharedConnection",
      "listEnvironmentConnectorAuditEvents",
      "listWorkspaceConnectorAuditEvents",
      "listEndUserConnectorAuditEvents",
      "launchConnectionAuthorization",
      "startConnectionAuthorization",
      "getConnectionAuthorization",
      "listConnections",
      "getConnection",
      "startConnectionScopeUpgrade",
      "listConnectionUses",
      "revokeConnection",
      "startEndUserAuthorization",
      "exchangeEndUserAuthorization",
      "createEndUserSession",
      "refreshEndUserSession",
      "revokeEndUserSession",
      "provisionEnvironmentSubject",
      "createEnvironmentConversation",
      "listEnvironmentConversations",
      "getEnvironmentConversation",
      "listEnvironmentMessages",
      "startEnvironmentExecution",
      "getEnvironmentExecution",
      "cancelEnvironmentExecution",
      "createEndUserConversation",
      "listEndUserConversations",
      "getEndUserConversation",
      "createEndUserMessage",
      "listEndUserMessages",
      "startEndUserExecution",
      "getEndUserExecution",
      "listEndUserApprovalRequests",
      "getEndUserApprovalRequest",
      "decideEndUserApprovalRequest",
      "listPendingActionIntents",
      "streamEndUserEvents",
      "listWebhookDeliveries",
      "listRegressionCases",
      "createRegressionCaseFromStep",
      "createRegressionCaseFromFlag",
      "archiveRegressionCase",
      "updateRegressionCaseAssertions",
      "listRegressionRuns",
      "triggerRegressionRun",
      "getRegressionRun",
      "listWorkflows",
      "createWorkflow",
      "getWorkflow",
      "updateWorkflow",
      "replaceWorkflowDraft",
      "createWorkflowVersion",
      "listWorkflowVersions",
      "getWorkflowVersion",
      "startWorkflowExecution",
      "listWorkflowExecutions",
      "listWorkspaceExecutions",
      "countWorkspaceExecutions",
      "getWorkspaceExecution",
      "listSignals",
      "getSignalTrend",
      "getSignal",
      "resolveSignal",
    ])
  })
  it("retains complete versioned operation definitions", () => {
    const registered = createOperationRegistry([
      operation("getExecution", "GET", "/v1/executions/{executionId}"),
    ])
    expect(registered[0]).toMatchObject({
      operationId: "getExecution",
      method: "GET",
      path: "/v1/executions/{executionId}",
      plane: "control",
      auth: { kind: "environment_key" },
      errors: ["rate_limited"],
    })
    expect(registered[0]?.request).toBe(request)
    expect(registered[0]?.response).toBe(response)
  })
  it("publishes paginated list contracts", () => {
    const listMessages = operationRegistry.find(
      ({ operationId }) => operationId === "listEndUserMessages"
    )
    if (!listMessages) throw new Error("Message list operation is missing")
    expect(listMessages.request.query.parse({})).toEqual({ limit: 20 })
    expect(
      listMessages.response.body.safeParse({ data: [], nextCursor: null })
        .success
    ).toBe(true)
    for (const operationId of ["listConnections", "listConnectionUses"]) {
      const operation = operationRegistry.find(
        (candidate) => candidate.operationId === operationId
      )
      if (!operation) throw new Error(`${operationId} is missing`)
      expect(operation.request.query.parse({})).toEqual(
        operationId === "listConnections" ? {} : { limit: 20 }
      )
      expect(
        operation.response.body.safeParse({ data: [], nextCursor: null })
          .success
      ).toBe(true)
      if (operationId === "listConnections") {
        expect(operation.response.body.safeParse({ data: [] }).success).toBe(
          true
        )
      }
    }
  })
  it("publishes the end-user Approval Request contract", () => {
    const decision = operationRegistry.find(
      ({ operationId }) => operationId === "decideEndUserApprovalRequest"
    )
    if (!decision) throw new Error("Decision operation is missing")
    expect(decision.path).toBe(
      "/v1/user/approval-requests/{approvalRequestId}/decisions"
    )
    expect(
      decision.request.body.safeParse({ decision: "approved" }).success
    ).toBe(true)
    expect(
      decision.request.body.safeParse({
        decision: "approved",
        comment: "😀".repeat(513),
      }).success
    ).toBe(false)
  })
  it("publishes the resumable end-user event stream contract", () => {
    const events = operationRegistry.find(
      ({ operationId }) => operationId === "streamEndUserEvents"
    )
    if (!events) throw new Error("Event stream operation is missing")
    expect(events.response).toMatchObject({ contentType: "text/event-stream" })
    expect(
      events.request.query.parse({
        eventType: "approval_request.created",
      })
    ).toEqual({ eventType: ["approval_request.created"] })
    expect(
      events.request.headers.safeParse({
        authorization: "DPoP lnu_token",
        dpop: "proof",
        "last-event-id": "event-id",
      }).success
    ).toBe(true)
  })
  it("declares an impact class for every registered operation", () => {
    for (const registered of operationRegistry) {
      expect(operationImpacts, registered.operationId).toContain(
        registered.impact
      )
    }
  })
  it("classifies reads by HTTP method", () => {
    for (const { operationId, method, impact } of operationRegistry) {
      expect(method === "GET", operationId).toBe(impact === "read")
    }
  })
  it("classifies revocation, cancellation and decisions as irreversible", () => {
    const impacts = Object.fromEntries(
      operationRegistry.map(({ operationId, impact }) => [operationId, impact])
    )
    expect(impacts).toMatchObject({
      revokeConnection: "write_irreversible",
      revokeSharedConnection: "write_irreversible",
      cancelEnvironmentExecution: "write_irreversible",
      decideEndUserApprovalRequest: "write_irreversible",
      startEndUserExecution: "write_irreversible",
      grantConnectionAccess: "write_reversible",
      listConnections: "read",
    })
  })
  it("lists rate_limited for every operation of a workspace API key or session", () => {
    const missing = operationRegistry
      .filter(({ auth }) =>
        ["workspace_key", "workspace_session"].includes(auth.kind)
      )
      .filter(({ errors }) => !errors.includes("rate_limited"))
      .map(({ operationId }) => operationId)
    expect(missing).toEqual([])
  })
  it("lists rate_limited for every operation of an end-user session but sign-out", () => {
    const missing = operationRegistry
      .filter(({ auth }) => auth.kind === "end_user_session")
      .filter(({ errors }) => !errors.includes("rate_limited"))
      .map(({ operationId }) => operationId)
    expect(missing).toEqual(["revokeEndUserSession"])
  })
  it("registers a session refresh that takes no body and returns a new credential", () => {
    const refresh = operationRegistry.find(
      ({ operationId }) => operationId === "refreshEndUserSession"
    )
    expect(refresh).toMatchObject({
      method: "POST",
      path: "/v1/user-sessions/current/refresh",
      plane: "end_user",
      auth: { kind: "end_user_session", scopes: [] },
      impact: "write_reversible",
      response: { status: 200 },
      sdk: {
        importPath: "@linealabs/sdk/user",
        client: "LineaUser",
        method: "session.refresh",
      },
    })
    expect(refresh?.request.body.safeParse(undefined).success).toBe(true)
    expect(refresh?.request.body.safeParse({}).success).toBe(false)
    expect(refresh?.errors).toEqual(
      expect.arrayContaining([
        "session_expired",
        "session_revoked",
        "session_rotated",
        "session_refresh_limit_reached",
        "proof_invalid",
      ])
    )
    expect(
      refresh?.response.body.safeParse({
        accessToken: `lnu_${"a".repeat(32)}`,
        tokenType: "DPoP",
        dpopNonce: "n".repeat(32),
        expiresAt: "2099-01-01T00:00:00.000Z",
      }).success
    ).toBe(true)
  })
  it("refuses to register an operation without an impact class", () => {
    const base = operationRegistry[0]
    if (!base) throw new Error("Registry is empty")
    const metadata = { ...base, impact: undefined }
    expect(() =>
      registerOperation(
        operation("getExecution", "GET", "/v1/executions/{executionId}"),
        metadata as unknown as Parameters<typeof registerOperation>[1]
      )
    ).toThrow("Operation getExecution must declare an impact")
    expect(() =>
      registerOperation(
        operation("getExecution", "GET", "/v1/executions/{executionId}"),
        { ...base, impact: "unknown" } as unknown as Parameters<
          typeof registerOperation
        >[1]
      )
    ).toThrow("must declare an impact")
  })
  it("rejects duplicate operation IDs", () => {
    expect(() =>
      createOperationRegistry([
        operation("getExecution", "GET", "/v1/executions/{executionId}"),
        operation("getExecution", "GET", "/v1/executions/{id}"),
      ])
    ).toThrow("Duplicate operation ID: getExecution")
  })
  it("rejects equivalent routes with different placeholder names", () => {
    expect(() =>
      createOperationRegistry([
        operation("getExecution", "GET", "/v1/executions/{executionId}"),
        operation("readExecution", "GET", "/v1/executions/{id}"),
      ])
    ).toThrow("Duplicate operation route: GET /v1/executions/{}")
  })
  it("freezes registered operation metadata", () => {
    const source = operation(
      "getExecution",
      "GET",
      "/v1/executions/{executionId}"
    )
    createOperationRegistry([source])
    expect(Object.isFrozen(source)).toBe(true)
    expect(Object.isFrozen(source.auth)).toBe(true)
    expect(Object.isFrozen(source.auth.scopes)).toBe(true)
    expect(Object.isFrozen(source.request)).toBe(true)
    expect(Object.isFrozen(source.response)).toBe(true)
    expect(Object.isFrozen(source.errors)).toBe(true)
    expect(Reflect.set(source, "path", "/v1/changed")).toBe(false)
    expect(Reflect.set(source.auth, "kind", "none")).toBe(false)
    expect(Reflect.set(source.response, "status", 201)).toBe(false)
  })
})
