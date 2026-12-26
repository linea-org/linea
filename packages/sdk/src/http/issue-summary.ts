import type { z } from "zod"

const summaries = new WeakMap<object, string>()

type SchemaDefinition = {
  type?: string
  shape?: Record<string, z.ZodType>
  element?: z.ZodType
  valueType?: z.ZodType
  innerType?: z.ZodType
  options?: z.ZodType[]
}

function definition(schema: z.ZodType): SchemaDefinition {
  return schema._def
}

function unwrap(schema: z.ZodType): z.ZodType {
  const def = definition(schema)
  return def.innerType &&
    (def.type === "optional" ||
      def.type === "nullable" ||
      def.type === "default" ||
      def.type === "nonoptional")
    ? unwrap(def.innerType)
    : schema
}

function property(schema: z.ZodType, name: string): z.ZodType | undefined {
  const def = definition(unwrap(schema))
  if (def.type === "object") {
    return def.shape && Object.hasOwn(def.shape, name)
      ? def.shape[name]
      : undefined
  }
  return def.options?.map((option) => property(option, name)).find(Boolean)
}

function issuePath(
  schema: z.ZodType,
  issue: z.core.$ZodIssue,
  prefix: string
): string {
  let current: z.ZodType | undefined = schema
  let result = prefix
  for (const segment of issue.path) {
    const def: SchemaDefinition | undefined =
      current && definition(unwrap(current))
    const field: z.ZodType | undefined =
      current && typeof segment === "string"
        ? property(current, segment)
        : undefined
    if (field) {
      result += `${result ? "." : ""}${String(segment)}`
      current = field
    } else if (def?.type === "array" && typeof segment === "number") {
      result += "[i]"
      current = def.element
    } else {
      result +=
        typeof segment === "number" ? "[i]" : `${result ? "." : ""}<key>`
      current = def?.type === "record" ? def.valueType : undefined
    }
  }
  if (issue.code !== "invalid_union" || !current) return result
  // A union reports each member's failures; the one with the fewest bad or unknown fields is closest.
  const options = definition(unwrap(current)).options
  const [closest] = issue.errors
    .flatMap((issues, index) => {
      const option = options?.[index]
      // An unknown field counts against a member but is never the failure named.
      const first = issues.find((i) => i.code !== "unrecognized_keys")
      const count = issues.reduce(
        (total, i) =>
          total + (i.code === "unrecognized_keys" ? i.keys.length : 1),
        0
      )
      return option && first ? [{ option, first, count }] : []
    })
    .sort((left, right) => left.count - right.count)
  return closest ? issuePath(closest.option, closest.first, result) : result
}

/** Records a schema-verified path without copying response-derived text. */
export function recordIssueSummary(error: z.ZodError, schema: z.ZodType): void {
  const first = error.issues[0]
  if (!first) return
  try {
    summaries.set(error, issuePath(schema, first, "") || "response body")
  } catch {
    return
  }
}

/** Adds a previously verified field path, if one is available. */
export function withIssueSummary(message: string, cause: unknown): string {
  if (typeof cause !== "object" || cause === null) return message
  const summary = summaries.get(cause)
  return summary ? `${message} (${summary})` : message
}
