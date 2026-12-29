import { z } from "zod"
import {
  createRegressionCaseFromFlagSchema,
  createRegressionCaseFromStepSchema,
  queuedRegressionRunSchema,
  regressionCaseSchema,
  regressionRunDetailSchema,
  regressionRunSchema,
  triggerRegressionRunSchema,
  updateRegressionCaseAssertionsSchema,
} from "../resources/regression"
import type { OperationDefinition } from "./operation"

const emptySchema = z.strictObject({})
const authorizationSchema = z.strictObject({
  authorization: z.string().startsWith("Bearer "),
})
const workflowPathSchema = z.strictObject({ workflowId: z.string() })
const regressionCasePathSchema = workflowPathSchema.extend({ id: z.string() })
const regressionRunPathSchema = workflowPathSchema.extend({ id: z.string() })
const workspaceErrors = [
  "validation_failed",
  "authentication_failed",
  "scope_denied",
  "resource_not_found",
  "rate_limited",
  "conflict",
  "internal_error",
] as const

/**
 * Lists the saved Regression Cases of a Workflow.
 *
 * `GET /v1/workflows/{workflowId}/regression-cases`
 *
 * Needs a workspace API key with the `regressions:read` scope. In the SDK:
 * `regressions.listCases` on `Linea`.
 */
export const listRegressionCasesOperation = {
  operationId: "listRegressionCases",
  method: "GET",
  path: "/v1/workflows/{workflowId}/regression-cases",
  plane: "control",
  auth: { kind: "workspace_key", scopes: ["regressions:read"] },
  request: {
    path: workflowPathSchema,
    query: z.strictObject({
      includeArchived: z.enum(["true", "false"]).optional(),
    }),
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: z.array(regressionCaseSchema) },
  errors: workspaceErrors,
} as const satisfies OperationDefinition

/**
 * Saves one step of an Execution as a Regression Case.
 *
 * `POST /v1/workflows/{workflowId}/regression-cases/from-step`
 *
 * Needs an Operator session.
 */
export const createRegressionCaseFromStepOperation = {
  operationId: "createRegressionCaseFromStep",
  method: "POST",
  path: "/v1/workflows/{workflowId}/regression-cases/from-step",
  plane: "control",
  auth: { kind: "workspace_session", scopes: [] },
  request: {
    path: workflowPathSchema,
    query: emptySchema,
    headers: emptySchema,
    body: createRegressionCaseFromStepSchema,
  },
  response: { status: 201, body: regressionCaseSchema },
  errors: workspaceErrors,
} as const satisfies OperationDefinition

/**
 * Saves a flagged Execution as a Regression Case.
 *
 * `POST /v1/workflows/{workflowId}/regression-cases/from-flag`
 *
 * Needs an Operator session.
 */
export const createRegressionCaseFromFlagOperation = {
  operationId: "createRegressionCaseFromFlag",
  method: "POST",
  path: "/v1/workflows/{workflowId}/regression-cases/from-flag",
  plane: "control",
  auth: { kind: "workspace_session", scopes: [] },
  request: {
    path: workflowPathSchema,
    query: emptySchema,
    headers: emptySchema,
    body: createRegressionCaseFromFlagSchema,
  },
  response: { status: 201, body: regressionCaseSchema },
  errors: workspaceErrors,
} as const satisfies OperationDefinition

/**
 * Archives a Regression Case so later runs skip it.
 *
 * `POST /v1/workflows/{workflowId}/regression-cases/{id}/archive`
 *
 * Needs an Operator session.
 */
export const archiveRegressionCaseOperation = {
  operationId: "archiveRegressionCase",
  method: "POST",
  path: "/v1/workflows/{workflowId}/regression-cases/{id}/archive",
  plane: "control",
  auth: { kind: "workspace_session", scopes: [] },
  request: {
    path: regressionCasePathSchema,
    query: emptySchema,
    headers: emptySchema,
    body: z.undefined(),
  },
  response: { status: 201, body: regressionCaseSchema },
  errors: workspaceErrors,
} as const satisfies OperationDefinition

/**
 * Replaces the assertions of a Regression Case. Later runs check the new ones;
 * past results are unchanged.
 *
 * `PUT /v1/workflows/{workflowId}/regression-cases/{id}/assertions`
 *
 * Needs an Operator session.
 */
export const updateRegressionCaseAssertionsOperation = {
  operationId: "updateRegressionCaseAssertions",
  method: "PUT",
  path: "/v1/workflows/{workflowId}/regression-cases/{id}/assertions",
  plane: "control",
  auth: { kind: "workspace_session", scopes: [] },
  request: {
    path: regressionCasePathSchema,
    query: emptySchema,
    headers: emptySchema,
    body: updateRegressionCaseAssertionsSchema,
  },
  response: { status: 200, body: regressionCaseSchema },
  errors: workspaceErrors,
} as const satisfies OperationDefinition

/**
 * Lists the most recent Regression Runs of a Workflow.
 *
 * `GET /v1/workflows/{workflowId}/regression-runs`
 *
 * Needs a workspace API key with the `regressions:read` scope. In the SDK:
 * `regressions.listRuns` on `Linea`.
 */
export const listRegressionRunsOperation = {
  operationId: "listRegressionRuns",
  method: "GET",
  path: "/v1/workflows/{workflowId}/regression-runs",
  plane: "control",
  auth: { kind: "workspace_key", scopes: ["regressions:read"] },
  request: {
    path: workflowPathSchema,
    query: z.strictObject({
      limit: z.coerce.number().int().positive().max(100).optional(),
    }),
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: z.array(regressionRunSchema) },
  errors: workspaceErrors,
} as const satisfies OperationDefinition

/**
 * Queues a Regression Run for a Workflow.
 *
 * `POST /v1/workflows/{workflowId}/regression-runs`
 *
 * Needs an Operator session.
 */
export const triggerRegressionRunOperation = {
  operationId: "triggerRegressionRun",
  method: "POST",
  path: "/v1/workflows/{workflowId}/regression-runs",
  plane: "control",
  auth: { kind: "workspace_session", scopes: [] },
  request: {
    path: workflowPathSchema,
    query: emptySchema,
    headers: emptySchema,
    body: triggerRegressionRunSchema,
  },
  response: { status: 201, body: queuedRegressionRunSchema },
  errors: workspaceErrors,
} as const satisfies OperationDefinition

/**
 * Returns a Regression Run with the result of every case.
 *
 * `GET /v1/workflows/{workflowId}/regression-runs/{id}`
 *
 * Needs a workspace API key with the `regressions:read` scope. In the SDK:
 * `regressions.getRun` on `Linea`.
 */
export const getRegressionRunOperation = {
  operationId: "getRegressionRun",
  method: "GET",
  path: "/v1/workflows/{workflowId}/regression-runs/{id}",
  plane: "control",
  auth: { kind: "workspace_key", scopes: ["regressions:read"] },
  request: {
    path: regressionRunPathSchema,
    query: emptySchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: regressionRunDetailSchema },
  errors: workspaceErrors,
} as const satisfies OperationDefinition
