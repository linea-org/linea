import { z } from "zod"
import { paginationQuerySchema } from "../shared/pagination"
import { timestampSchema } from "../shared/timestamp"
import { publicRuntimeIdSchema } from "./conversation"

/** Validates a {@link PendingActionIntent}. */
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

/** Validates a {@link ListPendingActionIntentsQuery}. */
export const listPendingActionIntentsQuerySchema = paginationQuerySchema

/**
 * A side effect an Execution proposed, such as a write through a Connection,
 * held until its Approval Request is decided.
 */
export type PendingActionIntent = z.infer<typeof pendingActionIntentSchema>
/** Pagination parameters for listing pending Action Intents. */
export type ListPendingActionIntentsQuery = z.infer<
  typeof listPendingActionIntentsQuerySchema
>
