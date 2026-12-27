import { z } from "zod"
import {
  workflowGraphSchema,
  workflowSchema,
  workflowVersionSchema,
} from "../resources/workflow"
import {
  authorizationSchema,
  builderErrors,
  emptySchema,
} from "./builder-request"
import type { OperationDefinition } from "./operation"

const workflowPathSchema = z.strictObject({ id: z.string() })
const versionPathSchema = workflowPathSchema.extend({ versionId: z.string() })
const slugSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
const nameSchema = z.string().min(1).max(200)
const descriptionSchema = z.string().max(2000)
const draftGraphSchema = z.record(z.string(), z.unknown())
const createWorkflowBodySchema = z.strictObject({
  applicationId: z.uuid(),
  name: nameSchema,
  slug: slugSchema,
  description: descriptionSchema.optional(),
  graph: draftGraphSchema.optional(),
})
const updateWorkflowBodySchema = z.strictObject({
  name: nameSchema.optional(),
  slug: slugSchema.optional(),
  description: descriptionSchema.optional(),
  archived: z.boolean().optional(),
})
const replaceDraftBodySchema = z.strictObject({
  graph: draftGraphSchema,
  expectedDraftUpdatedAt: z.iso.datetime().nullable().optional(),
})
const createVersionBodySchema = z.strictObject({
  graph: workflowGraphSchema,
  message: z.string().max(500).optional(),
  workflowContractRevisionId: z.uuid().optional(),
})

/**
 * Lists the Workflows of the workspace.
 *
 * `GET /v1/workflows`
 *
 * Needs a workspace API key with the `workflows:read` scope. In the SDK:
 * `workflows.list` on `Linea`.
 */
export const listWorkflowsOperation = {
  operationId: "listWorkflows",
  method: "GET",
  path: "/v1/workflows",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["workflows:read"] },
  request: {
    path: emptySchema,
    query: emptySchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: z.array(workflowSchema) },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Creates a Workflow in an Application, optionally with a first draft graph.
 *
 * `POST /v1/workflows`
 *
 * Needs a workspace API key with the `workflows:write` scope. In the SDK:
 * `workflows.create` on `Linea`.
 */
export const createWorkflowOperation = {
  operationId: "createWorkflow",
  method: "POST",
  path: "/v1/workflows",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["workflows:write"] },
  request: {
    path: emptySchema,
    query: emptySchema,
    headers: authorizationSchema,
    body: createWorkflowBodySchema,
  },
  response: { status: 201, body: workflowSchema },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Returns one Workflow with its draft.
 *
 * `GET /v1/workflows/{id}`
 *
 * Needs a workspace API key with the `workflows:read` scope. In the SDK:
 * `workflows.get` on `Linea`.
 */
export const getWorkflowOperation = {
  operationId: "getWorkflow",
  method: "GET",
  path: "/v1/workflows/{id}",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["workflows:read"] },
  request: {
    path: workflowPathSchema,
    query: emptySchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: workflowSchema },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Renames, describes, archives or restores a Workflow.
 *
 * `PATCH /v1/workflows/{id}`
 *
 * Needs a workspace API key with the `workflows:write` scope. In the SDK:
 * `workflows.update` on `Linea`.
 */
export const updateWorkflowOperation = {
  operationId: "updateWorkflow",
  method: "PATCH",
  path: "/v1/workflows/{id}",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["workflows:write"] },
  request: {
    path: workflowPathSchema,
    query: emptySchema,
    headers: authorizationSchema,
    body: updateWorkflowBodySchema,
  },
  response: { status: 200, body: workflowSchema },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Replaces the unpublished draft graph of a Workflow.
 *
 * `PUT /v1/workflows/{id}/draft`
 *
 * Needs a workspace API key with the `workflows:write` scope. In the SDK:
 * `workflows.replaceDraft` on `Linea`.
 *
 * With `expectedDraftUpdatedAt` (the `draftUpdatedAt` the graph is based on, or
 * `null` for no draft yet), a draft saved since is left alone and the call
 * answers 409. Without it, the draft is replaced.
 */
export const replaceWorkflowDraftOperation = {
  operationId: "replaceWorkflowDraft",
  method: "PUT",
  path: "/v1/workflows/{id}/draft",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["workflows:write"] },
  request: {
    path: workflowPathSchema,
    query: emptySchema,
    headers: authorizationSchema,
    body: replaceDraftBodySchema,
  },
  response: { status: 200, body: workflowSchema },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Saves a graph as a new immutable Workflow version.
 *
 * `POST /v1/workflows/{id}/versions`
 *
 * Needs a workspace API key with the `workflows:write` scope. In the SDK:
 * `workflows.createVersion` on `Linea`.
 */
export const createWorkflowVersionOperation = {
  operationId: "createWorkflowVersion",
  method: "POST",
  path: "/v1/workflows/{id}/versions",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["workflows:write"] },
  request: {
    path: workflowPathSchema,
    query: emptySchema,
    headers: authorizationSchema,
    body: createVersionBodySchema,
  },
  response: { status: 201, body: workflowVersionSchema },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Lists the saved versions of a Workflow.
 *
 * `GET /v1/workflows/{id}/versions`
 *
 * Needs a workspace API key with the `workflows:read` scope. In the SDK:
 * `workflows.listVersions` on `Linea`.
 */
export const listWorkflowVersionsOperation = {
  operationId: "listWorkflowVersions",
  method: "GET",
  path: "/v1/workflows/{id}/versions",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["workflows:read"] },
  request: {
    path: workflowPathSchema,
    query: emptySchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: z.array(workflowVersionSchema) },
  errors: builderErrors,
} as const satisfies OperationDefinition

/**
 * Returns one saved version of a Workflow.
 *
 * `GET /v1/workflows/{id}/versions/{versionId}`
 *
 * Needs a workspace API key with the `workflows:read` scope. In the SDK:
 * `workflows.getVersion` on `Linea`.
 */
export const getWorkflowVersionOperation = {
  operationId: "getWorkflowVersion",
  method: "GET",
  path: "/v1/workflows/{id}/versions/{versionId}",
  plane: "control",
  surface: "builder",
  auth: { kind: "workspace_key", scopes: ["workflows:read"] },
  request: {
    path: versionPathSchema,
    query: emptySchema,
    headers: authorizationSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: workflowVersionSchema },
  errors: builderErrors,
} as const satisfies OperationDefinition
