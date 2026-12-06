export {
  LineaUserClient,
  type IdempotencyOptions,
  type LineaUserClientOptions,
  type LineaUserSession,
  type StartAuthorizationInput,
  type CompleteAuthorizationInput,
  type StreamEventsOptions,
  type UserEventUpdate,
} from "./user-client.js"
export { LineaExecutionHandle } from "./execution-handle.js"
export type { RequestOptions } from "../http/request-control.js"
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
  ApprovalDecision,
  ApprovalRequest,
  Connection,
  ConnectionAuthorization,
  ConnectionAuthorizationResponse,
  LaunchConnectionAuthorization,
  ConnectionUse,
  ListConnectionsQuery,
  ListConnectionUsesQuery,
  PendingActionIntent,
  ListPendingActionIntentsQuery,
  ConversationProjection,
  CreateEndUserConversation,
  CreateMessage,
  DecideApprovalRequest,
  EndUserAuthorizationResponse,
  EndUserConnectorAuditEvent,
  MessageProjection,
  PublicExecution,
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
