import { z } from "zod"

/**
 * Any value that survives a JSON round trip: string, finite number, boolean,
 * null, array or plain object of the same.
 */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

/** Validates a {@link JsonValue}; `undefined`, `NaN` and infinities fail. */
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
