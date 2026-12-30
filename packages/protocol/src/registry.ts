import {
  listEnvironmentConnectionsOperation,
  createGithubInstallationConnectionOperation,
  getConnectionAuthoritiesOperation,
  grantConnectionAccessOperation,
  revokeConnectionAccessOperation,
  assignConnectionReviewerOperation,
  revokeConnectionReviewerOperation,
  revokeSharedConnectionOperation,
} from "./operations/shared-connections"
import type { OperationDefinition } from "./operations/operation"
import type { OperationMetadata } from "./operations/operation-metadata"
import { registerOperation } from "./operations/operation-metadata"
import { operationMetadata } from "./operation-metadata"
import {
  decideEndUserApprovalRequestOperation,
  getEndUserApprovalRequestOperation,
  listEndUserApprovalRequestsOperation,
} from "./operations/approval-requests"
import { listPendingActionIntentsOperation } from "./operations/action-intents"
import { streamEndUserEventsOperation } from "./operations/events"
import {
  createEndUserSessionOperation,
  exchangeEndUserAuthorizationOperation,
  refreshEndUserSessionOperation,
  revokeEndUserSessionOperation,
  startEndUserAuthorizationOperation,
} from "./operations/user-sessions"
import {
  cancelEnvironmentExecutionOperation,
  createEnvironmentConversationOperation,
  createEndUserConversationOperation,
  createEndUserMessageOperation,
  getEnvironmentConversationOperation,
  getEnvironmentExecutionOperation,
  getEndUserConversationOperation,
  getEndUserExecutionOperation,
  listEnvironmentConversationsOperation,
  listEnvironmentMessagesOperation,
  listEndUserConversationsOperation,
  listEndUserMessagesOperation,
  provisionEnvironmentSubjectOperation,
  startEnvironmentExecutionOperation,
  startEndUserExecutionOperation,
} from "./operations/runtime"
import { listWebhookDeliveriesOperation } from "./operations/webhooks"
import {
  archiveRegressionCaseOperation,
  createRegressionCaseFromFlagOperation,
  createRegressionCaseFromStepOperation,
  getRegressionRunOperation,
  listRegressionCasesOperation,
  listRegressionRunsOperation,
  triggerRegressionRunOperation,
  updateRegressionCaseAssertionsOperation,
} from "./operations/workspace-regressions"
import {
  getConnectionAuthorizationOperation,
  getConnectionOperation,
  listConnectionUsesOperation,
  listConnectionsOperation,
  revokeConnectionOperation,
  launchConnectionAuthorizationOperation,
  startConnectionAuthorizationOperation,
  startConnectionScopeUpgradeOperation,
} from "./operations/connections"
import {
  listEnvironmentConnectorAuditEventsOperation,
  listEndUserConnectorAuditEventsOperation,
  listWorkspaceConnectorAuditEventsOperation,
} from "./operations/connector-audit"
import {
  listWorkflowsOperation,
  createWorkflowOperation,
  getWorkflowOperation,
  updateWorkflowOperation,
  replaceWorkflowDraftOperation,
  createWorkflowVersionOperation,
  listWorkflowVersionsOperation,
  getWorkflowVersionOperation,
} from "./operations/workflows"
import {
  startWorkflowExecutionOperation,
  listWorkflowExecutionsOperation,
  listWorkspaceExecutionsOperation,
  countWorkspaceExecutionsOperation,
  getWorkspaceExecutionOperation,
} from "./operations/workspace-executions"
import {
  listSignalsOperation,
  getSignalTrendOperation,
  getSignalOperation,
  resolveSignalOperation,
} from "./operations/signals"

function routeIdentity(operation: OperationDefinition): string {
  const path = operation.path.replace(/\{[^/{}]+\}/g, "{}")
  return `${operation.method} ${path}`
}

function freezeOperation(operation: OperationDefinition): void {
  const metadata = operation as OperationDefinition & Partial<OperationMetadata>
  Object.freeze(operation.auth.scopes)
  Object.freeze(operation.auth)
  Object.freeze(operation.request)
  Object.freeze(operation.response)
  Object.freeze(operation.errors)
  if (metadata.sdk) Object.freeze(metadata.sdk)
  Object.freeze(operation)
}

/**
 * Freezes a list of operations, and throws on a repeated operation id or
 * repeated method and path.
 */
export function createOperationRegistry<
  const TOperations extends readonly OperationDefinition[],
>(operations: TOperations): Readonly<TOperations> {
  const operationIds = new Set<string>()
  const routes = new Set<string>()
  for (const operation of operations) {
    if (operationIds.has(operation.operationId)) {
      throw new Error(`Duplicate operation ID: ${operation.operationId}`)
    }
    const route = routeIdentity(operation)
    if (routes.has(route)) {
      throw new Error(`Duplicate operation route: ${route}`)
    }
    operationIds.add(operation.operationId)
    routes.add(route)
  }
  for (const operation of operations) {
    freezeOperation(operation)
  }
  return Object.freeze(operations)
}

/**
 * Every public API operation. The OpenAPI file and the route reference are
 * generated from it.
 */
export const operationRegistry = createOperationRegistry([
  registerOperation(
    listEnvironmentConnectionsOperation,
    operationMetadata.listEnvironmentConnections
  ),
  registerOperation(
    createGithubInstallationConnectionOperation,
    operationMetadata.createGithubInstallationConnection
  ),
  registerOperation(
    getConnectionAuthoritiesOperation,
    operationMetadata.getConnectionAuthorities
  ),
  registerOperation(
    grantConnectionAccessOperation,
    operationMetadata.grantConnectionAccess
  ),
  registerOperation(
    revokeConnectionAccessOperation,
    operationMetadata.revokeConnectionAccess
  ),
  registerOperation(
    assignConnectionReviewerOperation,
    operationMetadata.assignConnectionReviewer
  ),
  registerOperation(
    revokeConnectionReviewerOperation,
    operationMetadata.revokeConnectionReviewer
  ),
  registerOperation(
    revokeSharedConnectionOperation,
    operationMetadata.revokeSharedConnection
  ),
  registerOperation(
    listEnvironmentConnectorAuditEventsOperation,
    operationMetadata.listEnvironmentConnectorAuditEvents
  ),
  registerOperation(
    listWorkspaceConnectorAuditEventsOperation,
    operationMetadata.listWorkspaceConnectorAuditEvents
  ),
  registerOperation(
    listEndUserConnectorAuditEventsOperation,
    operationMetadata.listEndUserConnectorAuditEvents
  ),
  registerOperation(
    launchConnectionAuthorizationOperation,
    operationMetadata.launchConnectionAuthorization
  ),
  registerOperation(
    startConnectionAuthorizationOperation,
    operationMetadata.startConnectionAuthorization
  ),
  registerOperation(
    getConnectionAuthorizationOperation,
    operationMetadata.getConnectionAuthorization
  ),
  registerOperation(
    listConnectionsOperation,
    operationMetadata.listConnections
  ),
  registerOperation(getConnectionOperation, operationMetadata.getConnection),
  registerOperation(
    startConnectionScopeUpgradeOperation,
    operationMetadata.startConnectionScopeUpgrade
  ),
  registerOperation(
    listConnectionUsesOperation,
    operationMetadata.listConnectionUses
  ),
  registerOperation(
    revokeConnectionOperation,
    operationMetadata.revokeConnection
  ),
  registerOperation(
    startEndUserAuthorizationOperation,
    operationMetadata.startEndUserAuthorization
  ),
  registerOperation(
    exchangeEndUserAuthorizationOperation,
    operationMetadata.exchangeEndUserAuthorization
  ),
  registerOperation(
    createEndUserSessionOperation,
    operationMetadata.createEndUserSession
  ),
  registerOperation(
    refreshEndUserSessionOperation,
    operationMetadata.refreshEndUserSession
  ),
  registerOperation(
    revokeEndUserSessionOperation,
    operationMetadata.revokeEndUserSession
  ),
  registerOperation(
    provisionEnvironmentSubjectOperation,
    operationMetadata.provisionEnvironmentSubject
  ),
  registerOperation(
    createEnvironmentConversationOperation,
    operationMetadata.createEnvironmentConversation
  ),
  registerOperation(
    listEnvironmentConversationsOperation,
    operationMetadata.listEnvironmentConversations
  ),
  registerOperation(
    getEnvironmentConversationOperation,
    operationMetadata.getEnvironmentConversation
  ),
  registerOperation(
    listEnvironmentMessagesOperation,
    operationMetadata.listEnvironmentMessages
  ),
  registerOperation(
    startEnvironmentExecutionOperation,
    operationMetadata.startEnvironmentExecution
  ),
  registerOperation(
    getEnvironmentExecutionOperation,
    operationMetadata.getEnvironmentExecution
  ),
  registerOperation(
    cancelEnvironmentExecutionOperation,
    operationMetadata.cancelEnvironmentExecution
  ),
  registerOperation(
    createEndUserConversationOperation,
    operationMetadata.createEndUserConversation
  ),
  registerOperation(
    listEndUserConversationsOperation,
    operationMetadata.listEndUserConversations
  ),
  registerOperation(
    getEndUserConversationOperation,
    operationMetadata.getEndUserConversation
  ),
  registerOperation(
    createEndUserMessageOperation,
    operationMetadata.createEndUserMessage
  ),
  registerOperation(
    listEndUserMessagesOperation,
    operationMetadata.listEndUserMessages
  ),
  registerOperation(
    startEndUserExecutionOperation,
    operationMetadata.startEndUserExecution
  ),
  registerOperation(
    getEndUserExecutionOperation,
    operationMetadata.getEndUserExecution
  ),
  registerOperation(
    listEndUserApprovalRequestsOperation,
    operationMetadata.listEndUserApprovalRequests
  ),
  registerOperation(
    getEndUserApprovalRequestOperation,
    operationMetadata.getEndUserApprovalRequest
  ),
  registerOperation(
    decideEndUserApprovalRequestOperation,
    operationMetadata.decideEndUserApprovalRequest
  ),
  registerOperation(
    listPendingActionIntentsOperation,
    operationMetadata.listPendingActionIntents
  ),
  registerOperation(
    streamEndUserEventsOperation,
    operationMetadata.streamEndUserEvents
  ),
  registerOperation(
    listWebhookDeliveriesOperation,
    operationMetadata.listWebhookDeliveries
  ),
  registerOperation(
    listRegressionCasesOperation,
    operationMetadata.listRegressionCases
  ),
  registerOperation(
    createRegressionCaseFromStepOperation,
    operationMetadata.createRegressionCaseFromStep
  ),
  registerOperation(
    createRegressionCaseFromFlagOperation,
    operationMetadata.createRegressionCaseFromFlag
  ),
  registerOperation(
    archiveRegressionCaseOperation,
    operationMetadata.archiveRegressionCase
  ),
  registerOperation(
    updateRegressionCaseAssertionsOperation,
    operationMetadata.updateRegressionCaseAssertions
  ),
  registerOperation(
    listRegressionRunsOperation,
    operationMetadata.listRegressionRuns
  ),
  registerOperation(
    triggerRegressionRunOperation,
    operationMetadata.triggerRegressionRun
  ),
  registerOperation(
    getRegressionRunOperation,
    operationMetadata.getRegressionRun
  ),
  registerOperation(listWorkflowsOperation, operationMetadata.listWorkflows),
  registerOperation(createWorkflowOperation, operationMetadata.createWorkflow),
  registerOperation(getWorkflowOperation, operationMetadata.getWorkflow),
  registerOperation(updateWorkflowOperation, operationMetadata.updateWorkflow),
  registerOperation(
    replaceWorkflowDraftOperation,
    operationMetadata.replaceWorkflowDraft
  ),
  registerOperation(
    createWorkflowVersionOperation,
    operationMetadata.createWorkflowVersion
  ),
  registerOperation(
    listWorkflowVersionsOperation,
    operationMetadata.listWorkflowVersions
  ),
  registerOperation(
    getWorkflowVersionOperation,
    operationMetadata.getWorkflowVersion
  ),
  registerOperation(
    startWorkflowExecutionOperation,
    operationMetadata.startWorkflowExecution
  ),
  registerOperation(
    listWorkflowExecutionsOperation,
    operationMetadata.listWorkflowExecutions
  ),
  registerOperation(
    listWorkspaceExecutionsOperation,
    operationMetadata.listWorkspaceExecutions
  ),
  registerOperation(
    countWorkspaceExecutionsOperation,
    operationMetadata.countWorkspaceExecutions
  ),
  registerOperation(
    getWorkspaceExecutionOperation,
    operationMetadata.getWorkspaceExecution
  ),
  registerOperation(listSignalsOperation, operationMetadata.listSignals),
  registerOperation(getSignalTrendOperation, operationMetadata.getSignalTrend),
  registerOperation(getSignalOperation, operationMetadata.getSignal),
  registerOperation(resolveSignalOperation, operationMetadata.resolveSignal),
])
