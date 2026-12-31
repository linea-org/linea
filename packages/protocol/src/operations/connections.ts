import { z } from "zod"
import {
  connectionAuthorizationSchema,
  connectionSchema,
  connectionAuthorizationResponseSchema,
  connectionUseSchema,
  connectionsResponseSchema,
  listConnectionsQuerySchema,
  listConnectionUsesQuerySchema,
  launchConnectionAuthorizationSchema,
  startConnectionAuthorizationSchema,
  startConnectionScopeUpgradeSchema,
} from "../resources/connection"
import { paginatedResponseSchema } from "../shared/pagination"
import { endUserSessionHeadersSchema } from "../resources/end-user-authorization"
import type { OperationDefinition } from "./operation"

const emptySchema = z.strictObject({})
const connectionPathSchema = z.strictObject({
  connectionId: z.uuid(),
})
const connectionAuthorizationPathSchema = z.strictObject({
  authorizationId: z.uuid(),
})
const errors = [
  "validation_failed",
  "authentication_failed",
  "session_expired",
  "session_revoked",
  "proof_invalid",
  "resource_not_found",
  "rate_limited",
] as const

/**
 * Starts the provider sign-in that creates an end user's Connection.
 *
 * `POST /v1/user/connections/authorizations`
 *
 * Needs an end-user session. In the SDK: `connections.startAuthorization` on
 * `LineaUser`.
 */
export const startConnectionAuthorizationOperation = {
  operationId: "startConnectionAuthorization",
  method: "POST",
  path: "/v1/user/connections/authorizations",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: emptySchema,
    query: emptySchema,
    headers: endUserSessionHeadersSchema,
    body: startConnectionAuthorizationSchema,
  },
  response: { status: 201, body: connectionAuthorizationResponseSchema },
  errors: [
    "validation_failed",
    "authentication_failed",
    "session_expired",
    "session_revoked",
    "proof_invalid",
    "scope_denied",
    "resource_not_found",
    "rate_limited",
    "service_unavailable",
  ],
} as const satisfies OperationDefinition

/**
 * Lists the signed-in end user's Connections in this Environment.
 *
 * `GET /v1/user/connections`
 *
 * Needs an end-user session. In the SDK: `connections.list` on `LineaUser`.
 */
export const listConnectionsOperation = {
  operationId: "listConnections",
  method: "GET",
  path: "/v1/user/connections",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: emptySchema,
    query: listConnectionsQuerySchema,
    headers: endUserSessionHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: connectionsResponseSchema },
  errors,
} as const satisfies OperationDefinition

/**
 * Reports how a Connection authorization attempt ended.
 *
 * `GET /v1/user/connections/authorizations/{authorizationId}`
 *
 * Needs an end-user session. In the SDK: `connections.getAuthorization` on
 * `LineaUser`.
 */
export const getConnectionAuthorizationOperation = {
  operationId: "getConnectionAuthorization",
  method: "GET",
  path: "/v1/user/connections/authorizations/{authorizationId}",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: connectionAuthorizationPathSchema,
    query: emptySchema,
    headers: endUserSessionHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: connectionAuthorizationSchema },
  errors,
} as const satisfies OperationDefinition

/**
 * Returns one of the signed-in end user's Connections, without credentials.
 *
 * `GET /v1/user/connections/{connectionId}`
 *
 * Needs an end-user session. In the SDK: `connections.get` on `LineaUser`.
 */
export const getConnectionOperation = {
  operationId: "getConnection",
  method: "GET",
  path: "/v1/user/connections/{connectionId}",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: connectionPathSchema,
    query: emptySchema,
    headers: endUserSessionHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: connectionSchema },
  errors,
} as const satisfies OperationDefinition

/**
 * Starts a new provider sign-in to add scopes to a Connection or renew it.
 *
 * `POST /v1/user/connections/{connectionId}/authorizations`
 *
 * Needs an end-user session. In the SDK: `connections.startScopeUpgrade` on
 * `LineaUser`.
 */
export const startConnectionScopeUpgradeOperation = {
  operationId: "startConnectionScopeUpgrade",
  method: "POST",
  path: "/v1/user/connections/{connectionId}/authorizations",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: connectionPathSchema,
    query: emptySchema,
    headers: endUserSessionHeadersSchema,
    body: startConnectionScopeUpgradeSchema,
  },
  response: { status: 201, body: connectionAuthorizationResponseSchema },
  errors: [
    ...errors,
    "connection_scope_insufficient",
    "scope_denied",
    "service_unavailable",
  ],
} as const satisfies OperationDefinition

/**
 * Lists recent finished uses of one Connection, with details redacted.
 *
 * `GET /v1/user/connections/{connectionId}/uses`
 *
 * Needs an end-user session. In the SDK: `connections.listUses` on
 * `LineaUser`.
 */
export const listConnectionUsesOperation = {
  operationId: "listConnectionUses",
  method: "GET",
  path: "/v1/user/connections/{connectionId}/uses",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: connectionPathSchema,
    query: listConnectionUsesQuerySchema,
    headers: endUserSessionHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: paginatedResponseSchema(connectionUseSchema) },
  errors,
} as const satisfies OperationDefinition

/**
 * Revokes one of the end user's Connections and deletes its credential.
 *
 * `DELETE /v1/user/connections/{connectionId}`
 *
 * Needs an end-user session. In the SDK: `connections.revoke` on `LineaUser`.
 */
export const revokeConnectionOperation = {
  operationId: "revokeConnection",
  method: "DELETE",
  path: "/v1/user/connections/{connectionId}",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: connectionPathSchema,
    query: emptySchema,
    headers: endUserSessionHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: connectionSchema },
  errors: [...errors, "service_unavailable"],
} as const satisfies OperationDefinition

/**
 * Ties a provider authorization to the browser and session that started it.
 *
 * `POST /v1/user/connections/authorizations/{authorizationId}/launch`
 *
 * Needs an end-user session. In the SDK: `connections.launchAuthorization` on
 * `LineaUser`.
 */
export const launchConnectionAuthorizationOperation = {
  operationId: "launchConnectionAuthorization",
  method: "POST",
  path: "/v1/user/connections/authorizations/{authorizationId}/launch",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: connectionAuthorizationPathSchema,
    query: emptySchema,
    headers: endUserSessionHeadersSchema,
    body: launchConnectionAuthorizationSchema,
  },
  response: { status: 201, body: connectionAuthorizationResponseSchema },
  errors: [...errors, "service_unavailable"],
} as const satisfies OperationDefinition
