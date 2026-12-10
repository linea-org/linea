import { z } from "zod"
import { timestampSchema } from "../shared/timestamp"
import { paginationQuerySchema } from "../shared/pagination"
import { publicRuntimeIdSchema } from "./conversation"

function utf8ByteLength(value: string): number {
  let length = 0
  for (let index = 0; index < value.length; index += 1) {
    const point = value.codePointAt(index)
    if (point === undefined) throw new Error("Invalid string index")
    if (point <= 0x7f) length += 1
    else if (point <= 0x7ff) length += 2
    else if (point <= 0xffff) length += 3
    else {
      length += 4
      index += 1
    }
  }
  return length
}

/**
 * Zod schema for the decision that resolved an Approval Request: outcome,
 * whether a human or a timeout decided it, an optional comment and the time.
 */
export const approvalDecisionSchema = z.strictObject({
  id: publicRuntimeIdSchema,
  outcome: z.enum(["approved", "rejected"]),
  reason: z.enum(["human", "timeout"]),
  comment: z.string().nullable(),
  decidedAt: timestampSchema,
})

/**
 * Zod schema for an Approval Request, a pause in an Execution that waits for a
 * person to approve or reject. Includes what to show the approver and, once
 * resolved, the decision.
 */
export const approvalRequestSchema = z.strictObject({
  id: publicRuntimeIdSchema,
  executionId: publicRuntimeIdSchema,
  conversationId: publicRuntimeIdSchema.nullable(),
  status: z.enum(["pending", "decided", "cancelled"]),
  version: z.number().int().positive(),
  display: z.strictObject({
    title: z.string().min(1).max(200),
    description: z.string().optional(),
    details: z.record(z.string(), z.string()).optional(),
  }),
  requestedAt: timestampSchema,
  expiresAt: timestampSchema.nullable(),
  cancelledAt: timestampSchema.nullable(),
  decision: approvalDecisionSchema.nullable(),
})

/**
 * Zod schema for listing Approval Requests. Only `pending` requests can be
 * listed; optionally filter by Conversation.
 */
export const listApprovalRequestsQuerySchema = paginationQuerySchema.extend({
  status: z.literal("pending").default("pending"),
  conversationId: publicRuntimeIdSchema.optional(),
})

/**
 * Zod schema for approving or rejecting an Approval Request, with an optional
 * comment of up to 2 KiB.
 */
export const decideApprovalRequestSchema = z.strictObject({
  decision: z.enum(["approved", "rejected"]),
  comment: z
    .string()
    .refine((value) => utf8ByteLength(value) <= 2048)
    .optional(),
})

/**
 * The recorded outcome of an Approval Request: `approved` or `rejected`,
 * decided by a `human` or by `timeout`.
 */
export type ApprovalDecision = z.infer<typeof approvalDecisionSchema>
/**
 * A pause in an Execution awaiting a person's approval. Check `status` and
 * render `display` to the approver.
 */
export type ApprovalRequest = z.infer<typeof approvalRequestSchema>
/**
 * Query for listing pending Approval Requests, optionally scoped to one
 * Conversation, with pagination.
 */
export type ListApprovalRequestsQuery = z.infer<
  typeof listApprovalRequestsQuerySchema
>
/**
 * Body for deciding an Approval Request: `decision` is `approved` or
 * `rejected`, plus an optional `comment`.
 */
export type DecideApprovalRequest = z.infer<typeof decideApprovalRequestSchema>
