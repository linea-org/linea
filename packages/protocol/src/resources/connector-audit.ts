import { z } from "zod"
import { paginationQuerySchema } from "../shared/pagination"
import { timestampSchema } from "../shared/timestamp"
import { publicRuntimeIdSchema } from "./conversation"

/**
 * Validates a fact type an operator can see: Connection lifecycle steps and
 * Action Intent steps.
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
 * Validates a fact type an end user can see, a subset of what an operator
 * sees.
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

/** Validates an {@link OperatorConnectorAuditEvent}. */
export const operatorConnectorAuditEventSchema = z.strictObject({
  ...sharedAuditFields,
  type: connectorAuditFactTypeSchema,
  environmentId: publicRuntimeIdSchema,
  subjectReference: publicRuntimeIdSchema.nullable(),
  failureClass: z.string().min(1).max(128).nullable(),
})

/** Validates an {@link EndUserConnectorAuditEvent}. */
export const endUserConnectorAuditEventSchema = z.strictObject({
  ...sharedAuditFields,
  type: endUserConnectorAuditFactTypeSchema,
})

/** Validates a {@link WorkspaceConnectorAuditQuery}. */
export const workspaceConnectorAuditQuerySchema = paginationQuerySchema.extend({
  environmentId: z.uuid().optional(),
})

/**
 * An audit event as an operator sees it: Environment, subject reference and
 * failure class included.
 */
export type OperatorConnectorAuditEvent = z.infer<
  typeof operatorConnectorAuditEventSchema
>
/**
 * An audit event as the affected end user sees it, limited to their own
 * activity.
 */
export type EndUserConnectorAuditEvent = z.infer<
  typeof endUserConnectorAuditEventSchema
>
/**
 * Pagination plus an optional Environment filter for listing workspace audit
 * events.
 */
export type WorkspaceConnectorAuditQuery = z.infer<
  typeof workspaceConnectorAuditQuerySchema
>
