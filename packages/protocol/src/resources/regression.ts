import { z } from "zod"
import { jsonValueSchema } from "../shared/json-value"

const regressionAssertionSchema = z.object({
  type: z.string(),
  config: z.record(z.string(), z.unknown()),
})

/**
 * Zod schema for a Regression Case, a saved input and its assertions that a
 * Workflow is re-run against. `input` is null unless the caller is a signed-in
 * admin or owner.
 */
export const regressionCaseSchema = z.object({
  id: z.string(),
  workflowId: z.string(),
  caseType: z.enum(["node", "conversation"]),
  nodeId: z.string().nullable(),
  /** Null unless the caller is a signed-in admin or owner. */
  input: z.record(z.string(), z.unknown()).nullable(),
  assertions: z.array(regressionAssertionSchema),
  sourceStepId: z.string().nullable(),
  sourceSignalId: z.string().nullable(),
  sourceFindingId: z.string().nullable(),
  createdAt: z.string(),
  archivedAt: z.string().nullable(),
})

/**
 * Zod schema for one Regression Run of a Workflow version: when it ran, pass
 * and fail counts and its cost.
 */
export const regressionRunSchema = z.object({
  id: z.string(),
  workflowId: z.string(),
  workflowVersionId: z.string(),
  trigger: z.enum(["publish", "manual"]),
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  passed: z.number().int(),
  failed: z.number().int(),
  total: z.number().int(),
  costMicros: z.string(),
})

/**
 * Zod schema for the result of one Regression Case within a run: status, score
 * and cost. `output` is null unless the caller is a signed-in admin or owner.
 */
export const regressionResultSchema = z.object({
  id: z.string(),
  runId: z.string(),
  caseId: z.string(),
  status: z.enum(["passed", "failed", "errored"]),
  score: z.number().nullable(),
  /** Null unless the caller is a signed-in admin or owner. */
  output: jsonValueSchema.nullable(),
  costMicros: z.string(),
  createdAt: z.string(),
})

/** Zod schema for a Regression Run together with the result of each case. */
export const regressionRunDetailSchema = regressionRunSchema.extend({
  results: z.array(regressionResultSchema),
})

/**
 * Zod schema for saving an Execution step as a Regression Case, by `stepId`.
 */
export const createRegressionCaseFromStepSchema = z.object({
  stepId: z.string(),
})
/**
 * Zod schema for saving a flagged Execution as a Regression Case, by `flagId`.
 */
export const createRegressionCaseFromFlagSchema = z.object({
  flagId: z.string(),
})
/**
 * Zod schema for listing Regression Cases; archived cases are left out unless
 * `includeArchived` is true.
 */
export const listRegressionCasesQuerySchema = z.object({
  includeArchived: z.boolean().optional(),
})
/**
 * Zod schema for listing Regression Runs, with an optional `limit` of up to
 * 100.
 */
export const listRegressionRunsQuerySchema = z.object({
  limit: z.number().int().positive().max(100).optional(),
})
/**
 * Zod schema for starting a Regression Run, optionally against a specific
 * Workflow version.
 */
export const triggerRegressionRunSchema = z.object({
  workflowVersionId: z.string().optional(),
})
/**
 * Zod schema for the response to triggering a run, `{ queued: true }`; the run
 * itself appears later in the run list.
 */
export const queuedRegressionRunSchema = z.object({ queued: z.literal(true) })

/**
 * A saved input and assertions a Workflow is re-run against to catch
 * regressions. Created from a step or a flag.
 */
export type RegressionCase = z.infer<typeof regressionCaseSchema>
/**
 * One batch run of the Regression Cases against a Workflow version, with pass,
 * fail and total counts.
 */
export type RegressionRun = z.infer<typeof regressionRunSchema>
/**
 * Outcome of one Regression Case in a run: `passed`, `failed` or `errored`,
 * with a score.
 */
export type RegressionResult = z.infer<typeof regressionResultSchema>
/** A Regression Run plus the result of every case in it. */
export type RegressionRunDetail = z.infer<typeof regressionRunDetailSchema>
/** Body for creating a Regression Case from an Execution step. */
export type CreateRegressionCaseFromStep = z.infer<
  typeof createRegressionCaseFromStepSchema
>
/** Body for creating a Regression Case from a flagged Execution. */
export type CreateRegressionCaseFromFlag = z.infer<
  typeof createRegressionCaseFromFlagSchema
>
/**
 * Query for listing Regression Cases; set `includeArchived` to include
 * archived ones.
 */
export type ListRegressionCasesQuery = z.infer<
  typeof listRegressionCasesQuerySchema
>
/** Query for listing Regression Runs; `limit` caps the count at 100. */
export type ListRegressionRunsQuery = z.infer<
  typeof listRegressionRunsQuerySchema
>
/**
 * Body for triggering a Regression Run; omit `workflowVersionId` to use the
 * default version.
 */
export type TriggerRegressionRun = z.infer<typeof triggerRegressionRunSchema>
