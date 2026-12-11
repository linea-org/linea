import { z } from "zod"
import {
  endUserAuthorizationResponseSchema,
  endUserIdentityExchangeSchema,
  createEndUserSessionHeadersSchema,
  createEndUserSessionSchema,
  endUserSessionCredentialSchema,
  endUserSessionHeadersSchema,
  exchangeEndUserAuthorizationSchema,
  startEndUserAuthorizationSchema,
} from "../resources/end-user-authorization"
import type { OperationDefinition } from "./operation"

const emptySchema = z.strictObject({})
const originHeadersSchema = z.strictObject({ origin: z.url().optional() })

/**
 * Begins the OIDC sign-in, with PKCE, that leads to an end-user session.
 *
 * `POST /v1/user-sessions/authorization`
 *
 * Needs no credential. In the SDK: `session.startAuthorization` on
 * `LineaUser`.
 */
export const startEndUserAuthorizationOperation = {
  operationId: "startEndUserAuthorization",
  method: "POST",
  path: "/v1/user-sessions/authorization",
  plane: "end_user",
  auth: { kind: "none", scopes: [] },
  request: {
    path: emptySchema,
    query: emptySchema,
    headers: originHeadersSchema,
    body: startEndUserAuthorizationSchema,
  },
  response: { status: 201, body: endUserAuthorizationResponseSchema },
  errors: [
    "validation_failed",
    "identity_exchange_failed",
    "identity_provider_unavailable",
    "rate_limited",
  ],
} as const satisfies OperationDefinition

/**
 * Trades the sign-in code and PKCE verifier for a one-time exchange token.
 *
 * `POST /v1/user-sessions/exchange`
 *
 * Needs no credential. In the SDK: `session.completeAuthorization` on
 * `LineaUser`.
 */
export const exchangeEndUserAuthorizationOperation = {
  operationId: "exchangeEndUserAuthorization",
  method: "POST",
  path: "/v1/user-sessions/exchange",
  plane: "end_user",
  auth: { kind: "none", scopes: [] },
  request: {
    path: emptySchema,
    query: emptySchema,
    headers: originHeadersSchema,
    body: exchangeEndUserAuthorizationSchema,
  },
  response: { status: 201, body: endUserIdentityExchangeSchema },
  errors: [
    "validation_failed",
    "identity_exchange_failed",
    "identity_provider_unavailable",
    "rate_limited",
  ],
} as const satisfies OperationDefinition

/**
 * Turns an exchange token into a session bound to the client's DPoP key.
 *
 * `POST /v1/user-sessions`
 *
 * Needs no credential. In the SDK: `session.completeAuthorization` on
 * `LineaUser`.
 */
export const createEndUserSessionOperation = {
  operationId: "createEndUserSession",
  method: "POST",
  path: "/v1/user-sessions",
  plane: "end_user",
  auth: { kind: "none", scopes: [] },
  request: {
    path: emptySchema,
    query: emptySchema,
    headers: createEndUserSessionHeadersSchema,
    body: createEndUserSessionSchema,
  },
  response: { status: 201, body: endUserSessionCredentialSchema },
  errors: [
    "validation_failed",
    "identity_exchange_failed",
    "proof_invalid",
    "rate_limited",
  ],
} as const satisfies OperationDefinition

/**
 * Swaps the current session for a new one on the same DPoP key.
 *
 * `POST /v1/user-sessions/current/refresh`
 *
 * Needs an end-user session that has not expired. The response is a new
 * credential, like {@link createEndUserSessionOperation}'s; the old token
 * stops working. A session cannot be refreshed forever: when the server
 * refuses, the user signs in again. In the SDK: `session.refresh` on
 * `LineaUser`.
 */
export const refreshEndUserSessionOperation = {
  operationId: "refreshEndUserSession",
  method: "POST",
  path: "/v1/user-sessions/current/refresh",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: emptySchema,
    query: emptySchema,
    headers: endUserSessionHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: endUserSessionCredentialSchema },
  errors: [
    "validation_failed",
    "authentication_failed",
    "session_expired",
    "session_revoked",
    "session_rotated",
    "session_refresh_limit_reached",
    "proof_invalid",
    "rate_limited",
  ],
} as const satisfies OperationDefinition

/**
 * Signs the end user out by revoking the current session.
 *
 * `DELETE /v1/user-sessions/current`
 *
 * Needs an end-user session. In the SDK: `session.revoke` on `LineaUser`.
 */
export const revokeEndUserSessionOperation = {
  operationId: "revokeEndUserSession",
  method: "DELETE",
  path: "/v1/user-sessions/current",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: emptySchema,
    query: emptySchema,
    headers: endUserSessionHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 204, body: z.undefined() },
  errors: [
    "validation_failed",
    "authentication_failed",
    "session_expired",
    "session_revoked",
    "proof_invalid",
  ],
} as const satisfies OperationDefinition
