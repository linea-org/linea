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
 * Validates who or what made an Approval Request decision: `end_user` for the
 * End User it was shown to, `reviewer` for an assigned reviewer, `policy` for a
 * standing grant or rule, `system` for the timeout.
 *
 * This list is complete on purpose: a client that knows these four values keeps
 * working when a server starts sending `policy`. Treat an absent value as
 * `end_user`, or as `system` when `reason` is `timeout`.
 */
export const approvalDecidedBySchema = z.enum([
  "end_user",
  "reviewer",
  "policy",
  "system",
])

/**
 * Validates the fields that say who or what decided: `decidedBy`, and for a
 * `policy` decision the `policyGrantId` and `policyVersion` that decided it.
 * All are optional, and absent unless set; `policyGrantId` and `policyVersion`
 * only ever accompany `decidedBy: "policy"`.
 */
export const approvalDeciderFields = {
  decidedBy: approvalDecidedBySchema.optional(),
  policyGrantId: z.string().min(1).max(128).optional(),
  policyVersion: z.string().min(1).max(128).optional(),
}

/**
 * Validates an {@link ApprovalDecision}.
 *
 * `reason` keeps its two values; read `decidedBy` to tell a person from a
 * policy. Both fields are optional.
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
 * How an Approval Request was resolved: `approved` or `rejected`, by a `human`
 * or by `timeout`, with the optional comment. `decidedBy` says who or what.
 */
export type ApprovalDecision = z.infer<typeof approvalDecisionSchema>
/**
 * A pause in an Execution until a person approves or rejects. Render `display`
 * to the approver; `decision` is null until it is decided.
 */
export type ApprovalRequest = z.infer<typeof approvalRequestSchema>
/**
 * Pagination plus an optional `conversationId` for listing Approval Requests.
 * Only `pending` can be listed.
 */
export type ListApprovalRequestsQuery = z.infer<
  typeof listApprovalRequestsQuerySchema
>
/**
 * The `decision` (`approved` or `rejected`) and an optional `comment` of up to
 * 2 KiB. A decision cannot be changed.
 */
export type DecideApprovalRequest = z.infer<typeof decideApprovalRequestSchema>
