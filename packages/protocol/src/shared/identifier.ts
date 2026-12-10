import { z } from "zod"

/** Validates an {@link Identifier}. */
export const identifierSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/)

/** Validates an {@link EnvironmentId}. */
export const environmentIdSchema = identifierSchema
/** Validates a {@link WorkflowId}. */
export const workflowIdSchema = identifierSchema
/** Validates a {@link WorkflowContractId}. */
export const workflowContractIdSchema = identifierSchema
/** Validates an {@link ExternalSubjectId}. */
export const externalSubjectIdSchema = identifierSchema
/** Validates a {@link ConversationId}. */
export const conversationIdSchema = identifierSchema
/** Validates an {@link ExecutionId}. */
export const executionIdSchema = identifierSchema
/** Validates an {@link ApprovalRequestId}. */
export const approvalRequestIdSchema = identifierSchema
/** Validates a {@link DecisionId}. */
export const decisionIdSchema = identifierSchema
/** Validates an {@link ActionIntentId}. */
export const actionIntentIdSchema = identifierSchema
/** Validates a {@link ConnectionId}. */
export const connectionIdSchema = identifierSchema
/** Validates an {@link EventId}. */
export const eventIdSchema = identifierSchema

/**
 * Opaque resource id: 1 to 128 letters, digits, `_` or `-`. Compare for
 * equality; never parse it.
 */
export type Identifier = z.infer<typeof identifierSchema>
/** Id of an Environment, one deployment target of your workflows. */
export type EnvironmentId = z.infer<typeof environmentIdSchema>
/** Id of a Workflow. */
export type WorkflowId = z.infer<typeof workflowIdSchema>
/**
 * Id of a Workflow Contract, the input and output schema a Workflow promises.
 */
export type WorkflowContractId = z.infer<typeof workflowContractIdSchema>
/** Id of an External Subject, Linea's record of one of your users. */
export type ExternalSubjectId = z.infer<typeof externalSubjectIdSchema>
/** Id of a Conversation. */
export type ConversationId = z.infer<typeof conversationIdSchema>
/** Id of an Execution, one run of a Workflow. */
export type ExecutionId = z.infer<typeof executionIdSchema>
/** Id of an Approval Request, a pause that waits for a person's decision. */
export type ApprovalRequestId = z.infer<typeof approvalRequestIdSchema>
/** Id of the decision that resolved an Approval Request. */
export type DecisionId = z.infer<typeof decisionIdSchema>
/** Id of an Action Intent, a side effect proposed but not yet carried out. */
export type ActionIntentId = z.infer<typeof actionIntentIdSchema>
/** Id of a Connection to an external provider such as GitHub. */
export type ConnectionId = z.infer<typeof connectionIdSchema>
/**
 * Id of an event. It is unique per event, so use it to drop duplicate
 * deliveries.
 */
export type EventId = z.infer<typeof eventIdSchema>
