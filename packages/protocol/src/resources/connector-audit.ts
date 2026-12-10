import { z } from "zod"
import { paginationQuerySchema } from "../shared/pagination"
import { timestampSchema } from "../shared/timestamp"
import { publicRuntimeIdSchema } from "./conversation"

/**
 * Zod enum of every audit fact type visible to an operator, covering
 * Connection lifecycle and Action Intent steps.
 */
export const connectorAuditFactTypeSchema = z.enum([
  "connection.created",
  "connection.refreshed",
  "connection.credential_rotated",
  "connection.reauthorization_required",
  "connection.revoked",
  "connection.revocation_payload_destroyed",
  "action_intent.created",
  "action_intent.consent_approved",
  "action_intent.consent_rejected",
  "action_intent.ready",
  "action_intent.executing",
  "action_intent.succeeded",
  "action_intent.failed",
  "action_intent.stale",
  "action_intent.rejected",
  "action_intent.cancelled",
  "action_intent.outcome_unknown",
])

/**
 * Zod enum of the audit fact types an end user may see; a subset of the
 * operator's set.
 */
export const endUserConnectorAuditFactTypeSchema = z.enum([
  "connection.created",
  "connection.refreshed",
  "connection.credential_rotated",
  "connection.reauthorization_required",
  "connection.revoked",
  "connection.revocation_payload_destroyed",
  "action_intent.consent_approved",
  "action_intent.consent_rejected",
  "action_intent.succeeded",
  "action_intent.failed",
  "action_intent.stale",
  "action_intent.rejected",
  "action_intent.cancelled",
  "action_intent.outcome_unknown",
])

const auditDisplaySchema = z.strictObject({
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  details: z.record(z.string(), z.string()).optional(),
})

const sharedAuditFields = {
  id: publicRuntimeIdSchema,
  connectionId: publicRuntimeIdSchema,
  actionIntentId: publicRuntimeIdSchema.nullable(),
  decisionId: publicRuntimeIdSchema.nullable(),
  provider: z.string().min(1).max(128),
  operation: z.string().min(1).max(128).nullable(),
  digest: z.string().min(1).max(256).nullable(),
  outcome: z.string().min(1).max(128).nullable(),
  display: auditDisplaySchema.nullable(),
  occurredAt: timestampSchema,
}

/**
 * Zod schema for an audit event as an operator sees it, with Environment,
 * subject reference and failure class.
 */
export const operatorConnectorAuditEventSchema = z.strictObject({
  ...sharedAuditFields,
  type: connectorAuditFactTypeSchema,
  environmentId: publicRuntimeIdSchema,
  subjectReference: publicRuntimeIdSchema.nullable(),
  failureClass: z.string().min(1).max(128).nullable(),
})

/**
 * Zod schema for an audit event as an end user sees it, limited to their own
 * activity.
 */
export const endUserConnectorAuditEventSchema = z.strictObject({
  ...sharedAuditFields,
  type: endUserConnectorAuditFactTypeSchema,
})

/**
 * Zod schema for listing audit events across a workspace: pagination plus an
 * optional Environment filter.
 */
export const workspaceConnectorAuditQuerySchema = paginationQuerySchema.extend({
  environmentId: z.uuid().optional(),
})

/** One Connection or Action Intent audit event as an operator sees it. */
export type OperatorConnectorAuditEvent = z.infer<
  typeof operatorConnectorAuditEventSchema
>
/**
 * One Connection or Action Intent audit event as the affected end user sees
 * it.
 */
export type EndUserConnectorAuditEvent = z.infer<
  typeof endUserConnectorAuditEventSchema
>
/**
 * Query for listing workspace audit events, optionally narrowed to one
 * Environment.
 */
export type WorkspaceConnectorAuditQuery = z.infer<
  typeof workspaceConnectorAuditQuerySchema
>
