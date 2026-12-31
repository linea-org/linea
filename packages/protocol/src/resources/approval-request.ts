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
 * Validates who decided: `end_user`, `reviewer`, `policy` (a standing grant or
 * rule) or `system`, a list that is closed on purpose. Treat an absent value as
 * `end_user`, or as `system` when `reason` is `timeout`.
 */
export const approvalDecidedBySchema = z.enum([
  "end_user",
  "reviewer",
  "policy",
  "system",
])

/**
 * Validates the fields naming who decided. `policyGrantId` and `policyVersion`
 * only accompany `decidedBy: "policy"`.
 */
export const approvalDeciderFields = {
  decidedBy: approvalDecidedBySchema.optional(),
  policyGrantId: z.string().min(1).max(128).optional(),
  policyVersion: z.string().min(1).max(128).optional(),
}

/**
 * Validates an {@link ApprovalDecision}; `decidedBy` tells a person from a
 * policy.
 */
export const approvalDecisionSchema = z.strictObject({
  id: publicRuntimeIdSchema,
  outcome: z.enum(["approved", "rejected"]),
  reason: z.enum(["human", "timeout"]),
  ...approvalDeciderFields,
  comment: z.string().nullable(),
  decidedAt: timestampSchema,
})

/** Validates an {@link ApprovalRequest}. */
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

/** Validates a {@link ListApprovalRequestsQuery}. */
export const listApprovalRequestsQuerySchema = paginationQuerySchema.extend({
  status: z.literal("pending").default("pending"),
  conversationId: publicRuntimeIdSchema.optional(),
})

/** Validates a {@link DecideApprovalRequest}. */
export const decideApprovalRequestSchema = z.strictObject({
  decision: z.enum(["approved", "rejected"]),
  comment: z
    .string()
    .refine((value) => utf8ByteLength(value) <= 2048)
    .optional(),
})

/** Who or what decided; see {@link approvalDecidedBySchema}. */
export type ApprovalDecidedBy = z.infer<typeof approvalDecidedBySchema>
/**
 * How an Approval Request was resolved; `decidedBy` says who or what did it.
 */
export type ApprovalDecision = z.infer<typeof approvalDecisionSchema>
/**
 * A pause in an Execution until a person approves or rejects. Render `display`
 * to the approver.
 */
export type ApprovalRequest = z.infer<typeof approvalRequestSchema>
/** Filters for listing Approval Requests; only `pending` can be listed. */
export type ListApprovalRequestsQuery = z.infer<
  typeof listApprovalRequestsQuerySchema
>
/**
 * The `decision` (`approved` or `rejected`) and an optional `comment` of up to
 * 2 KiB. A decision cannot be changed.
 */
export type DecideApprovalRequest = z.infer<typeof decideApprovalRequestSchema>
