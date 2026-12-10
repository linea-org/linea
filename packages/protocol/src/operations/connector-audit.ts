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
 * Route definition for `GET /v1/environments/{environmentId}/audit-events`.
 * List redacted connector audit events for one Environment. Authenticated with
 * environment key (audit:read).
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
 * Route definition for `GET /v1/audit-events`. List redacted connector audit
 * events for one workspace. Authenticated with workspace key (audit:read).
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
  errors: ["validation_failed", "authentication_failed", "scope_denied"],
} as const satisfies OperationDefinition

/**
 * Route definition for `GET /v1/user/audit-events`. List connector audit
 * events owned by the authenticated End User. Authenticated with end user
 * session.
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
  ],
} as const satisfies OperationDefinition
