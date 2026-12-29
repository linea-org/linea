export {
  LineaUser,
  type LineaUserOptions,
  type LineaUserSession,
  type StartSessionAuthorization,
  type CompleteSessionAuthorization,
  type StreamEventsOptions,
  type UserEventUpdate,
} from "./user.js"
export { ExecutionHandle } from "./execution-handle.js"
export { connectionFailureMessages } from "./connection-failure-messages.js"
export {
  executionErrorCodes,
  isExecutionErrorCode,
  type ExecutionErrorCode,
  type PublicIssue,
} from "@linealabs/protocol/errors"
export type {
  IdempotencyOptions,
  RequestOptions,
} from "../http/request-control.js"
export { LineaError } from "../http/errors.js"
export {
  LineaUserApiError,
  LineaUserNetworkError,
  LineaUserProtocolError,
  LineaUserSessionError,
} from "./errors.js"
export type {
  LineaUserProofKey,
  LineaUserProofKeyStore,
} from "./proof-key-store.js"
export type { LineaUserStorage } from "./state-store.js"
export type {
  ApprovalDecidedBy,
  ApprovalDecision,
  ApprovalRequest,
  Connection,
  ConnectionAuthorization,
  ConnectionAuthorizationFailureReason,
  ConnectionAuthorizationResponse,
  LaunchConnectionAuthorization,
  ConnectionUse,
  ListConnectionsQuery,
  ListConnectionUsesQuery,
  PendingActionIntent,
  ListPendingActionIntentsQuery,
  Conversation,
  CreateEndUserConversation,
  CreateMessage,
  DecideApprovalRequest,
  EndUserAuthorizationResponse,
  EndUserConnectorAuditEvent,
  Message,
  Execution,
  StartConnectionAuthorization,
  StartConnectionScopeUpgrade,
  StartEndUserExecution,
} from "@linealabs/protocol/resources"
export type {
  EventEnvelope,
  EventStreamQuery,
  EventType,
} from "@linealabs/protocol/events"
export type {
  PaginatedResponse,
  PaginationQuery,
} from "@linealabs/protocol/shared"
