export {
  LineaUserClient,
  type LineaUserClientOptions,
  type LineaUserSession,
  type StartAuthorizationInput,
  type CompleteAuthorizationInput,
  type StreamEventsOptions,
  type UserEventUpdate,
} from "./user-client.js"
export { LineaExecutionHandle } from "./execution-handle.js"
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
/** Result of deciding an approval request. */
export type { ApprovalDecision } from "@linealabs/protocol/resources"
/** An approval the End-User must decide. */
export type { ApprovalRequest } from "@linealabs/protocol/resources"
/** A connector Connection the End-User can use. */
export type { Connection } from "@linealabs/protocol/resources"
/** In-flight Connection authorization. */
export type { ConnectionAuthorization } from "@linealabs/protocol/resources"
/** Start/launch response that includes the popup URL. */
export type { ConnectionAuthorizationResponse } from "@linealabs/protocol/resources"
/** Body for `launchConnectionAuthorization`. */
export type { LaunchConnectionAuthorization } from "@linealabs/protocol/resources"
/** One use of a Connection. */
export type { ConnectionUse } from "@linealabs/protocol/resources"
/** Query for `listConnections`. */
export type { ListConnectionsQuery } from "@linealabs/protocol/resources"
/** Query for `listConnectionUses`. */
export type { ListConnectionUsesQuery } from "@linealabs/protocol/resources"
/** An action the End-User still needs to complete. */
export type { PendingActionIntent } from "@linealabs/protocol/resources"
/** Query for `listPendingActionIntents`. */
export type { ListPendingActionIntentsQuery } from "@linealabs/protocol/resources"
/** Conversation as the End-User sees it. */
export type { ConversationProjection } from "@linealabs/protocol/resources"
/** Body for `createConversation`. */
export type { CreateEndUserConversation } from "@linealabs/protocol/resources"
/** Body for `sendMessage`. */
export type { CreateMessage } from "@linealabs/protocol/resources"
/** Body for `decide`. */
export type { DecideApprovalRequest } from "@linealabs/protocol/resources"
/** OIDC start response (`authorizationUrl`). */
export type { EndUserAuthorizationResponse } from "@linealabs/protocol/resources"
/** Connector audit event visible to the End-User. */
export type { EndUserConnectorAuditEvent } from "@linealabs/protocol/resources"
/** One message in a conversation. */
export type { MessageProjection } from "@linealabs/protocol/resources"
/** Execution as the End-User sees it. */
export type { PublicExecution } from "@linealabs/protocol/resources"
/** Body for `startConnectionAuthorization`. */
export type { StartConnectionAuthorization } from "@linealabs/protocol/resources"
/** Body for `startConnectionScopeUpgrade`. */
export type { StartConnectionScopeUpgrade } from "@linealabs/protocol/resources"
/** Body for `startExecution`. */
export type { StartEndUserExecution } from "@linealabs/protocol/resources"
/** Parsed event from `streamEvents`. Unknown types are skipped. */
export type { EventEnvelope } from "@linealabs/protocol/events"
/** Query for `streamEvents` (conversation and event type filters). */
export type { EventStreamQuery } from "@linealabs/protocol/events"
/** Known event type names. */
export type { EventType } from "@linealabs/protocol/events"
/** Page of `data` plus `nextCursor`. */
export type { PaginatedResponse } from "@linealabs/protocol/shared"
/** Cursor pagination query. */
export type { PaginationQuery } from "@linealabs/protocol/shared"
