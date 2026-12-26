import { z } from "zod"
import {
  countWorkspaceExecutionsQuerySchema,
  listWorkspaceExecutionsQuerySchema,
  workspaceExecutionDetailSchema,
  workspaceExecutionPageSchema,
  workspaceExecutionSchema,
} from "../resources/workspace-execution"
import { idempotencyKeySchema } from "../shared/idempotency"
import {
  authorizationSchema,
  builderErrors,
  emptySchema,
} from "./builder-request"
import type { OperationDefinition } from "./operation"

const workflowPathSchema = z.strictObject({ workflowId: z.string() })
const executionPathSchema = z.strictObject({ id: z.string() })
const startHeadersSchema = authorizationSchema.extend({
  "idempotency-key": idempotencyKeySchema.optional(),
})
const startBodySchema = z.object({
  triggerPayload: z.record(z.string(), z.unknown()).optional(),
  environment: z.enum(["dev", "production"]).optional(),
  externalSubjectId: z.string().optional(),
})

/**
 * Starts an Execution of the version published to an Environment.
 *
 * `POST /v1/workflows/{workflowId}/executions`
 *
 * Needs a workspace API key with the `executions:start` scope. In the SDK:
 * `executions.start` on `Linea`.
 */
export const startWorkflowExecutionOperation = {
  operationId: "startWorkflowExecution",
  method: "POST",
  path: "/v1/workflows/{workflowId}/executions",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["executions:start"] },
  request: {
    path: workflowPathSchema,
    query: emptySchema,
    headers: startHeadersSchema,
    body: startBodySchema,
  },
  response: { status: 201, body: workspaceExecutionSchema },
  errors: [...builderErrors, "idempotency_conflict"],
} as const satisfies OperationDefinition

/**
 * Lists the newest Executions of one Workflow.
 *
 * `GET /v1/workflows/{workflowId}/executions`
 *
 * Needs a workspace API key with the `executions:read` scope. In the SDK:
 * `executions.listForWorkflow` on `Linea`.
 */
export const listWorkflowExecutionsOperation = {
  operationId: "listWorkflowExecutions",
  method: "GET",
  path: "/v1/workflows/{workflowId}/executions",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["executions:read"] },
  request: {
    path: workflowPathSchema,
    query: emptySchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: z.array(workspaceExecutionSchema) },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Lists one page of the Executions of the workspace.
 *
 * `GET /v1/executions`
 *
 * Needs a workspace API key with the `executions:read` scope. In the SDK:
 * `executions.list` on `Linea`.
 */
export const listWorkspaceExecutionsOperation = {
  operationId: "listWorkspaceExecutions",
  method: "GET",
  path: "/v1/executions",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["executions:read"] },
  request: {
    path: emptySchema,
    query: listWorkspaceExecutionsQuerySchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: workspaceExecutionPageSchema },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Counts the Executions created after a position.
 *
 * `GET /v1/executions/new-count`
 *
 * Needs a workspace API key with the `executions:read` scope. In the SDK:
 * `executions.count` on `Linea`.
 */
export const countWorkspaceExecutionsOperation = {
  operationId: "countWorkspaceExecutions",
  method: "GET",
  path: "/v1/executions/new-count",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["executions:read"] },
  request: {
    path: emptySchema,
    query: countWorkspaceExecutionsQuerySchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: z.number() },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Returns one Execution with its trace steps.
 *
 * `GET /v1/workspace/executions/{id}`
 *
 * Needs a workspace API key with the `executions:read` scope. In the SDK:
 * `executions.get` on `Linea`.
 */
export const getWorkspaceExecutionOperation = {
  operationId: "getWorkspaceExecution",
  method: "GET",
  path: "/v1/workspace/executions/{id}",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["executions:read"] },
  request: {
    path: executionPathSchema,
    query: emptySchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: workspaceExecutionDetailSchema },
  errors: builderErrors,
} as const satisfies OperationDefinition
