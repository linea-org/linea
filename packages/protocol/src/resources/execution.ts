import { z } from "zod"
import { jsonValueSchema } from "../shared/json-value"
import type { JsonValue } from "../shared/json-value"
import { timestampSchema } from "../shared/timestamp"
import { publicRuntimeIdSchema } from "./conversation"

/** Largest serialised size accepted for an Execution input, 64 KiB. */
export const executionInputLimitBytes = 64 * 1024
const executionInputDepth = 16
const executionInputNodes = 2048
const executionInputCollectionSize = 256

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

function isUnknownRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false
  }
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function isBoundedExecutionInput(
  value: unknown
): value is Record<string, JsonValue> {
  if (!isUnknownRecord(value)) return false
  const rootEntries = Object.entries(value)
  if (rootEntries.length > executionInputCollectionSize) return false
  const pending = rootEntries.map(([, item]) => ({ item, depth: 1 }))
  let nodes = 0
  while (pending.length > 0) {
    const current = pending.pop()
    if (!current) throw new Error("Execution input traversal lost an item")
    nodes += 1
    if (nodes > executionInputNodes) return false
    if (current.depth > executionInputDepth) return false
    if (
      current.item === null ||
      typeof current.item === "boolean" ||
      typeof current.item === "string"
    ) {
      continue
    }
    if (typeof current.item === "number") {
      if (!Number.isFinite(current.item)) return false
      continue
    }
    if (Array.isArray(current.item)) {
      if (current.item.length > executionInputCollectionSize) return false
      for (const item of current.item) {
        pending.push({ item, depth: current.depth + 1 })
      }
      continue
    }
    if (!isUnknownRecord(current.item)) return false
    const entries = Object.entries(current.item)
    if (entries.length > executionInputCollectionSize) return false
    for (const [, item] of entries) {
      pending.push({ item, depth: current.depth + 1 })
    }
  }
  return utf8ByteLength(JSON.stringify(value)) <= executionInputLimitBytes
}

/**
 * Zod schema for Execution input: a JSON object within the size, depth, node-
 * count and collection limits.
 */
export const executionInputSchema = z.custom<Record<string, JsonValue>>(
  isBoundedExecutionInput,
  { message: "Execution input exceeds public limits" }
)

/**
 * Zod enum of Execution states: queued, running, paused, succeeded, failed,
 * cancelled.
 */
export const executionStatusSchema = z.enum([
  "queued",
  "running",
  "paused",
  "succeeded",
  "failed",
  "cancelled",
])

// The titles let the check for breaking changes compare the members of a union.
/**
 * Zod schema for starting an Execution with an Environment key. Names a
 * Workflow (or an agent) and the External Subject it runs for.
 */
export const startEnvironmentExecutionSchema = z.union([
  z
    .strictObject({
      workflowId: publicRuntimeIdSchema,
      externalSubjectId: publicRuntimeIdSchema,
      conversationId: publicRuntimeIdSchema.optional(),
      input: executionInputSchema,
    })
    .meta({ title: "Start of a Workflow" }),
  z
    .strictObject({
      agentId: publicRuntimeIdSchema,
      externalSubjectId: publicRuntimeIdSchema,
      input: executionInputSchema,
    })
    .meta({ title: "Start of an Agent" }),
])

/**
 * Zod schema for starting an Execution as the signed-in end user: Workflow,
 * optional Conversation and input.
 */
export const startEndUserExecutionSchema = z.strictObject({
  workflowId: publicRuntimeIdSchema,
  conversationId: publicRuntimeIdSchema.optional(),
  input: executionInputSchema,
})

const executionFields = {
  id: publicRuntimeIdSchema,
  environmentId: publicRuntimeIdSchema,
  externalSubjectId: publicRuntimeIdSchema,
  conversationId: publicRuntimeIdSchema.nullable(),
  status: executionStatusSchema,
  output: jsonValueSchema.nullable(),
  error: z
    .strictObject({ code: z.string().min(1), message: z.string().min(1) })
    .nullable(),
  createdAt: timestampSchema,
  startedAt: timestampSchema.nullable(),
  completedAt: timestampSchema.nullable(),
}

/** Zod schema for an Execution as the public runtime API returns it. */
export const executionSchema = z.union([
  z
    .strictObject({
      ...executionFields,
      workflowId: publicRuntimeIdSchema,
    })
    .meta({ title: "Workflow run" }),
  z
    .strictObject({
      ...executionFields,
      workflowId: z.null(),
      agentId: publicRuntimeIdSchema,
    })
    .meta({ title: "Agent run" }),
])

/**
 * Body for starting an Execution from a backend: which Workflow, for which
 * External Subject, with what input.
 */
export type StartEnvironmentExecution = z.infer<
  typeof startEnvironmentExecutionSchema
>
/**
 * Body for starting an Execution from the signed-in end user's session:
 * `workflowId`, optional `conversationId` and `input`.
 */
export type StartEndUserExecution = z.infer<typeof startEndUserExecutionSchema>
/**
 * One run of a Workflow, as the public runtime API reports it. Poll or wait
 * until `status` is `succeeded`, `failed` or `cancelled`.
 */
export type Execution = z.infer<typeof executionSchema>
