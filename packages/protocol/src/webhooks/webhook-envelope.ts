import { z } from "zod"
import { eventTypeSchema } from "../events/event"
import { environmentIdSchema, eventIdSchema } from "../shared/identifier"
import { timestampSchema } from "../shared/timestamp"
import { publicRuntimeIdSchema } from "../resources/conversation"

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
const approvalRequestDataSchema = z.strictObject({
  approvalRequestId: publicRuntimeIdSchema,
  executionId: publicRuntimeIdSchema,
  status: z.enum(["pending", "decided", "cancelled"]),
  conversationId,
})
const approvalDecisionDataSchema = approvalRequestDataSchema.extend({
  decisionId: publicRuntimeIdSchema,
  outcome: z.enum(["approved", "rejected"]),
  reason: z.enum(["human", "timeout"]),
})
const actionIntentDataSchema = z.strictObject({
  actionIntentId: publicRuntimeIdSchema,
  executionId: publicRuntimeIdSchema,
})
const connectionDataSchema = z.strictObject({
  connectionId: publicRuntimeIdSchema,
})

/**
 * Zod discriminated union, keyed on `type`, for the JSON body Linea POSTs to a
 * webhook endpoint. Each member fixes the shape of `data` for one event type.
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
      type: z.literal("approval_request.created"),
      data: approvalRequestDataSchema,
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
 * Zod enum of delivery states: `pending`, `delivering`, `retrying`,
 * `succeeded` and `failed`.
 */
export const webhookDeliveryStatusSchema = z.enum([
  "pending",
  "delivering",
  "retrying",
  "succeeded",
  "failed",
])

/**
 * Zod schema for one webhook delivery record: the envelope sent, attempt
 * count, last response, and retry timing.
 */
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

/**
 * Body of a webhook request. Narrow on `type` to read the typed `data`
 * payload.
 */
export type WebhookEnvelope = z.infer<typeof webhookEnvelopeSchema>
/**
 * Record of an attempt to deliver one event to a webhook endpoint, including
 * the last HTTP status and error.
 */
export type WebhookDelivery = z.infer<typeof webhookDeliverySchema>
