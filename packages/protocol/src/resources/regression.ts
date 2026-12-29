import { z } from "zod"
import { jsonValueSchema } from "../shared/json-value"

const regressionAssertionSchema = z.object({
  type: z.string(),
  config: z.record(z.string(), z.unknown()),
})

/** Validates a {@link RegressionCase}. */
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

/** Validates a {@link RegressionRun}. */
export const regressionRunSchema = z.object({
  id: z.string(),
  workflowId: z.string(),
  workflowVersionId: z.string(),
  trigger: z.enum(["publish", "manual"]),
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  passed: z.number().int(),
  /** Cases whose assertions ran and did not all pass. */
  failed: z.number().int(),
  /** Cases that could not be run or graded. */
  errored: z.number().int(),
  /** Cases that have no assertions, so nothing was checked. */
  noAssertions: z.number().int(),
  total: z.number().int(),
  costMicros: z.string(),
})

/** Validates a {@link RegressionAssertionResult}. */
export const regressionAssertionResultSchema = z.object({
  type: z.string(),
  status: z.enum(["passed", "failed", "errored"]),
  score: z.number(),
  /** Null if there is no reason to give, or unless the caller is a signed-in admin or owner. */
  detail: z.string().nullable(),
  /** The model that judged an `llm_judge` assertion. */
  judgeModel: z.string().nullable(),
  /** SHA-256, in hex, of the rubric an `llm_judge` assertion was judged against. */
  rubricHash: z.string().nullable(),
})

/** Validates a {@link RegressionResult}. */
export const regressionResultSchema = z.object({
  id: z.string(),
  runId: z.string(),
  caseId: z.string(),
  status: z.enum(["passed", "failed", "errored", "no_assertions"]),
  score: z.number().nullable(),
  /** One entry per assertion that was checked, in the case's order. */
  assertions: z.array(regressionAssertionResultSchema),
  /** Null unless the caller is a signed-in admin or owner. */
  output: jsonValueSchema.nullable(),
  costMicros: z.string(),
  createdAt: z.string(),
})

/** Validates a {@link RegressionRunDetail}. */
export const regressionRunDetailSchema = regressionRunSchema.extend({
  results: z.array(regressionResultSchema),
})

/** Validates a {@link CreateRegressionCaseFromStep}. */
export const createRegressionCaseFromStepSchema = z.object({
  stepId: z.string(),
})
/** Validates a {@link CreateRegressionCaseFromFlag}. */
export const createRegressionCaseFromFlagSchema = z.object({
  flagId: z.string(),
})
/** Validates a {@link ListRegressionCasesQuery}. */
export const listRegressionCasesQuerySchema = z.object({
  includeArchived: z.boolean().optional(),
})
/** Validates a {@link ListRegressionRunsQuery}. */
export const listRegressionRunsQuerySchema = z.object({
  limit: z.number().int().positive().max(100).optional(),
})
/** Validates a {@link TriggerRegressionRun}. */
export const triggerRegressionRunSchema = z.object({
  workflowVersionId: z.string().optional(),
})
/**
 * Validates the reply to a trigger, `{ queued: true }`. The run shows up in
 * the run list later.
 */
export const queuedRegressionRunSchema = z.object({ queued: z.literal(true) })

/**
 * A saved Workflow input with assertions, re-run to catch regressions. `input`
 * is null unless the caller is a signed-in admin or owner.
 */
export type RegressionCase = z.infer<typeof regressionCaseSchema>
/**
 * One run of the Regression Cases against a Workflow version. `passed`,
 * `failed`, `errored` and `noAssertions` add up to `total` once it completes.
 */
export type RegressionRun = z.infer<typeof regressionRunSchema>
/**
 * How one Regression Case went in a run: `passed`, `failed`, `errored` or
 * `no_assertions`, with a score. `output` is null unless the caller is a
 * signed-in admin or owner.
 */
export type RegressionResult = z.infer<typeof regressionResultSchema>
/**
 * What one assertion of a Regression Case decided, and for `llm_judge` which
 * model judged it against which rubric.
 */
export type RegressionAssertionResult = z.infer<
  typeof regressionAssertionResultSchema
>
/** A {@link RegressionRun} with the {@link RegressionResult} of every case. */
export type RegressionRunDetail = z.infer<typeof regressionRunDetailSchema>
/** Saves a step of an Execution, by `stepId`, as a Regression Case. */
export type CreateRegressionCaseFromStep = z.infer<
  typeof createRegressionCaseFromStepSchema
>
/** Saves a flagged Execution, by `flagId`, as a Regression Case. */
export type CreateRegressionCaseFromFlag = z.infer<
  typeof createRegressionCaseFromFlagSchema
>
/**
 * Filters for listing Regression Cases. Archived cases are left out unless
 * `includeArchived` is true.
 */
export type ListRegressionCasesQuery = z.infer<
  typeof listRegressionCasesQuerySchema
>
/**
 * Limits the Regression Runs returned; `limit` is at most 100 and there is no
 * cursor.
 */
export type ListRegressionRunsQuery = z.infer<
  typeof listRegressionRunsQuerySchema
>
/**
 * Queues a Regression Run. Leave out `workflowVersionId` to use the default
 * version.
 */
export type TriggerRegressionRun = z.infer<typeof triggerRegressionRunSchema>
