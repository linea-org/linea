import { z } from "zod"
import {
  idempotencyHeadersSchema,
  idempotencyKeySchema,
} from "../shared/idempotency"
import {
  paginatedResponseSchema,
  paginationQuerySchema,
} from "../shared/pagination"
import {
  conversationSchema,
  createEnvironmentConversationSchema,
  createEndUserConversationSchema,
  createMessageSchema,
  messageSchema,
  publicRuntimeIdSchema,
} from "../resources/conversation"
import { endUserSessionHeadersSchema } from "../resources/end-user-authorization"
import {
  executionSchema,
  startEnvironmentExecutionSchema,
  startEndUserExecutionSchema,
} from "../resources/execution"
import {
  externalSubjectSchema,
  provisionExternalSubjectSchema,
} from "../resources/external-subject"
import type { OperationDefinition } from "./operation"

const emptySchema = z.strictObject({})
const environmentPathSchema = z.strictObject({
  environmentId: publicRuntimeIdSchema,
})
const conversationPathSchema = z.strictObject({
  environmentId: publicRuntimeIdSchema,
  conversationId: publicRuntimeIdSchema,
})
const userConversationPathSchema = z.strictObject({
  conversationId: publicRuntimeIdSchema,
})
const executionPathSchema = z.strictObject({
  executionId: publicRuntimeIdSchema,
})
const environmentHeadersSchema = z.strictObject({
  authorization: z.string().startsWith("Bearer "),
})
const environmentMutationHeadersSchema = environmentHeadersSchema.extend({
  "idempotency-key": idempotencyKeySchema,
})
const endUserMutationHeadersSchema = endUserSessionHeadersSchema.extend({
  "idempotency-key": idempotencyKeySchema,
})
const runtimeErrors = [
  "validation_failed",
  "authentication_failed",
  "resource_not_found",
  "rate_limited",
] as const
const startErrors = [
  ...runtimeErrors,
  "workflow_binding_not_found",
  "workflow_binding_disabled",
  "workflow_start_not_allowed",
  "workflow_binding_incompatible",
  "idempotency_conflict",
  "service_unavailable",
] as const
const endUserErrors = [
  ...runtimeErrors,
  "session_expired",
  "session_revoked",
  "proof_invalid",
] as const

/**
 * Registers one of your users as an External Subject, or returns the existing
 * one.
 *
 * `POST /v1/environments/{environmentId}/subjects`
 *
 * Needs an Environment key with the `subjects:provision` scope. In the SDK:
 * `subjects.provision` on `LineaEnvironment`.
 */
export const provisionEnvironmentSubjectOperation = {
  operationId: "provisionEnvironmentSubject",
  method: "POST",
  path: "/v1/environments/{environmentId}/subjects",
  plane: "control",
  auth: { kind: "environment_key", scopes: ["subjects:provision"] },
  request: {
    path: environmentPathSchema,
    query: emptySchema,
    headers: environmentHeadersSchema,
    body: provisionExternalSubjectSchema,
  },
  response: { status: 200, body: externalSubjectSchema },
  errors: [...runtimeErrors, "external_subject_disabled", "scope_denied"],
} as const satisfies OperationDefinition

/**
 * Opens a Conversation for an External Subject you provisioned.
 *
 * `POST /v1/environments/{environmentId}/conversations`
 *
 * Needs an Environment key with the `conversations:write` scope. Send an
 * `Idempotency-Key`; replaying it returns the original response. In the SDK:
 * `conversations.create` on `LineaEnvironment`.
 */
export const createEnvironmentConversationOperation = {
  operationId: "createEnvironmentConversation",
  method: "POST",
  path: "/v1/environments/{environmentId}/conversations",
  plane: "control",
  auth: { kind: "environment_key", scopes: ["conversations:write"] },
  request: {
    path: environmentPathSchema,
    query: emptySchema,
    headers: environmentMutationHeadersSchema,
    body: createEnvironmentConversationSchema,
  },
  response: { status: 201, body: conversationSchema },
  errors: [
    ...runtimeErrors,
    "conversation_identity_conflict",
    "idempotency_conflict",
  ],
} as const satisfies OperationDefinition

/**
 * Lists the Conversations in an Environment.
 *
 * `GET /v1/environments/{environmentId}/conversations`
 *
 * Needs an Environment key with the `conversations:read` scope. In the SDK:
 * `conversations.list` on `LineaEnvironment`.
 */
export const listEnvironmentConversationsOperation = {
  operationId: "listEnvironmentConversations",
  method: "GET",
  path: "/v1/environments/{environmentId}/conversations",
  plane: "control",
  auth: { kind: "environment_key", scopes: ["conversations:read"] },
  request: {
    path: environmentPathSchema,
    query: paginationQuerySchema,
    headers: environmentHeadersSchema,
    body: z.undefined(),
  },
  response: {
    status: 200,
    body: paginatedResponseSchema(conversationSchema),
  },
  errors: runtimeErrors,
} as const satisfies OperationDefinition

/**
 * Returns one Conversation in an Environment.
 *
 * `GET /v1/environments/{environmentId}/conversations/{conversationId}`
 *
 * Needs an Environment key with the `conversations:read` scope. In the SDK:
 * `conversations.get` on `LineaEnvironment`.
 */
export const getEnvironmentConversationOperation = {
  operationId: "getEnvironmentConversation",
  method: "GET",
  path: "/v1/environments/{environmentId}/conversations/{conversationId}",
  plane: "control",
  auth: { kind: "environment_key", scopes: ["conversations:read"] },
  request: {
    path: conversationPathSchema,
    query: emptySchema,
    headers: environmentHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: conversationSchema },
  errors: runtimeErrors,
} as const satisfies OperationDefinition

/**
 * Lists the Messages of one Conversation in an Environment.
 *
 * `GET /v1/environments/{environmentId}/conversations/{conversationId}/messages`
 *
 * The first page holds the newest Messages, and `nextCursor` leads to older
 * ones. Each page is in `sequence` order.
 *
 * Needs an Environment key with the `conversations:read` scope. In the SDK:
 * `messages.list` on `LineaEnvironment`.
 */
export const listEnvironmentMessagesOperation = {
  operationId: "listEnvironmentMessages",
  method: "GET",
  path: "/v1/environments/{environmentId}/conversations/{conversationId}/messages",
  plane: "control",
  auth: { kind: "environment_key", scopes: ["conversations:read"] },
  request: {
    path: conversationPathSchema,
    query: paginationQuerySchema,
    headers: environmentHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: paginatedResponseSchema(messageSchema) },
  errors: runtimeErrors,
} as const satisfies OperationDefinition

/**
 * Starts an Execution of a bound Workflow for an External Subject.
 *
 * `POST /v1/environments/{environmentId}/executions`
 *
 * Needs an Environment key with the `executions:start` scope. Send an
 * `Idempotency-Key`; replaying it returns the original response. In the SDK:
 * `executions.start` on `LineaEnvironment`.
 */
export const startEnvironmentExecutionOperation = {
  operationId: "startEnvironmentExecution",
  method: "POST",
  path: "/v1/environments/{environmentId}/executions",
  plane: "control",
  auth: { kind: "environment_key", scopes: ["executions:start"] },
  request: {
    path: environmentPathSchema,
    query: emptySchema,
    headers: environmentMutationHeadersSchema,
    body: startEnvironmentExecutionSchema,
  },
  response: { status: 202, body: executionSchema },
  errors: startErrors,
} as const satisfies OperationDefinition

/**
 * Returns the current state of one Execution.
 *
 * `GET /v1/executions/{executionId}`
 *
 * Needs an Environment key with the `executions:read` scope. In the SDK:
 * `executions.get` on `LineaEnvironment`.
 */
export const getEnvironmentExecutionOperation = {
  operationId: "getEnvironmentExecution",
  method: "GET",
  path: "/v1/executions/{executionId}",
  plane: "control",
  auth: { kind: "environment_key", scopes: ["executions:read"] },
  request: {
    path: executionPathSchema,
    query: emptySchema,
    headers: environmentHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: executionSchema },
  errors: runtimeErrors,
} as const satisfies OperationDefinition

/**
 * Stops an Execution that has not finished.
 *
 * `POST /v1/executions/{executionId}/cancel`
 *
 * Needs an Environment key with the `executions:cancel` scope. Send an
 * `Idempotency-Key`; replaying it returns the original response. In the SDK:
 * `executions.cancel` on `LineaEnvironment`.
 */
export const cancelEnvironmentExecutionOperation = {
  operationId: "cancelEnvironmentExecution",
  method: "POST",
  path: "/v1/executions/{executionId}/cancel",
  plane: "control",
  auth: { kind: "environment_key", scopes: ["executions:cancel"] },
  request: {
    path: executionPathSchema,
    query: emptySchema,
    headers: idempotencyHeadersSchema.merge(environmentHeadersSchema),
    body: z.undefined(),
  },
  response: { status: 200, body: executionSchema },
  errors: [
    ...runtimeErrors,
    "execution_not_cancellable",
    "idempotency_conflict",
  ],
} as const satisfies OperationDefinition

/**
 * Opens a Conversation for the signed-in end user.
 *
 * `POST /v1/user/conversations`
 *
 * Needs an end-user session. Send an `Idempotency-Key`; replaying it returns
 * the original response. In the SDK: `conversations.create` on `LineaUser`.
 */
export const createEndUserConversationOperation = {
  operationId: "createEndUserConversation",
  method: "POST",
  path: "/v1/user/conversations",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: emptySchema,
    query: emptySchema,
    headers: endUserMutationHeadersSchema,
    body: createEndUserConversationSchema,
  },
  response: { status: 201, body: conversationSchema },
  errors: [
    ...endUserErrors,
    "conversation_identity_conflict",
    "idempotency_conflict",
  ],
} as const satisfies OperationDefinition

/**
 * Lists the signed-in end user's Conversations.
 *
 * `GET /v1/user/conversations`
 *
 * Needs an end-user session. In the SDK: `conversations.list` on `LineaUser`.
 */
export const listEndUserConversationsOperation = {
  operationId: "listEndUserConversations",
  method: "GET",
  path: "/v1/user/conversations",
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
    body: paginatedResponseSchema(conversationSchema),
  },
  errors: endUserErrors,
} as const satisfies OperationDefinition

/**
 * Returns one of the signed-in end user's Conversations.
 *
 * `GET /v1/user/conversations/{conversationId}`
 *
 * Needs an end-user session. In the SDK: `conversations.get` on `LineaUser`.
 */
export const getEndUserConversationOperation = {
  operationId: "getEndUserConversation",
  method: "GET",
  path: "/v1/user/conversations/{conversationId}",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: userConversationPathSchema,
    query: emptySchema,
    headers: endUserSessionHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: conversationSchema },
  errors: endUserErrors,
} as const satisfies OperationDefinition

/**
 * Adds a Message to one of the end user's Conversations and starts the reply.
 *
 * `POST /v1/user/conversations/{conversationId}/messages`
 *
 * Starts the Conversation's Workflow with the input `{ prompt: content }`. The
 * Message's `executionId` is that Execution. When it succeeds, its reply is an
 * `assistant` Message of the Conversation. If the Workflow cannot start, no
 * Message is added.
 *
 * Needs an end-user session, and a Workflow that end users may start. Send an
 * `Idempotency-Key`; replaying it returns the original response and starts
 * nothing. In the SDK: `messages.create` on `LineaUser`.
 */
export const createEndUserMessageOperation = {
  operationId: "createEndUserMessage",
  method: "POST",
  path: "/v1/user/conversations/{conversationId}/messages",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: userConversationPathSchema,
    query: emptySchema,
    headers: endUserMutationHeadersSchema,
    body: createMessageSchema,
  },
  response: { status: 201, body: messageSchema },
  errors: [
    ...endUserErrors,
    "workflow_start_not_allowed",
    "workflow_binding_incompatible",
    "idempotency_conflict",
  ],
} as const satisfies OperationDefinition

/**
 * Lists the Messages of one of the end user's Conversations.
 *
 * `GET /v1/user/conversations/{conversationId}/messages`
 *
 * Needs an end-user session. In the SDK: `messages.list` on `LineaUser`.
 */
export const listEndUserMessagesOperation = {
  operationId: "listEndUserMessages",
  method: "GET",
  path: "/v1/user/conversations/{conversationId}/messages",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: userConversationPathSchema,
    query: paginationQuerySchema,
    headers: endUserSessionHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: paginatedResponseSchema(messageSchema) },
  errors: endUserErrors,
} as const satisfies OperationDefinition

/**
 * Starts an Execution of a Workflow as the signed-in end user.
 *
 * `POST /v1/user/executions`
 *
 * Needs an end-user session. Send an `Idempotency-Key`; replaying it returns
 * the original response. In the SDK: `executions.start` on `LineaUser`.
 */
export const startEndUserExecutionOperation = {
  operationId: "startEndUserExecution",
  method: "POST",
  path: "/v1/user/executions",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: emptySchema,
    query: emptySchema,
    headers: endUserMutationHeadersSchema,
    body: startEndUserExecutionSchema,
  },
  response: { status: 202, body: executionSchema },
  errors: [
    ...startErrors,
    "session_expired",
    "session_revoked",
    "proof_invalid",
  ],
} as const satisfies OperationDefinition

/**
 * Returns one of the signed-in end user's Executions.
 *
 * `GET /v1/user/executions/{executionId}`
 *
 * Needs an end-user session. In the SDK: `executions.get` on `LineaUser`.
 */
export const getEndUserExecutionOperation = {
  operationId: "getEndUserExecution",
  method: "GET",
  path: "/v1/user/executions/{executionId}",
  plane: "end_user",
  auth: { kind: "end_user_session", scopes: [] },
  request: {
    path: executionPathSchema,
    query: emptySchema,
    headers: endUserSessionHeadersSchema,
    body: z.undefined(),
  },
  response: { status: 200, body: executionSchema },
  errors: endUserErrors,
} as const satisfies OperationDefinition
