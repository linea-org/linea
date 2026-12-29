import { describe, expect, it } from "vitest"
import {
  approvalDecidedBySchema,
  approvalDecisionSchema,
  approvalRequestSchema,
  connectionAuthorizationSchema,
  createEndUserConversationSchema,
  createEnvironmentConversationSchema,
  environmentKeyScopeSchema,
  environmentKeyScopes,
  createEndUserSessionHeadersSchema,
  createEndUserSessionSchema,
  createMessageSchema,
  endUserSessionCredentialSchema,
  externalSubjectSchema,
  exchangeEndUserAuthorizationSchema,
  eventEnvelopeSchema,
  idempotencyHeadersSchema,
  listConnectionsQuerySchema,
  paginatedResponseSchema,
  paginationQuerySchema,
  publicErrorCodes,
  publicErrorStatuses,
  publicErrorResponseSchema,
  provisionExternalSubjectSchema,
  executionInputLimitBytes,
  executionInputSchema,
  startEndUserAuthorizationSchema,
  resourceReferenceSchema,
  workflowContractRevisionSchema,
  webhookEnvelopeSchema,
  workspaceExecutionDetailSchema,
} from "../src"

describe("public protocol schemas", () => {
  it("parses identifiers, pagination, idempotency, resources, events, and errors", () => {
    expect(paginationQuerySchema.parse({ limit: "25" })).toEqual({ limit: 25 })
    expect(paginationQuerySchema.parse({ cursor: "" })).toEqual({ limit: 20 })
    expect(listConnectionsQuerySchema.parse({ cursor: "" })).toEqual({})
    expect(
      paginatedResponseSchema(resourceReferenceSchema).parse({
        data: [{ id: "execution_123", type: "execution" }],
        nextCursor: "cursor_456",
      })
    ).toEqual({
      data: [{ id: "execution_123", type: "execution" }],
      nextCursor: "cursor_456",
    })
    expect(
      idempotencyHeadersSchema.parse({ "idempotency-key": "retry_123" })
    ).toEqual({
      "idempotency-key": "retry_123",
    })
    expect(
      eventEnvelopeSchema.parse({
        id: "event_123",
        type: "approval_request.created",
        version: 1,
        createdAt: "2026-09-09T12:00:00Z",
        environmentId: "environment_123",
        data: { approvalRequestId: "approval_123" },
      })
    ).toMatchObject({ id: "event_123", version: 1 })
    expect(
      publicErrorResponseSchema.parse({
        error: {
          code: "conversation_identity_conflict",
          message: "Thread identity changed",
        },
      })
    ).toMatchObject({ error: { code: "conversation_identity_conflict" } })
    expect(
      workflowContractRevisionSchema.parse({
        id: "contract_123",
        workflowId: "workflow_123",
        revision: 1,
        inputSchema: { type: "object" },
        outputSchema: { type: "string" },
        createdAt: "2026-09-09T12:00:00Z",
      })
    ).toMatchObject({ revision: 1, inputSchema: { type: "object" } })
    expect(environmentKeyScopeSchema.parse("executions:start")).toBe(
      "executions:start"
    )
    expect(
      provisionExternalSubjectSchema.parse({
        issuerSubject: "customer-123",
        metadata: { prospect: "lead-1", priority: 2 },
      })
    ).toEqual({
      issuerSubject: "customer-123",
      metadata: { prospect: "lead-1", priority: 2 },
    })
    expect(
      externalSubjectSchema.parse({
        id: "subject_123",
        issuerSubject: "customer-123",
        status: "provisioned",
        metadata: {},
        createdAt: "2026-09-11T12:00:00Z",
        updatedAt: "2026-09-11T12:00:00Z",
      })
    ).toMatchObject({ id: "subject_123", status: "provisioned" })
    expect(
      startEndUserAuthorizationSchema.parse({
        environmentId: "environment_123",
        redirectUri: "https://app.example.com/auth/callback",
        codeChallenge: "a".repeat(43),
      })
    ).toMatchObject({ codeChallenge: "a".repeat(43) })
    expect(
      exchangeEndUserAuthorizationSchema.parse({
        environmentId: "environment_123",
        redirectUri: "https://app.example.com/auth/callback",
        code: "authorization-code-123",
        state: "s".repeat(43),
        codeVerifier: "v".repeat(43),
      })
    ).toMatchObject({ state: "s".repeat(43) })
    expect(
      createEndUserSessionHeadersSchema.parse({
        dpop: "header.payload.signature",
        origin: "https://app.example.com",
      })
    ).toMatchObject({ dpop: "header.payload.signature" })
    expect(
      createEndUserSessionSchema.parse({ exchangeToken: "lnx_exchange-token" })
    ).toEqual({ exchangeToken: "lnx_exchange-token" })
    expect(
      endUserSessionCredentialSchema.parse({
        accessToken: "lnu_access-token",
        tokenType: "DPoP",
        dpopNonce: "n".repeat(32),
        expiresAt: "2026-09-12T12:00:00Z",
      })
    ).toMatchObject({ tokenType: "DPoP" })
  })
  it("rejects malformed and unknown wire values", () => {
    expect(paginationQuerySchema.safeParse({ limit: 0 }).success).toBe(false)
    expect(
      idempotencyHeadersSchema.safeParse({ "idempotency-key": "" }).success
    ).toBe(false)
    expect(
      resourceReferenceSchema.safeParse({ id: "bad id", type: "execution" })
        .success
    ).toBe(false)
    expect(
      eventEnvelopeSchema.safeParse({
        id: "event_123",
        type: "execution.started",
        version: 1,
        createdAt: "today",
        environmentId: "environment_123",
        data: {},
      }).success
    ).toBe(false)
    expect(
      publicErrorResponseSchema.safeParse({
        error: { code: "database_failed", message: "internal detail" },
      }).success
    ).toBe(false)
    expect(
      environmentKeyScopeSchema.safeParse("environments:admin").success
    ).toBe(false)
    expect(
      provisionExternalSubjectSchema.safeParse({
        issuerSubject: "subject",
        metadata: { nested: { secret: true } },
      }).success
    ).toBe(false)
    expect(
      createMessageSchema.safeParse({ content: "€".repeat(5462) }).success
    ).toBe(false)
    expect(
      createMessageSchema.safeParse({ content: "a".repeat(16 * 1024) }).success
    ).toBe(true)
    expect(
      executionInputSchema.safeParse({
        prompt: "a".repeat(executionInputLimitBytes),
      }).success
    ).toBe(false)
    let deepInput: unknown = "leaf"
    for (let depth = 0; depth < 17; depth += 1) {
      deepInput = { value: deepInput }
    }
    expect(executionInputSchema.safeParse({ value: deepInput }).success).toBe(
      false
    )
    expect(
      executionInputSchema.safeParse({
        values: Array.from({ length: 257 }, () => true),
      }).success
    ).toBe(false)
  })
  it("accepts an external thread key from the workspace but not the End User", () => {
    const workflowId = "50000000-0000-4000-8000-000000000005"
    const externalSubjectId = "50000000-0000-4000-8000-000000000006"
    expect(
      createEnvironmentConversationSchema.parse({
        workflowId,
        externalSubjectId,
        externalThreadKey: "ticket-1",
      }).externalThreadKey
    ).toBe("ticket-1")
    expect(
      createEndUserConversationSchema.safeParse({
        workflowId,
        externalThreadKey: "ticket-1",
      }).success
    ).toBe(false)
    expect(createEndUserConversationSchema.parse({ workflowId })).toEqual({
      workflowId,
      metadata: {},
    })
  })

  it("keeps webhook envelopes minimal and rejects sensitive fields", () => {
    const envelope = {
      id: "00000000-0000-4000-8000-000000000001",
      type: "execution.completed",
      version: 1,
      createdAt: "2026-09-18T12:00:00Z",
      environmentId: "00000000-0000-4000-8000-000000000002",
      data: {
        executionId: "00000000-0000-4000-8000-000000000003",
        status: "succeeded",
      },
    }
    expect(webhookEnvelopeSchema.safeParse(envelope).success).toBe(true)
    for (const forbidden of [
      "token",
      "credential",
      "input",
      "output",
      "resolveToken",
    ]) {
      expect(
        webhookEnvelopeSchema.safeParse({
          ...envelope,
          data: { ...envelope.data, [forbidden]: "forbidden" },
        }).success
      ).toBe(false)
    }
  })
  describe("approval decisions", () => {
    const today = {
      id: "6f1a3c1e-5b7d-4a0e-9a53-0d4b8f6f2a10",
      outcome: "approved",
      reason: "human",
      comment: null,
      decidedAt: "2026-12-11T12:00:00Z",
    }
    it("still parses a decision that names no decider", () => {
      expect(approvalDecisionSchema.parse(today)).toEqual(today)
      expect(
        approvalDecisionSchema.parse({ ...today, reason: "timeout" })
      ).toMatchObject({ reason: "timeout" })
    })
    it("parses who decided, and the policy that decided", () => {
      for (const decidedBy of approvalDecidedBySchema.options) {
        expect(
          approvalDecisionSchema.parse({ ...today, decidedBy })
        ).toMatchObject({ decidedBy })
      }
      expect(
        approvalDecisionSchema.parse({
          ...today,
          decidedBy: "policy",
          policyGrantId: "grant_123",
          policyVersion: "sha256:abc",
        })
      ).toMatchObject({
        decidedBy: "policy",
        policyGrantId: "grant_123",
        policyVersion: "sha256:abc",
      })
    })
    it("keeps the closed lists a client already knows", () => {
      expect(approvalDecidedBySchema.options).toEqual([
        "end_user",
        "reviewer",
        "policy",
        "system",
      ])
      expect(
        approvalDecisionSchema.safeParse({ ...today, reason: "policy" }).success
      ).toBe(false)
      expect(
        approvalDecisionSchema.safeParse({ ...today, decidedBy: "robot" })
          .success
      ).toBe(false)
      expect(
        approvalDecisionSchema.safeParse({ ...today, policyGrantId: "" })
          .success
      ).toBe(false)
    })
    it("carries the decision inside an Approval Request", () => {
      const request = {
        id: "6f1a3c1e-5b7d-4a0e-9a53-0d4b8f6f2a11",
        executionId: "6f1a3c1e-5b7d-4a0e-9a53-0d4b8f6f2a12",
        conversationId: null,
        status: "decided",
        version: 2,
        display: { title: "Create issue" },
        requestedAt: "2026-12-11T11:59:00Z",
        expiresAt: null,
        cancelledAt: null,
        decision: { ...today, decidedBy: "reviewer" },
      }
      expect(approvalRequestSchema.parse(request).decision?.decidedBy).toBe(
        "reviewer"
      )
    })
    it("adds the same optional fields to the decided webhook", () => {
      const envelope = {
        id: "event_123",
        type: "approval_request.decided",
        version: 1,
        createdAt: "2026-12-11T12:00:00Z",
        environmentId: "environment_123",
        data: {
          approvalRequestId: "6f1a3c1e-5b7d-4a0e-9a53-0d4b8f6f2a11",
          executionId: "6f1a3c1e-5b7d-4a0e-9a53-0d4b8f6f2a12",
          status: "decided",
          decisionId: today.id,
          outcome: "approved",
          reason: "human",
        },
      }
      expect(webhookEnvelopeSchema.safeParse(envelope).success).toBe(true)
      expect(
        webhookEnvelopeSchema.parse({
          ...envelope,
          data: { ...envelope.data, decidedBy: "end_user" },
        })
      ).toMatchObject({ data: { decidedBy: "end_user" } })
    })
  })
  it("publishes every accepted stable failure category", () => {
    expect(publicErrorCodes).toEqual([
      "validation_failed",
      "service_unavailable",
      "authentication_failed",
      "scope_denied",
      "resource_not_found",
      "external_subject_disabled",
      "identity_exchange_failed",
      "identity_provider_unavailable",
      "session_expired",
      "session_revoked",
      "session_rotated",
      "session_refresh_limit_reached",
      "proof_invalid",
      "approval_request_expired",
      "approval_request_already_decided",
      "approval_request_wrong_subject",
      "approval_request_cancelled",
      "decision_conflict",
      "idempotency_conflict",
      "conversation_identity_conflict",
      "connection_reauthorization_required",
      "connection_scope_insufficient",
      "event_cursor_expired",
      "execution_not_cancellable",
      "workflow_binding_not_found",
      "workflow_binding_disabled",
      "workflow_start_not_allowed",
      "workflow_binding_incompatible",
      "action_intent_stale",
      "rate_limited",
      "conflict",
      "unprocessable",
      "payload_too_large",
      "internal_error",
      "recent_authentication_required",
    ])
    expect(environmentKeyScopes).toHaveLength(9)
  })

  it("gives each general refusal the status the API already answers with", () => {
    expect(publicErrorStatuses).toMatchObject({
      conflict: 409,
      unprocessable: 422,
      payload_too_large: 413,
      internal_error: 500,
      recent_authentication_required: 403,
    })
  })

  it("answers a refused session refresh with 401", () => {
    expect(publicErrorStatuses).toMatchObject({
      session_rotated: 401,
      session_refresh_limit_reached: 401,
    })
  })

  it("keeps nested Agent runs and the trace restriction on a workspace Execution detail", () => {
    const detail = {
      execution: {
        id: "exec_1",
        workspaceId: "ws_1",
        workflowId: "wf_1",
        agentId: null,
        workflowVersionId: "wfv_1",
        environmentId: "env_1",
        workflowContractRevisionId: "contract_1",
        status: "paused",
        origin: "native",
        trigger: "api",
        triggerPayload: null,
        environment: "dev",
        triggeredByUserId: null,
        externalSubjectId: null,
        error: null,
        costMicros: "0",
        costUnpriced: null,
        tokensInput: 0,
        tokensOutput: 0,
        startedAt: null,
        completedAt: null,
        createdAt: "2026-09-05T00:00:00.000Z",
      },
      steps: [],
      nodeConfigs: {},
      replayable: false,
      waitingNodes: [{ nodeId: "agent_1", type: "agent" }],
      nestedAgents: [
        {
          nodeId: "agent_1",
          executionId: "exec_2",
          agentId: "agent_a",
          agentVersionId: "agentv_a",
          status: "running",
        },
      ],
      traceContentRestricted: true,
    }
    const parsed = workspaceExecutionDetailSchema.parse(detail)
    expect(parsed.nestedAgents).toEqual(detail.nestedAgents)
    expect(parsed.traceContentRestricted).toBe(true)
    expect(
      workspaceExecutionDetailSchema.safeParse({
        ...detail,
        nestedAgents: [{ ...detail.nestedAgents[0], status: "unknown" }],
      }).success
    ).toBe(false)
  })

  it("accepts only the closed set of Connection authorization failure reasons", () => {
    const authorization = {
      id: "authorization_123",
      provider: "github",
      scopes: ["repo"],
      status: "failed",
      connectionId: null,
      createdAt: "2026-09-18T00:00:00.000Z",
      expiresAt: "2026-09-18T00:05:00.000Z",
      completedAt: "2026-09-18T00:01:00.000Z",
    }
    expect(connectionAuthorizationSchema.parse(authorization)).toEqual(
      authorization
    )
    for (const failureReason of [
      "consent_denied",
      "scope_mismatch",
      "account_not_accepted",
      "expired",
      "provider_error",
      "configuration_error",
      "unknown",
    ]) {
      expect(
        connectionAuthorizationSchema.parse({
          ...authorization,
          failureReason,
        }).failureReason
      ).toBe(failureReason)
    }
    expect(
      connectionAuthorizationSchema.safeParse({
        ...authorization,
        failureReason: "access_denied",
      }).success
    ).toBe(false)
  })
})
