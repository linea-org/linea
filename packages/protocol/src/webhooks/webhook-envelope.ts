import { z } from "zod"
import { eventTypeSchema } from "../events/event"
import { environmentIdSchema, eventIdSchema } from "../shared/identifier"
import { timestampSchema } from "../shared/timestamp"
import { publicRuntimeIdSchema } from "../resources/conversation"
import { approvalDeciderFields } from "../resources/approval-request"

const baseEnvelope = {
  id: eventIdSchema,
  version: z.literal(1),
  createdAt: timestampSchema,
  environmentId: environmentIdSchema,
}
const conversationId = publicRuntimeIdSchema.optional()
const executionDataSchema = z.strictObject({
  executionId: publicRuntimeIdSchema,
  status: z.enum(["succeeded", "failed"]),
  conversationId,
})
const cancelledExecutionDataSchema = executionDataSchema.extend({
  status: z.literal("cancelled"),
})
const approvalRequestDataSchema = z.strictObject({
  approvalRequestId: publicRuntimeIdSchema,
  executionId: publicRuntimeIdSchema,
  status: z.enum(["pending", "decided", "cancelled"]),
  conversationId,
})
const approvalCreatedDataSchema = approvalRequestDataSchema.extend({
  reviewUrl: z.url().optional(),
})
const approvalDecisionDataSchema = approvalRequestDataSchema.extend({
  decisionId: publicRuntimeIdSchema,
  outcome: z.enum(["approved", "rejected"]),
  reason: z.enum(["human", "timeout"]),
  ...approvalDeciderFields,
})
const actionIntentDataSchema = z.strictObject({
  actionIntentId: publicRuntimeIdSchema,
  executionId: publicRuntimeIdSchema,
})
const connectionDataSchema = z.strictObject({
  connectionId: publicRuntimeIdSchema,
})

/**
 * Validates a {@link WebhookEnvelope}; each event type has its own `data`
 * shape.
 */
export const webhookEnvelopeSchema = z.discriminatedUnion("type", [
  z
    .strictObject({
      ...baseEnvelope,
      type: z.literal("execution.completed"),
      data: executionDataSchema,
    })
    .meta({ title: "execution.completed" }),
  z
    .strictObject({
      ...baseEnvelope,
      type: z.literal("execution.failed"),
      data: executionDataSchema,
    })
    .meta({ title: "execution.failed" }),
  z
    .strictObject({
      ...baseEnvelope,
      type: z.literal("execution.cancelled"),
      data: cancelledExecutionDataSchema,
    })
    .meta({ title: "execution.cancelled" }),
  z
    .strictObject({
      ...baseEnvelope,
      type: z.literal("approval_request.created"),
      data: approvalCreatedDataSchema,
    })
    .meta({ title: "approval_request.created" }),
  z
    .strictObject({
      ...baseEnvelope,
      type: z.literal("approval_request.decided"),
      data: approvalDecisionDataSchema,
    })
    .meta({ title: "approval_request.decided" }),
  z
    .strictObject({
      ...baseEnvelope,
      type: z.literal("approval_request.cancelled"),
      data: approvalRequestDataSchema,
    })
    .meta({ title: "approval_request.cancelled" }),
  z
    .strictObject({
      ...baseEnvelope,
      type: z.literal("action_intent.executed"),
      data: actionIntentDataSchema,
    })
    .meta({ title: "action_intent.executed" }),
  z
    .strictObject({
      ...baseEnvelope,
      type: z.literal("action_intent.failed"),
      data: actionIntentDataSchema,
    })
    .meta({ title: "action_intent.failed" }),
  z
    .strictObject({
      ...baseEnvelope,
      type: z.literal("connection.revoked"),
      data: connectionDataSchema,
    })
    .meta({ title: "connection.revoked" }),
])

/**
 * Validates a delivery status: `pending`, `delivering`, `retrying`,
 * `succeeded` or `failed`.
 */
export const webhookDeliveryStatusSchema = z.enum([
  "pending",
  "delivering",
  "retrying",
  "succeeded",
  "failed",
])

/** Validates a {@link WebhookDelivery}. */
export const webhookDeliverySchema = z.strictObject({
  id: publicRuntimeIdSchema,
  webhookId: publicRuntimeIdSchema,
  eventId: eventIdSchema,
  eventType: eventTypeSchema,
  status: webhookDeliveryStatusSchema,
  url: z.url(),
  envelope: webhookEnvelopeSchema,
  attempts: z.number().int().nonnegative(),
  responseStatus: z.number().int().nullable(),
  responseBody: z.string().nullable(),
  lastError: z.string().nullable(),
  nextAttemptAt: timestampSchema.nullable(),
  deliveredAt: timestampSchema.nullable(),
  failedAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
})

/** Body of a webhook request. Check `type`, then read the typed `data`. */
export type WebhookEnvelope = z.infer<typeof webhookEnvelopeSchema>
/**
 * Record of delivering one event to a webhook endpoint, with the attempts made
 * and the last response.
 */
export type WebhookDelivery = z.infer<typeof webhookDeliverySchema>
