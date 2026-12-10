import { z } from "zod"

/**
 * Zod schema for resource identifiers: 1 to 128 characters of letters, digits,
 * `_` and `-`.
 */
export const identifierSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/)

/** Zod schema for the id of an Environment. */
export const environmentIdSchema = identifierSchema
/** Zod schema for the id of a Workflow. */
export const workflowIdSchema = identifierSchema
/** Zod schema for the id of a Workflow Contract. */
export const workflowContractIdSchema = identifierSchema
/** Zod schema for the id of an External Subject. */
export const externalSubjectIdSchema = identifierSchema
/** Zod schema for the id of a Conversation. */
export const conversationIdSchema = identifierSchema
/** Zod schema for the id of an Execution. */
export const executionIdSchema = identifierSchema
/** Zod schema for the id of an Approval Request. */
export const approvalRequestIdSchema = identifierSchema
/** Zod schema for the id of an Approval Decision. */
export const decisionIdSchema = identifierSchema
/** Zod schema for the id of an Action Intent. */
export const actionIntentIdSchema = identifierSchema
/** Zod schema for the id of a Connection. */
export const connectionIdSchema = identifierSchema
/** Zod schema for the id of an event. */
export const eventIdSchema = identifierSchema

/** Opaque resource identifier. Compare for equality only. */
export type Identifier = z.infer<typeof identifierSchema>
/** Identifier of an Environment, the deployment target a workflow runs in. */
export type EnvironmentId = z.infer<typeof environmentIdSchema>
/** Identifier of a Workflow. */
export type WorkflowId = z.infer<typeof workflowIdSchema>
/**
 * Identifier of a Workflow Contract, the declared input and output shape of a
 * Workflow.
 */
export type WorkflowContractId = z.infer<typeof workflowContractIdSchema>
/** Identifier of an External Subject, your own end user as known to Linea. */
export type ExternalSubjectId = z.infer<typeof externalSubjectIdSchema>
/** Identifier of a Conversation. */
export type ConversationId = z.infer<typeof conversationIdSchema>
/** Identifier of an Execution, one run of a Workflow. */
export type ExecutionId = z.infer<typeof executionIdSchema>
/**
 * Identifier of an Approval Request, a pause that waits for a human decision.
 */
export type ApprovalRequestId = z.infer<typeof approvalRequestIdSchema>
/** Identifier of the Approval Decision that resolved an Approval Request. */
export type DecisionId = z.infer<typeof decisionIdSchema>
/**
 * Identifier of an Action Intent, a proposed side effect awaiting execution.
 */
export type ActionIntentId = z.infer<typeof actionIntentIdSchema>
/** Identifier of a Connection to an external provider such as GitHub. */
export type ConnectionId = z.infer<typeof connectionIdSchema>
/**
 * Identifier of an event; unique per event, so use it to deduplicate
 * deliveries.
 */
export type EventId = z.infer<typeof eventIdSchema>
