import { z } from "zod"

/**
 * Zod enum of the environments a Signal can be measured in: production, dev,
 * draft.
 */
export const signalEnvironmentSchema = z.enum(["production", "dev", "draft"])
/**
 * Zod enum of automatic quality flags such as `retry_storm`, `cost_jump` or
 * `refusal`.
 */
export const flagTypeSchema = z.enum([
  "retry_storm",
  "branch_never_taken",
  "cost_jump",
  "excess_resumes",
  "tool_error",
  "empty_response",
  "refusal",
  "repeated_replay",
  "user_frustration",
  "hallucination_suspected",
  "repetition_loop",
  "inappropriate_refusal",
])
/** Zod enum of Signal states: open, resolved, regressed. */
export const signalStatusSchema = z.enum(["open", "resolved", "regressed"])

/**
 * Zod schema for a Signal, a recurring pattern of flags of one type grouped
 * under a key.
 */
export const signalSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  workflowId: z.string().nullable(),
  nodeId: z.string().nullable(),
  flagType: flagTypeSchema,
  signalKey: z.string(),
  resolvedAt: z.string().nullable(),
  regressedAt: z.string().nullable(),
  createdAt: z.string(),
})

/**
 * Zod schema for a Signal with its status, occurrence count and first and last
 * flag times.
 */
export const signalSummarySchema = signalSchema.extend({
  status: signalStatusSchema,
  occurrenceCount: z.number().int(),
  firstFlaggedAt: z.string(),
  lastFlaggedAt: z.string(),
})

/** Zod schema for one day's flag count in a Signal's trend. */
export const signalTrendPointSchema = z.object({
  day: z.string(),
  count: z.number().int(),
})

/**
 * Zod schema for a Flag, a single automatic quality finding on an Execution or
 * node.
 */
export const flagSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  workflowId: z.string().nullable(),
  executionId: z.string().nullable(),
  nodeId: z.string().nullable(),
  flagType: flagTypeSchema,
  detail: z.record(z.string(), z.unknown()).nullable(),
  dedupeKey: z.string(),
  signalId: z.string().nullable(),
  conversationFindingId: z.string().nullable(),
  externalSubjectId: z.string().nullable(),
  model: z.string().nullable(),
  provider: z.string().nullable(),
  createdAt: z.string(),
})

/**
 * Zod schema for how often a Signal occurs for one model, compared with the
 * baseline rate.
 */
export const signalDimensionSchema = z.object({
  model: z.string(),
  provider: z.string().nullable(),
  occurrences: z.number().int(),
  totalRuns: z.number().int(),
  rate: z.number(),
  baselineOccurrences: z.number().int(),
  baselineRuns: z.number().int(),
  baselineRate: z.number().nullable(),
  lift: z.number().nullable(),
  comparison: z.enum([
    "available",
    "only-model-observed",
    "no-baseline-occurrences",
  ]),
  sampleStatus: z.enum(["sufficient", "limited"]),
})

/** Zod schema for a Signal with its flags, trend and per-model breakdown. */
export const signalDetailSchema = signalSummarySchema.extend({
  flags: z.array(flagSchema),
  affectedExecutions: z.number().int(),
  trend: z.array(signalTrendPointSchema),
  dimensionsApplicable: z.boolean(),
  attributedRuns: z.number().int(),
  totalRuns: z.number().int(),
  dimensions: z.array(signalDimensionSchema),
  dimensionScope: z.object({
    environment: signalEnvironmentSchema,
    windowDays: z.number().int(),
  }),
})

/** Environment a Signal is measured in: `production`, `dev` or `draft`. */
export type SignalEnvironment = z.infer<typeof signalEnvironmentSchema>
/**
 * Kind of automatic quality finding, such as `"retry_storm"` or
 * `"hallucination_suspected"`.
 */
export type FlagType = z.infer<typeof flagTypeSchema>
/** State of a Signal: `open`, `resolved` or `regressed`. */
export type SignalStatus = z.infer<typeof signalStatusSchema>
/**
 * A recurring quality pattern, made of Flags of the same type, that a
 * workspace tracks until resolved.
 */
export type Signal = z.infer<typeof signalSchema>
/**
 * A Signal with its current status, occurrence count and first and last
 * flagged times.
 */
export type SignalSummary = z.infer<typeof signalSummarySchema>
/** Number of Flags on one day, for drawing a Signal's trend. */
export type SignalTrendPoint = z.infer<typeof signalTrendPointSchema>
/**
 * One automatic quality finding on an Execution, such as a retry storm or an
 * empty response.
 */
export type Flag = z.infer<typeof flagSchema>
/**
 * Occurrence rate of a Signal for one model and provider, with lift over the
 * baseline when a comparison is available.
 */
export type SignalDimension = z.infer<typeof signalDimensionSchema>
/** A Signal with its Flags, daily trend and per-model dimensions. */
export type SignalDetail = z.infer<typeof signalDetailSchema>
