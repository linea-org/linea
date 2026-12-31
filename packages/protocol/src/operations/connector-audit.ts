import { z } from "zod"
import {
  endUserConnectorAuditEventSchema,
  operatorConnectorAuditEventSchema,
  workspaceConnectorAuditQuerySchema,
} from "../resources/connector-audit"
import { endUserSessionHeadersSchema } from "../resources/end-user-authorization"
import {
  paginatedResponseSchema,
  paginationQuerySchema,
} from "../shared/pagination"
import type { OperationDefinition } from "./operation"

const emptySchema = z.strictObject({})
const environmentPathSchema = z.strictObject({ environmentId: z.uuid() })

/**
 * Lists redacted Connection audit events for one Environment.
 *
 * `GET /v1/environments/{environmentId}/audit-events`
 *
 * Needs an Environment key with the `audit:read` scope. In the SDK:
 * `auditEvents.list` on `LineaEnvironment`.
 */
export const listEnvironmentConnectorAuditEventsOperation = {
  operationId: "listEnvironmentConnectorAuditEvents",
  method: "GET",
  path: "/v1/environments/{environmentId}/audit-events",
  plane: "control",
  auth: { kind: "environment_key", scopes: ["audit:read"] },
  request: {
    path: environmentPathSchema,
    query: paginationQuerySchema,
    headers: emptySchema,
    body: z.undefined(),
  },
  response: {
    status: 200,
    body: paginatedResponseSchema(operatorConnectorAuditEventSchema),
  },
  errors: [
    "validation_failed",
    "authentication_failed",
    "scope_denied",
    "resource_not_found",
    "rate_limited",
  ],
} as const satisfies OperationDefinition

/**
 * Lists redacted Connection audit events across the whole workspace.
 *
 * `GET /v1/audit-events`
 *
 * Needs a workspace API key with the `audit:read` scope. In the SDK:
 * `auditEvents.list` on `Linea`.
 */
export const listWorkspaceConnectorAuditEventsOperation = {
  operationId: "listWorkspaceConnectorAuditEvents",
  method: "GET",
  path: "/v1/audit-events",
  plane: "control",
  auth: { kind: "workspace_key", scopes: ["audit:read"] },
  request: {
    path: emptySchema,
    query: workspaceConnectorAuditQuerySchema,
    headers: emptySchema,
    body: z.undefined(),
  },
  response: {
    status: 200,
    body: paginatedResponseSchema(operatorConnectorAuditEventSchema),
  },
  errors: [
    "validation_failed",
    "authentication_failed",
    "scope_denied",
    "rate_limited",
  ],
} as const satisfies OperationDefinition

/**
 * Lists the Connection audit events that concern the signed-in end user.
 *
 * `GET /v1/user/audit-events`
 *
 * Needs an end-user session. In the SDK: `auditEvents.list` on `LineaUser`.
 */
export const listEndUserConnectorAuditEventsOperation = {
  operationId: "listEndUserConnectorAuditEvents",
  method: "GET",
  path: "/v1/user/audit-events",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: emptySchema,
    query: paginationQuerySchema,
    headers: endUserSessionHeadersSchema,
    body: z.undefined(),
  },
  response: {
    status: 200,
    body: paginatedResponseSchema(endUserConnectorAuditEventSchema),
  },
  errors: [
    "validation_failed",
    "authentication_failed",
    "session_expired",
    "session_revoked",
    "proof_invalid",
    "rate_limited",
  ],
} as const satisfies OperationDefinition
