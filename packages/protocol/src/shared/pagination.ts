import { z } from "zod"
import { cursorSchema, type Cursor } from "./cursor"

/**
 * Zod schema for a page size: an integer from 1 to 100, coerced from a query
 * string.
 */
export const paginationLimitSchema = z.coerce.number().int().min(1).max(100)

/** Zod schema for list query parameters, `cursor` and `limit` (default 20). */
export const paginationQuerySchema = z.strictObject({
  cursor: z.preprocess(
    (value) => (value === "" ? undefined : value),
    cursorSchema.optional()
  ),
  limit: paginationLimitSchema.default(20),
})

/**
 * Builds the Zod schema of a cursor-paginated response, `{ data: Item[],
 * nextCursor }`, for a given item schema.
 */
export function paginatedResponseSchema<TItemSchema extends z.ZodType>(
  itemSchema: TItemSchema
) {
  return z.strictObject({
    data: z.array(itemSchema),
    nextCursor: cursorSchema.nullable(),
  })
}

/**
 * Query parameters shared by every list endpoint: an optional `cursor` and a
 * `limit` of 1 to 100.
 */
export type PaginationQuery = z.infer<typeof paginationQuerySchema>
/**
 * One page of results. `nextCursor` is `null` on the last page; otherwise pass
 * it as `cursor` to fetch the next one.
 */
export type PaginatedResponse<TItem> = {
  data: TItem[]
  nextCursor: Cursor | null
}
