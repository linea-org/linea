import { z } from "zod"
import {
  signalDetailSchema,
  signalEnvironmentSchema,
  signalSchema,
  signalSummarySchema,
  signalTrendPointSchema,
} from "../resources/workspace-signal"
import {
  authorizationSchema,
  builderErrors,
  emptySchema,
} from "./builder-request"
import type { OperationDefinition } from "./operation"

const signalPathSchema = z.strictObject({ id: z.string() })
const workflowFilterSchema = z.strictObject({
  workflowId: z.string().optional(),
})
const detailQuerySchema = z.strictObject({
  environment: signalEnvironmentSchema.optional(),
})

/**
 * Lists the Signals of the workspace.
 *
 * `GET /v1/signals`
 *
 * Needs a workspace API key with the `signals:read` scope. In the SDK:
 * `signals.list` on `Linea`.
 */
export const listSignalsOperation = {
  operationId: "listSignals",
  method: "GET",
  path: "/v1/signals",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["signals:read"] },
  request: {
    path: emptySchema,
    query: workflowFilterSchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: z.array(signalSummarySchema) },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Returns the daily Flag counts across Signals.
 *
 * `GET /v1/signals/trend`
 *
 * Needs a workspace API key with the `signals:read` scope. In the SDK:
 * `signals.getTrend` on `Linea`.
 */
export const getSignalTrendOperation = {
  operationId: "getSignalTrend",
  method: "GET",
  path: "/v1/signals/trend",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["signals:read"] },
  request: {
    path: emptySchema,
    query: workflowFilterSchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: z.array(signalTrendPointSchema) },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Returns one Signal with its Flags and per-model rates.
 *
 * `GET /v1/signals/{id}`
 *
 * Needs a workspace API key with the `signals:read` scope. In the SDK:
 * `signals.get` on `Linea`.
 */
export const getSignalOperation = {
  operationId: "getSignal",
  method: "GET",
  path: "/v1/signals/{id}",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["signals:read"] },
  request: {
    path: signalPathSchema,
    query: detailQuerySchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: signalDetailSchema },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Marks a Signal as resolved.
 *
 * `POST /v1/signals/{id}/resolve`
 *
 * Needs a workspace API key with the `signals:write` scope. In the SDK:
 * `signals.resolve` on `Linea`.
 */
export const resolveSignalOperation = {
  operationId: "resolveSignal",
  method: "POST",
  path: "/v1/signals/{id}/resolve",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["signals:write"] },
  request: {
    path: signalPathSchema,
    query: emptySchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 201, body: signalSchema },
  errors: builderErrors,
} as const satisfies OperationDefinition
