import type { z } from "zod"

const summaries = new WeakMap<object, string>()

type SchemaDefinition = {
  type?: string
  shape?: Record<string, z.ZodType>
  element?: z.ZodType
  valueType?: z.ZodType
  innerType?: z.ZodType
}

function definition(schema: z.ZodType): SchemaDefinition {
  return schema._def
}

function fieldPath(schema: z.ZodType, path: PropertyKey[]): string {
  if (path.length === 0) return "response body"
  let current: z.ZodType | undefined = schema
  let result = ""
  for (const segment of path) {
    let def: SchemaDefinition | undefined = current && definition(current)
    while (
      def?.innerType &&
      (def.type === "optional" ||
        def.type === "nullable" ||
        def.type === "default" ||
        def.type === "nonoptional")
    ) {
      current = def.innerType
      def = definition(current)
    }
    if (
      def?.type === "object" &&
      typeof segment === "string" &&
      def.shape &&
      Object.hasOwn(def.shape, segment)
    ) {
      result += `${result ? "." : ""}${segment}`
      current = def.shape[segment]
    } else if (def?.type === "array" && typeof segment === "number") {
      result += "[i]"
      current = def.element
    } else {
      result +=
        typeof segment === "number" ? "[i]" : `${result ? "." : ""}<key>`
      current = def?.type === "record" ? def.valueType : undefined
    }
  }
  return result
}

/** Records a schema-verified path without copying response-derived text. */
export function recordIssueSummary(error: z.ZodError, schema: z.ZodType): void {
  const first = error.issues[0]
  if (!first) return
  try {
    summaries.set(error, fieldPath(schema, first.path))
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
