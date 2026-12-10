import { z } from "zod"
import { paginationQuerySchema } from "../shared/pagination"
import { timestampSchema } from "../shared/timestamp"
import { publicRuntimeIdSchema } from "./conversation"

/**
 * Zod schema for a pending Action Intent: a side effect an Execution proposed
 * on a Connection that still waits for approval.
 */
export const pendingActionIntentSchema = z.strictObject({
  id: publicRuntimeIdSchema,
  executionId: publicRuntimeIdSchema,
  connectionId: publicRuntimeIdSchema,
  operation: z.string().min(1).max(200),
  display: z.strictObject({
    title: z.string().min(1).max(200),
    description: z.string().optional(),
    details: z.record(z.string(), z.string()).optional(),
  }),
  approvalRequest: z.strictObject({
    id: publicRuntimeIdSchema,
    expiresAt: timestampSchema,
  }),
  createdAt: timestampSchema,
})

/**
 * Zod schema for listing pending Action Intents; accepts the standard
 * pagination query.
 */
export const listPendingActionIntentsQuerySchema = paginationQuerySchema

/**
 * A proposed side effect, such as a write through a Connection, held until its
 * Approval Request is decided.
 */
export type PendingActionIntent = z.infer<typeof pendingActionIntentSchema>
/** Pagination query for listing pending Action Intents. */
export type ListPendingActionIntentsQuery = z.infer<
  typeof listPendingActionIntentsQuerySchema
>
