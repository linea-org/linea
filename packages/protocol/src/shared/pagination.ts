import { z } from "zod"
import { cursorSchema, type Cursor } from "./cursor"

/**
 * Validates a page size from 1 to 100, also when it arrives as a query string.
 */
export const paginationLimitSchema = z.coerce.number().int().min(1).max(100)

/** Validates a {@link PaginationQuery}. */
export const paginationQuerySchema = z.strictObject({
  cursor: z.preprocess(
    (value) => (value === "" ? undefined : value),
    cursorSchema.optional()
  ),
  limit: paginationLimitSchema.default(20),
})

/** Builds the schema of a {@link PaginatedResponse} for a given item schema. */
export function paginatedResponseSchema<TItemSchema extends z.ZodType>(
  itemSchema: TItemSchema
) {
  return z.strictObject({
    data: z.array(itemSchema),
    nextCursor: cursorSchema.nullable(),
  })
}

/**
 * The `cursor` and `limit` parameters of every list call. `limit` is 1 to 100
 * and defaults to 20.
 */
export type PaginationQuery = z.infer<typeof paginationQuerySchema>
/**
 * One page of a list. Pass `nextCursor` as `cursor` to get the next page; it
 * is `null` on the last.
 */
export type PaginatedResponse<TItem> = {
  data: TItem[]
  nextCursor: Cursor | null
}
