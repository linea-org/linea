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
] as const

/**
 * Route definition for `POST /v1/user/connections/authorizations`. Start
 * provider authorization for an End User's Connection. Authenticated with end
 * user session.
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
    "service_unavailable",
  ],
} as const satisfies OperationDefinition

/**
 * Route definition for `GET /v1/user/connections`. List the End User's
 * Environment-scoped Connections. Authenticated with end user session.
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
 * Route definition for `GET
 * /v1/user/connections/authorizations/{authorizationId}`. Inspect the bounded
 * result of provider authorization. Authenticated with end user session.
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
 * Route definition for `GET /v1/user/connections/{connectionId}`. Inspect one
 * End User Connection without provider credentials. Authenticated with end
 * user session.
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
 * Route definition for `POST
 * /v1/user/connections/{connectionId}/authorizations`. Start explicit provider
 * authorization for a Connection scope upgrade or reauthorization.
 * Authenticated with end user session.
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
 * Route definition for `GET /v1/user/connections/{connectionId}/uses`. List
 * recent redacted terminal uses of one Connection. Authenticated with end user
 * session.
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
  errors: [...errors, "rate_limited"],
} as const satisfies OperationDefinition

/**
 * Route definition for `DELETE /v1/user/connections/{connectionId}`. Revoke
 * one End User Connection and remove its active credential. Authenticated with
 * end user session.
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
 * Route definition for `POST
 * /v1/user/connections/authorizations/{authorizationId}/launch`. Bind provider
 * authorization to the initiating browser and session. Authenticated with end
 * user session.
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
