import { z } from "zod"

/**
 * Any value that survives JSON serialisation: string, finite number, boolean,
 * null, array or string-keyed object of the same.
 */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

/**
 * Zod schema that accepts only `JsonValue`; rejects `undefined`, `NaN` and
 * infinities.
 */
export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ])
)
