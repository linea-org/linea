import type {
  OperationMetadata,
  OperationSdkCoverage,
} from "./operations/operation-metadata"

const none = "None."
const platformProtection =
  "No operation-specific limit; platform protections apply."
const environmentKeyRead =
  "Environment-key reads share 600 requests per key and 3,000 per workspace each minute."
const environmentKeyWrite =
  "Environment-key writes share 120 requests per key and 600 per workspace each minute."
const cursorPagination =
  "Cursor pagination through limit and cursor query parameters."
const userCaller = "An End User's browser or native environment."
const environmentCaller =
  "A trusted Operator backend acting for one Environment."
const workspaceCaller = "A trusted Operator backend acting for one workspace."
const workspaceKeyOrSessionCaller =
  "A trusted Operator backend with a connections:admin workspace key, or a workspace administrator with an Operator session."

function environmentSdk(method: string): OperationSdkCoverage {
  return {
    importPath: "@linealabs/sdk/server",
    client: "LineaEnvironment",
    method,
  }
}

function userSdk(method: string): OperationSdkCoverage {
  return {
    importPath: "@linealabs/sdk/user",
    client: "LineaUser",
    method,
  }
}

function workspaceSdk(method: string): OperationSdkCoverage {
  return {
    importPath: "@linealabs/sdk/server",
    client: "Linea",
    method,
  }
}

export const operationMetadata = {
  listEnvironmentConnections: {
    impact: "read",
    purpose: "List shared Environment Connections.",
    caller: workspaceKeyOrSessionCaller,
    idempotency: "None.",
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: {
      importPath: "@linealabs/sdk/server",
      client: "LineaOperator",
      method: "connections.list",
    },
  },
  createGithubInstallationConnection: {
    impact: "write_reversible",
    purpose: "Administer shared Connection authority.",
    caller: "A workspace administrator with an Operator session.",
    idempotency:
      "Mutations require recent authentication; revoked authority is never restored.",
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: {
      reason:
        "Needs a dashboard session, which the SDK never holds; a workspace API key cannot call it. Do it in the dashboard.",
    },
  },
  getConnectionAuthorities: {
    impact: "read",
    purpose:
      "Inspect shared Connection requester grants and reviewer assignments.",
    caller: workspaceKeyOrSessionCaller,
    idempotency: "None.",
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: {
      importPath: "@linealabs/sdk/server",
      client: "LineaOperator",
      method: "connections.getAuthorities",
    },
  },
  grantConnectionAccess: {
    impact: "write_reversible",
    purpose: "Administer shared Connection authority.",
    caller: workspaceKeyOrSessionCaller,
    idempotency:
      "Mutations require recent authentication; revoked authority is never restored.",
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: {
      importPath: "@linealabs/sdk/server",
      client: "LineaOperator",
      method: "connections.grantAccess",
    },
  },
  revokeConnectionAccess: {
    impact: "write_irreversible",
    purpose: "Administer shared Connection authority.",
    caller: "A workspace administrator with an Operator session.",
    idempotency:
      "Mutations require recent authentication; revoked authority is never restored.",
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: {
      reason:
        "Needs a dashboard session, which the SDK never holds; a workspace API key cannot call it. Do it in the dashboard.",
    },
  },
  assignConnectionReviewer: {
    impact: "write_reversible",
    purpose: "Administer shared Connection authority.",
    caller: "A workspace administrator with an Operator session.",
    idempotency:
      "Mutations require recent authentication; revoked authority is never restored.",
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: {
      reason:
        "Needs a dashboard session, which the SDK never holds; a workspace API key cannot call it. Do it in the dashboard.",
    },
  },
  revokeConnectionReviewer: {
    impact: "write_irreversible",
    purpose: "Administer shared Connection authority.",
    caller: "A workspace administrator with an Operator session.",
    idempotency:
      "Mutations require recent authentication; revoked authority is never restored.",
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: {
      reason:
        "Needs a dashboard session, which the SDK never holds; a workspace API key cannot call it. Do it in the dashboard.",
    },
  },
  revokeSharedConnection: {
    impact: "write_irreversible",
    purpose: "Administer shared Connection authority.",
    caller: "A workspace administrator with an Operator session.",
    idempotency:
      "Mutations require recent authentication; revoked authority is never restored.",
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: {
      reason:
        "Needs a dashboard session, which the SDK never holds; a workspace API key cannot call it. Do it in the dashboard.",
    },
  },
  listEnvironmentConnectorAuditEvents: {
    impact: "read",
    purpose: "List redacted connector audit events for one Environment.",
    caller: environmentCaller,
    idempotency: none,
    rateLimit: environmentKeyRead,
    pagination: cursorPagination,
    events: none,
    sdk: environmentSdk("auditEvents.list"),
  },
  listWorkspaceConnectorAuditEvents: {
    impact: "read",
    purpose: "List redacted connector audit events for one workspace.",
    caller: workspaceCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: cursorPagination,
    events: none,
    sdk: workspaceSdk("auditEvents.list"),
  },
  listEndUserConnectorAuditEvents: {
    impact: "read",
    purpose: "List connector audit events owned by the authenticated End User.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: cursorPagination,
    events: none,
    sdk: userSdk("auditEvents.list"),
  },
  launchConnectionAuthorization: {
    impact: "write_reversible",
    purpose:
      "Bind provider authorization to the initiating browser and session.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: userSdk("connections.launchAuthorization"),
  },
  startConnectionAuthorization: {
    impact: "write_reversible",
    purpose: "Start provider authorization for an End User's Connection.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: userSdk("connections.startAuthorization"),
  },
  getConnectionAuthorization: {
    impact: "read",
    purpose: "Inspect the bounded result of provider authorization.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: userSdk("connections.getAuthorization"),
  },
  listConnections: {
    impact: "read",
    purpose: "List the End User's Environment-scoped Connections.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: cursorPagination,
    events: none,
    sdk: userSdk("connections.list"),
  },
  getConnection: {
    impact: "read",
    purpose: "Inspect one End User Connection without provider credentials.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: userSdk("connections.get"),
  },
  startConnectionScopeUpgrade: {
    impact: "write_reversible",
    purpose:
      "Start explicit provider authorization for a Connection scope upgrade or reauthorization.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: userSdk("connections.startScopeUpgrade"),
  },
  listConnectionUses: {
    impact: "read",
    purpose: "List recent redacted terminal uses of one Connection.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: cursorPagination,
    events: none,
    sdk: userSdk("connections.listUses"),
  },
  revokeConnection: {
    impact: "write_irreversible",
    purpose: "Revoke one End User Connection and remove its active credential.",
    caller: userCaller,
    idempotency: "A revoked Connection cannot be revoked again.",
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: userSdk("connections.revoke"),
  },
  startEndUserAuthorization: {
    impact: "write_reversible",
    purpose: "Start an OIDC authorization with PKCE for an End User.",
    caller: userCaller,
    idempotency: none,
    rateLimit: "30 requests per client IP each minute.",
    pagination: none,
    events: none,
    sdk: userSdk("session.startAuthorization"),
  },
  exchangeEndUserAuthorization: {
    impact: "write_irreversible",
    purpose:
      "Exchange an authorization code and PKCE verifier for a one-time identity exchange.",
    caller: userCaller,
    idempotency: "The authorization code is single-use.",
    rateLimit: "60 requests per client IP each minute.",
    pagination: none,
    events: none,
    sdk: userSdk("session.completeAuthorization"),
  },
  createEndUserSession: {
    impact: "write_irreversible",
    purpose: "Create a proof-bound End-User Session from an identity exchange.",
    caller: userCaller,
    idempotency: "The identity exchange is single-use.",
    rateLimit:
      "10 requests per client IP and 10 sessions per External Subject within an Environment each minute.",
    pagination: none,
    events: none,
    sdk: userSdk("session.completeAuthorization"),
  },
  refreshEndUserSession: {
    impact: "write_reversible",
    purpose:
      "Replace the current End-User Session with a new one on the same proof key. Allowed only while the current session is valid; when the API refuses, the End User signs in again.",
    caller: userCaller,
    idempotency:
      "None. The refreshed token is replaced on each call, so a repeated call with the old token is refused.",
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: userSdk("session.refresh"),
  },
  revokeEndUserSession: {
    impact: "write_irreversible",
    purpose: "Revoke the current End-User Session.",
    caller: userCaller,
    idempotency: "Repeated revocation leaves the session revoked.",
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: userSdk("session.revoke"),
  },
  provisionEnvironmentSubject: {
    impact: "write_irreversible",
    purpose: "Provision or retrieve an External Subject in an Environment.",
    caller: environmentCaller,
    idempotency: "The external identity is the natural idempotency key.",
    rateLimit: environmentKeyWrite,
    pagination: none,
    events: none,
    sdk: environmentSdk("subjects.provision"),
  },
  createEnvironmentConversation: {
    impact: "write_irreversible",
    purpose:
      "Create an isolated Conversation for a provisioned External Subject.",
    caller: environmentCaller,
    idempotency:
      "Requires Idempotency-Key; replay returns the original response and conflicting input fails.",
    rateLimit: environmentKeyWrite,
    pagination: none,
    events: none,
    sdk: environmentSdk("conversations.create"),
  },
  listEnvironmentConversations: {
    impact: "read",
    purpose: "List Conversations visible to an Environment.",
    caller: environmentCaller,
    idempotency: none,
    rateLimit: environmentKeyRead,
    pagination: cursorPagination,
    events: none,
    sdk: environmentSdk("conversations.list"),
  },
  getEnvironmentConversation: {
    impact: "read",
    purpose: "Get one Conversation visible to an Environment.",
    caller: environmentCaller,
    idempotency: none,
    rateLimit: environmentKeyRead,
    pagination: none,
    events: none,
    sdk: environmentSdk("conversations.get"),
  },
  startEnvironmentExecution: {
    impact: "write_irreversible",
    purpose: "Start an Execution through an Environment workflow binding.",
    caller: environmentCaller,
    idempotency:
      "Requires Idempotency-Key; replay returns the original response and conflicting input fails.",
    rateLimit: environmentKeyWrite,
    pagination: none,
    events: "May emit execution and approval events and configured webhooks.",
    sdk: environmentSdk("executions.start"),
  },
  getEnvironmentExecution: {
    impact: "read",
    purpose: "Get one Execution visible to an Environment.",
    caller: environmentCaller,
    idempotency: none,
    rateLimit: environmentKeyRead,
    pagination: none,
    events: none,
    sdk: environmentSdk("executions.get"),
  },
  cancelEnvironmentExecution: {
    impact: "write_irreversible",
    purpose: "Cancel a cancellable Environment Execution.",
    caller: environmentCaller,
    idempotency:
      "Requires Idempotency-Key; replay returns the original response and conflicting input fails.",
    rateLimit: environmentKeyWrite,
    pagination: none,
    events:
      "May emit execution and approval cancellation events and configured webhooks.",
    sdk: environmentSdk("executions.cancel"),
  },
  createEndUserConversation: {
    impact: "write_irreversible",
    purpose: "Create an isolated Conversation for the authenticated End User.",
    caller: userCaller,
    idempotency:
      "Requires Idempotency-Key; replay returns the original response and conflicting input fails.",
    rateLimit: "20 Conversations per External Subject each minute.",
    pagination: none,
    events: none,
    sdk: userSdk("conversations.create"),
  },
  listEndUserConversations: {
    impact: "read",
    purpose: "List Conversations owned by the authenticated End User.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: cursorPagination,
    events: none,
    sdk: userSdk("conversations.list"),
  },
  getEndUserConversation: {
    impact: "read",
    purpose: "Get one Conversation owned by the authenticated End User.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: userSdk("conversations.get"),
  },
  createEndUserMessage: {
    impact: "write_irreversible",
    purpose: "Append a message to an End User's Conversation.",
    caller: userCaller,
    idempotency:
      "Requires Idempotency-Key; replay returns the original response and conflicting input fails.",
    rateLimit: "60 messages per End-User Session each minute.",
    pagination: none,
    events: none,
    sdk: userSdk("messages.create"),
  },
  listEndUserMessages: {
    impact: "read",
    purpose: "List messages in an End User's Conversation.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: cursorPagination,
    events: none,
    sdk: userSdk("messages.list"),
  },
  startEndUserExecution: {
    impact: "write_irreversible",
    purpose: "Start an Execution for the authenticated End User.",
    caller: userCaller,
    idempotency:
      "Requires Idempotency-Key; replay returns the original response and conflicting input fails.",
    rateLimit: "10 Executions per External Subject each minute.",
    pagination: none,
    events: "May emit execution and approval events and configured webhooks.",
    sdk: userSdk("executions.start"),
  },
  getEndUserExecution: {
    impact: "read",
    purpose: "Get one Execution owned by the authenticated End User.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: userSdk("executions.get"),
  },
  listEndUserApprovalRequests: {
    impact: "read",
    purpose: "List Approval Requests assigned to the authenticated End User.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: cursorPagination,
    events: none,
    sdk: userSdk("approvalRequests.list"),
  },
  getEndUserApprovalRequest: {
    impact: "read",
    purpose: "Get one Approval Request assigned to the authenticated End User.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: userSdk("approvalRequests.get"),
  },
  decideEndUserApprovalRequest: {
    impact: "write_irreversible",
    purpose: "Record an immutable decision for an End User's Approval Request.",
    caller: userCaller,
    idempotency:
      "Requires Idempotency-Key; replay returns the original decision and conflicting input fails.",
    rateLimit: platformProtection,
    pagination: none,
    events: "Emits approval_request.decided and its configured webhook.",
    sdk: userSdk("approvalRequests.decide"),
  },
  listPendingActionIntents: {
    impact: "read",
    purpose: "List pending Action Intents owned by the authenticated End User.",
    caller: userCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: cursorPagination,
    events: none,
    sdk: userSdk("pendingActionIntents.list"),
  },
  streamEndUserEvents: {
    impact: "read",
    purpose:
      "Stream resumable Environment events for the authenticated End User.",
    caller: userCaller,
    idempotency: none,
    rateLimit: "At most 3 concurrent streams per End-User Session.",
    pagination:
      "Resume with Last-Event-ID; an expired cursor returns event_cursor_expired.",
    events:
      "Streams the event types selected by the eventType query parameter.",
    sdk: userSdk("events.stream"),
  },
  listWebhookDeliveries: {
    impact: "read",
    purpose: "List webhook delivery attempts for an Environment.",
    caller: environmentCaller,
    idempotency: none,
    rateLimit: environmentKeyRead,
    pagination: cursorPagination,
    events: none,
    sdk: environmentSdk("webhookDeliveries.list"),
  },
  listRegressionCases: {
    impact: "read",
    purpose: "List saved Regression Cases for a Workflow.",
    caller: workspaceCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: workspaceSdk("regressions.listCases"),
  },
  createRegressionCaseFromStep: {
    impact: "write_reversible",
    purpose: "Create a Regression Case from an Execution step.",
    caller: "A workspace administrator with an Operator session.",
    idempotency: none,
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: {
      reason:
        "Regression writes require an administrator session; workspace API keys cannot call them.",
    },
  },
  createRegressionCaseFromFlag: {
    impact: "write_reversible",
    purpose: "Create a Regression Case from a flagged Execution.",
    caller: "A workspace administrator with an Operator session.",
    idempotency: none,
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: {
      reason:
        "Regression writes require an administrator session; workspace API keys cannot call them.",
    },
  },
  archiveRegressionCase: {
    impact: "write_irreversible",
    purpose: "Archive a Regression Case.",
    caller: "A workspace administrator with an Operator session.",
    idempotency: "Repeated archive requests leave the case archived.",
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: {
      reason:
        "Regression writes require an administrator session; workspace API keys cannot call them.",
    },
  },
  listRegressionRuns: {
    impact: "read",
    purpose: "List recent Regression Runs for a Workflow.",
    caller: workspaceCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: "Bounded by the limit query parameter; no continuation cursor.",
    events: none,
    sdk: workspaceSdk("regressions.listRuns"),
  },
  triggerRegressionRun: {
    impact: "write_irreversible",
    purpose: "Queue a Regression Run for a Workflow.",
    caller: "A workspace administrator with an Operator session.",
    idempotency: none,
    rateLimit: "10 requests per caller and 30 per workspace each minute.",
    pagination: none,
    events: none,
    sdk: {
      reason:
        "Regression writes require an administrator session; workspace API keys cannot call them.",
    },
  },
  getRegressionRun: {
    impact: "read",
    purpose: "Get a Regression Run and its results.",
    caller: workspaceCaller,
    idempotency: none,
    rateLimit: platformProtection,
    pagination: none,
    events: none,
    sdk: workspaceSdk("regressions.getRun"),
  },
} as const satisfies Record<string, OperationMetadata>
