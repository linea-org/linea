import { z } from "zod"
import { executionErrorCodes } from "../errors/execution-error-code"
import { jsonValueSchema } from "../shared/json-value"
import type { JsonValue } from "../shared/json-value"
import { timestampSchema } from "../shared/timestamp"
import {
  approvalDecisionSchema,
  approvalRequestSchema,
} from "./approval-request"
import { publicRuntimeIdSchema } from "./conversation"

/** Largest serialised Execution input: 64 KiB. */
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
 * Validates Execution input: a JSON object within the size, depth, node and
 * collection limits.
 */
export const executionInputSchema = z.custom<Record<string, JsonValue>>(
  isBoundedExecutionInput,
  { message: "Execution input exceeds public limits" }
)

/**
 * Validates an Execution state: `queued`, `running`, `paused`, `succeeded`,
 * `failed` or `cancelled`.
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
/** Validates a {@link StartEnvironmentExecution}. */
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

/** Validates a {@link StartEndUserExecution}. */
export const startEndUserExecutionSchema = z.strictObject({
  workflowId: publicRuntimeIdSchema,
  conversationId: publicRuntimeIdSchema.optional(),
  input: executionInputSchema,
})

// A string, not an enum: an installed SDK would refuse a code added after it shipped.
const executionErrorSchema = z.strictObject({
  code: z
    .string()
    .min(1)
    .meta({
      description: "A later release can add codes.",
      "x-linea-known-values": [...executionErrorCodes],
    }),
  message: z.string().min(1),
  failedStep: z
    .strictObject({ id: z.string().min(1), type: z.string().min(1) })
    .optional(),
})

// Strings for the same reason as `error.code`.
function laterValuesAllowed(known: readonly string[]) {
  return z
    .string()
    .min(1)
    .meta({
      description: "A later release can add values.",
      "x-linea-known-values": [...known],
    })
}

const executionApprovalSchema = z.strictObject({
  id: publicRuntimeIdSchema,
  status: laterValuesAllowed(approvalRequestSchema.shape.status.options),
  outcome: laterValuesAllowed(
    approvalDecisionSchema.shape.outcome.options
  ).nullable(),
  reason: laterValuesAllowed(
    approvalDecisionSchema.shape.reason.options
  ).nullable(),
  requestedAt: timestampSchema,
  decidedAt: timestampSchema.nullable(),
  expiresAt: timestampSchema.nullable().optional(),
  reviewUrl: z.url().optional(),
})

const executionFields = {
  id: publicRuntimeIdSchema,
  environmentId: publicRuntimeIdSchema,
  externalSubjectId: publicRuntimeIdSchema,
  conversationId: publicRuntimeIdSchema.nullable(),
  status: executionStatusSchema,
  output: jsonValueSchema.nullable(),
  error: executionErrorSchema.nullable(),
  approval: executionApprovalSchema.nullable().optional(),
  createdAt: timestampSchema,
  startedAt: timestampSchema.nullable(),
  completedAt: timestampSchema.nullable(),
}

/** Validates an {@link Execution}. */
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
 * Starts an Execution from your backend: which Workflow, for which External
 * Subject, with what input.
 */
export type StartEnvironmentExecution = z.infer<
  typeof startEnvironmentExecutionSchema
>
/**
 * Starts an Execution as the signed-in end user: `workflowId`, an optional
 * `conversationId` and the `input`.
 */
export type StartEndUserExecution = z.infer<typeof startEndUserExecutionSchema>
/**
 * One run of a Workflow or an Agent. Poll it until `status` is `succeeded`,
 * `failed` or `cancelled`; `paused` means it is waiting.
 *
 * A failed run's `error.code` is an `ExecutionErrorCode`, and
 * `error.failedStep` names the step that failed. `approval` is the pending
 * Approval Request, or else the newest one, with its outcome. A rejection does
 * not always fail the run, so read `approval.outcome` too. An Environment key
 * gets `failedStep` and `approval`; an End User does not.
 *
 * `approval.status`, `outcome` and `reason` are strings, as a later release can
 * add values. Match the ones you handle and treat any other as not approved.
 *
 * While a pending request can be decided in Linea, `approval.reviewUrl` links
 * to the page where it is: for a workspace member, or, once the Environment
 * allows Linea's web address, for whoever decides a connector write. Treat the
 * URL as opaque. `approval.expiresAt` is when the request expires, or `null`
 * if it never does.
 */
export type Execution = z.infer<typeof executionSchema>
