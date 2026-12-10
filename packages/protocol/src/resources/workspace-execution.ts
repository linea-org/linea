import { z } from "zod"

/**
 * Zod enum of workspace Execution states: queued, running, paused, succeeded,
 * failed, cancelled.
 */
export const workspaceExecutionStatusSchema = z.enum([
  "queued",
  "running",
  "paused",
  "succeeded",
  "failed",
  "cancelled",
])
/**
 * Zod enum for where an Execution record came from: `native` runs or
 * `ingested` traces.
 */
export const workspaceExecutionOriginSchema = z.enum(["native", "ingested"])
/** Zod enum for what started an Execution: manual, schedule, webhook or api. */
export const workspaceExecutionTriggerSchema = z.enum([
  "manual",
  "schedule",
  "webhook",
  "api",
])
/**
 * Zod enum of the environments an Execution can run in: draft, dev or
 * production.
 */
export const workspaceExecutionEnvironmentSchema = z.enum([
  "draft",
  "dev",
  "production",
])

/**
 * Zod schema for the full workspace view of an Execution, including cost,
 * token counts and error.
 */
export const workspaceExecutionSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  workflowId: z.string().nullable(),
  agentId: z.string().nullable().optional(),
  workflowVersionId: z.string().nullable(),
  environmentId: z.string().nullable(),
  workflowContractRevisionId: z.string().nullable(),
  status: workspaceExecutionStatusSchema,
  origin: workspaceExecutionOriginSchema,
  trigger: workspaceExecutionTriggerSchema,
  triggerPayload: z.record(z.string(), z.unknown()).nullable(),
  environment: workspaceExecutionEnvironmentSchema,
  triggeredByUserId: z.string().nullable(),
  externalSubjectId: z.string().nullable(),
  leasedBy: z.string().nullable(),
  leaseExpiresAt: z.string().nullable(),
  enqueueAttempts: z.number().int(),
  error: z
    .object({ message: z.string(), stepId: z.string().optional() })
    .nullable(),
  costMicros: z.string(),
  costUnpriced: z.boolean().nullable(),
  tokensInput: z.number().int(),
  tokensOutput: z.number().int(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
})

/**
 * Zod schema for an Execution that also carries its Workflow's name and slug,
 * as list rows do.
 */
export const workspaceExecutionWithWorkflowSchema =
  workspaceExecutionSchema.extend({
    workflowName: z.string(),
    workflowSlug: z.string(),
  })

/**
 * Zod schema for one step (span) in an Execution trace, with input, output,
 * cost and retry attempt.
 */
export const workspaceExecutionStepSchema = z.object({
  id: z.string(),
  executionId: z.string(),
  workspaceId: z.string(),
  traceId: z.string(),
  spanId: z.string(),
  parentSpanId: z.string().nullable(),
  name: z.string(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  status: z.enum(["running", "succeeded", "failed", "skipped"]),
  attributes: z.record(z.string(), z.unknown()).nullable(),
  nodeId: z.string(),
  sequence: z.number().int(),
  attempt: z.number().int(),
  input: z.record(z.string(), z.unknown()).nullable(),
  output: z.record(z.string(), z.unknown()).nullable(),
  error: z
    .object({ message: z.string(), stack: z.string().optional() })
    .nullable(),
  idempotencyKey: z.string().nullable(),
  costMicros: z.string(),
  tokensInput: z.number().int(),
  tokensOutput: z.number().int(),
  model: z.string().nullable(),
  provider: z.string().nullable(),
  replayedFromStepId: z.string().nullable(),
  createdAt: z.string(),
  isSystemEvent: z.boolean(),
})

const waitingNodeSchema = z.object({ nodeId: z.string(), type: z.string() })

/** An Agent run a workflow's agent node started, linked to the Execution that holds its own trace. */
export const workspaceNestedAgentSchema = z.object({
  nodeId: z.string(),
  executionId: z.string(),
  agentId: z.string(),
  agentVersionId: z.string(),
  status: workspaceExecutionStatusSchema,
})

/**
 * Zod schema for one Execution with its steps, node configs, waiting nodes and
 * nested agents.
 */
export const workspaceExecutionDetailSchema = z.object({
  execution: workspaceExecutionSchema,
  steps: z.array(workspaceExecutionStepSchema),
  nodeConfigs: z.record(z.string(), z.record(z.string(), z.unknown())),
  replayable: z.boolean(),
  waitingNodes: z.array(waitingNodeSchema),
  /** The first of `waitingNodes`. */
  pausedAtNode: waitingNodeSchema.optional(),
  nestedAgents: z.array(workspaceNestedAgentSchema),
  /** True when the caller is below admin and the run came from an End User: step content and the
   * run output are removed from the trace. */
  traceContentRestricted: z.boolean(),
})

/**
 * Zod schema for a page of Executions with `hasMore`, a `nextCursor` and the
 * `total`.
 */
export const workspaceExecutionPageSchema = z.object({
  executions: z.array(workspaceExecutionWithWorkflowSchema),
  hasMore: z.boolean(),
  nextCursor: z.string().nullable(),
  /** Runs changed since the cursor's first page; a sorted list may now skip or repeat rows. */
  changed: z.boolean(),
  total: z.number().int().nonnegative(),
})

/**
 * Zod schema for a sort key written `<column>.<direction>`, such as
 * `cost.desc`.
 */
export const workspaceExecutionSortSchema = z.templateLiteral([
  z.enum(["workflow", "status", "trigger", "duration", "cost", "when"]),
  ".",
  z.enum(["asc", "desc"]),
])

const workspaceExecutionFiltersSchema = z.object({
  status: workspaceExecutionStatusSchema.optional(),
  trigger: workspaceExecutionTriggerSchema.optional(),
})

/**
 * Zod schema for listing Executions: the shared filters plus `sort` and a
 * `cursor` that is only valid with the sort that issued it.
 */
export const listWorkspaceExecutionsQuerySchema =
  workspaceExecutionFiltersSchema.extend({
    sort: workspaceExecutionSortSchema.optional(),
    /** The previous page's `nextCursor`; only valid with the sort that issued it. */
    cursor: z.string().optional(),
  })

/**
 * Zod schema for counting Executions that are new since a given time, using
 * the shared filters.
 */
export const countWorkspaceExecutionsQuerySchema =
  workspaceExecutionFiltersSchema.extend({
    since: z.string(),
  })

/**
 * Workspace Execution state: `queued`, `running`, `paused`, `succeeded`,
 * `failed` or `cancelled`.
 */
export type ExecutionStatus = z.infer<typeof workspaceExecutionStatusSchema>
/** Where an Execution record came from: `native` or `ingested`. */
export type ExecutionOrigin = z.infer<typeof workspaceExecutionOriginSchema>
/** What started an Execution: `manual`, `schedule`, `webhook` or `api`. */
export type ExecutionTrigger = z.infer<typeof workspaceExecutionTriggerSchema>
/** Environment an Execution ran in: `draft`, `dev` or `production`. */
export type ExecutionEnvironment = z.infer<
  typeof workspaceExecutionEnvironmentSchema
>
/**
 * An Execution as workspace members see it, with cost, tokens, lease and error
 * fields.
 */
export type WorkspaceExecution = z.infer<typeof workspaceExecutionSchema>
/** State of one trace step: `running`, `succeeded`, `failed` or `skipped`. */
export type WorkspaceExecutionStepStatus = z.infer<
  typeof workspaceExecutionStepSchema.shape.status
>
/**
 * A `WorkspaceExecution` plus its Workflow's `workflowName` and
 * `workflowSlug`.
 */
export type WorkspaceExecutionWithWorkflow = z.infer<
  typeof workspaceExecutionWithWorkflowSchema
>
/**
 * One step in an Execution's trace, with input, output, cost, tokens and retry
 * attempt.
 */
export type WorkspaceExecutionStep = z.infer<
  typeof workspaceExecutionStepSchema
>
/** A nested agent Execution started by a node of the parent Execution. */
export type WorkspaceNestedAgent = z.infer<typeof workspaceNestedAgentSchema>
/**
 * An Execution with its trace steps and waiting nodes.
 * `traceContentRestricted` is true when step content has been removed for the
 * caller.
 */
export type WorkspaceExecutionDetail = z.infer<
  typeof workspaceExecutionDetailSchema
>
/**
 * One page of Executions. When `changed` is true, runs changed since the first
 * page and a sorted list may skip or repeat rows.
 */
export type WorkspaceExecutionPage = z.infer<
  typeof workspaceExecutionPageSchema
>
/**
 * Sort key `<column>.<direction>`, for example `"when.desc"`. Columns:
 * workflow, status, trigger, duration, cost, when.
 */
export type WorkspaceExecutionSort = z.infer<
  typeof workspaceExecutionSortSchema
>
/** Filters, `sort` and `cursor` for listing workspace Executions. */
export type ListWorkspaceExecutionsQuery = z.infer<
  typeof listWorkspaceExecutionsQuerySchema
>
/** Filters plus a `since` time for counting new Executions. */
export type CountWorkspaceExecutionsQuery = z.infer<
  typeof countWorkspaceExecutionsQuerySchema
>
