import { z } from "zod"
import { connectionSchema } from "../resources/connection"
import {
  createGithubInstallationConnectionSchema,
  connectionSubjectAuthorizationSchema,
  connectionAuthorityRecordSchema,
  connectionAuthoritiesSchema,
  environmentConnectionsSchema,
} from "../resources/shared-connection"
import type { OperationDefinition } from "./operation"
const emptySchema = z.strictObject({})
/**
 * Lists the shared Connections of an Environment.
 *
 * `GET /v1/environments/{environmentId}/connections`
 *
 * Needs a workspace API key with the `connections:admin` scope, or an Operator
 * session. In the SDK: `connections.list` on `LineaOperator`.
 */
export const listEnvironmentConnectionsOperation = {
  operationId: "listEnvironmentConnections",
  method: "GET",
  path: "/v1/environments/{environmentId}/connections",
  plane: "control",
  auth: { kind: "workspace_key", scopes: ["connections:admin"] },
  alsoAcceptsWorkspaceSession: true,
  request: {
    path: z.strictObject({ environmentId: z.uuid() }),
    query: emptySchema,
    headers: emptySchema,
    body: z.undefined(),
  },
  response: { status: 200, body: environmentConnectionsSchema },
  errors: [
    "validation_failed",
    "authentication_failed",
    "scope_denied",
    "resource_not_found",
    "rate_limited",
  ],
} as const satisfies OperationDefinition

/**
 * Creates a shared Connection from a GitHub App installation.
 *
 * `POST /v1/environments/{environmentId}/connections/github-installations`
 *
 * Needs an Operator session; a workspace API key cannot call it, so the SDK has no
 * method for it.
 */
export const createGithubInstallationConnectionOperation = {
  operationId: "createGithubInstallationConnection",
  method: "POST",
  path: "/v1/environments/{environmentId}/connections/github-installations",
  plane: "control",
  auth: { kind: "workspace_session", scopes: [] },
  request: {
    path: z.strictObject({ environmentId: z.uuid() }),
    query: emptySchema,
    headers: emptySchema,
    body: createGithubInstallationConnectionSchema,
  },
  response: { status: 201, body: connectionSchema },
  errors: [
    "validation_failed",
    "authentication_failed",
    "scope_denied",
    "resource_not_found",
    "rate_limited",
    "recent_authentication_required",
  ],
} as const satisfies OperationDefinition

/**
 * Shows who may use a shared Connection and who reviews its actions.
 *
 * `GET /v1/environments/{environmentId}/connections/{connectionId}/authorities`
 *
 * Needs a workspace API key with the `connections:admin` scope, or an Operator
 * session. In the SDK: `connections.getAuthorities` on `LineaOperator`.
 */
export const getConnectionAuthoritiesOperation = {
  operationId: "getConnectionAuthorities",
  method: "GET",
  path: "/v1/environments/{environmentId}/connections/{connectionId}/authorities",
  plane: "control",
  auth: { kind: "workspace_key", scopes: ["connections:admin"] },
  alsoAcceptsWorkspaceSession: true,
  request: {
    path: z.strictObject({ environmentId: z.uuid(), connectionId: z.uuid() }),
    query: emptySchema,
    headers: emptySchema,
    body: z.undefined(),
  },
  response: { status: 200, body: connectionAuthoritiesSchema },
  errors: [
    "validation_failed",
    "authentication_failed",
    "scope_denied",
    "resource_not_found",
    "rate_limited",
  ],
} as const satisfies OperationDefinition

/**
 * Lets an External Subject request actions through a shared Connection.
 *
 * `POST /v1/environments/{environmentId}/connections/{connectionId}/access-grants`
 *
 * Needs a workspace API key with the `connections:admin` scope, or an Operator
 * session. In the SDK: `connections.grantAccess` on `LineaOperator`.
 */
export const grantConnectionAccessOperation = {
  operationId: "grantConnectionAccess",
  method: "POST",
  path: "/v1/environments/{environmentId}/connections/{connectionId}/access-grants",
  plane: "control",
  auth: { kind: "workspace_key", scopes: ["connections:admin"] },
  alsoAcceptsWorkspaceSession: true,
  request: {
    path: z.strictObject({ environmentId: z.uuid(), connectionId: z.uuid() }),
    query: emptySchema,
    headers: emptySchema,
    body: connectionSubjectAuthorizationSchema,
  },
  response: { status: 201, body: connectionAuthorityRecordSchema },
  errors: [
    "validation_failed",
    "authentication_failed",
    "scope_denied",
    "resource_not_found",
    "rate_limited",
    "recent_authentication_required",
  ],
} as const satisfies OperationDefinition

/**
 * Withdraws a requester grant on a shared Connection.
 *
 * `DELETE /v1/environments/{environmentId}/connections/{connectionId}/access-grants/{authorizationId}`
 *
 * Needs an Operator session; a workspace API key cannot call it, so the SDK has no
 * method for it.
 */
export const revokeConnectionAccessOperation = {
  operationId: "revokeConnectionAccess",
  method: "DELETE",
  path: "/v1/environments/{environmentId}/connections/{connectionId}/access-grants/{authorizationId}",
  plane: "control",
  auth: { kind: "workspace_session", scopes: [] },
  request: {
    path: z.strictObject({
      environmentId: z.uuid(),
      connectionId: z.uuid(),
      authorizationId: z.uuid(),
    }),
    query: emptySchema,
    headers: emptySchema,
    body: z.undefined(),
  },
  response: { status: 200, body: connectionAuthorityRecordSchema },
  errors: [
    "validation_failed",
    "authentication_failed",
    "scope_denied",
    "resource_not_found",
    "rate_limited",
    "recent_authentication_required",
  ],
} as const satisfies OperationDefinition

/**
 * Makes an External Subject a reviewer of actions on a shared Connection.
 *
 * `POST /v1/environments/{environmentId}/connections/{connectionId}/reviewer-assignments`
 *
 * Needs an Operator session; a workspace API key cannot call it, so the SDK has no
 * method for it.
 */
export const assignConnectionReviewerOperation = {
  operationId: "assignConnectionReviewer",
  method: "POST",
  path: "/v1/environments/{environmentId}/connections/{connectionId}/reviewer-assignments",
  plane: "control",
  auth: { kind: "workspace_session", scopes: [] },
  request: {
    path: z.strictObject({ environmentId: z.uuid(), connectionId: z.uuid() }),
    query: emptySchema,
    headers: emptySchema,
    body: connectionSubjectAuthorizationSchema,
  },
  response: { status: 201, body: connectionAuthorityRecordSchema },
  errors: [
    "validation_failed",
    "authentication_failed",
    "scope_denied",
    "resource_not_found",
    "rate_limited",
    "recent_authentication_required",
  ],
} as const satisfies OperationDefinition

/**
 * Removes a reviewer assignment from a shared Connection.
 *
 * `DELETE /v1/environments/{environmentId}/connections/{connectionId}/reviewer-assignments/{authorizationId}`
 *
 * Needs an Operator session; a workspace API key cannot call it, so the SDK has no
 * method for it.
 */
export const revokeConnectionReviewerOperation = {
  operationId: "revokeConnectionReviewer",
  method: "DELETE",
  path: "/v1/environments/{environmentId}/connections/{connectionId}/reviewer-assignments/{authorizationId}",
  plane: "control",
  auth: { kind: "workspace_session", scopes: [] },
  request: {
    path: z.strictObject({
      environmentId: z.uuid(),
      connectionId: z.uuid(),
      authorizationId: z.uuid(),
    }),
    query: emptySchema,
    headers: emptySchema,
    body: z.undefined(),
  },
  response: { status: 200, body: connectionAuthorityRecordSchema },
  errors: [
    "validation_failed",
    "authentication_failed",
    "scope_denied",
    "resource_not_found",
    "rate_limited",
    "recent_authentication_required",
  ],
} as const satisfies OperationDefinition

/**
 * Revokes a shared Connection so no Execution can use it again.
 *
 * `DELETE /v1/environments/{environmentId}/connections/{connectionId}`
 *
 * Needs an Operator session; a workspace API key cannot call it, so the SDK has no
 * method for it.
 */
export const revokeSharedConnectionOperation = {
  operationId: "revokeSharedConnection",
  method: "DELETE",
  path: "/v1/environments/{environmentId}/connections/{connectionId}",
  plane: "control",
  auth: { kind: "workspace_session", scopes: [] },
  request: {
    path: z.strictObject({ environmentId: z.uuid(), connectionId: z.uuid() }),
    query: emptySchema,
    headers: emptySchema,
    body: z.undefined(),
  },
  response: { status: 200, body: connectionSchema },
  errors: [
    "validation_failed",
    "authentication_failed",
    "scope_denied",
    "resource_not_found",
    "rate_limited",
    "recent_authentication_required",
  ],
} as const satisfies OperationDefinition
