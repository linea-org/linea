import { z } from "zod"

export const workspaceExecutionStatusSchema = z.enum([
  "queued",
  "running",
  "paused",
  "succeeded",
  "failed",
  "cancelled",
])
export const workspaceExecutionOriginSchema = z.enum(["native", "ingested"])
export const workspaceExecutionTriggerSchema = z.enum([
  "manual",
  "schedule",
  "webhook",
  "api",
])
export const workspaceExecutionEnvironmentSchema = z.enum([
  "draft",
  "dev",
  "production",
])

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

export const workspaceExecutionWithWorkflowSchema =
  workspaceExecutionSchema.extend({
    workflowName: z.string(),
    workflowSlug: z.string(),
  })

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

export const workspaceExecutionPageSchema = z.object({
  executions: z.array(workspaceExecutionWithWorkflowSchema),
  hasMore: z.boolean(),
  nextCursor: z.string().nullable(),
  /** Runs changed since the cursor's first page; a sorted list may now skip or repeat rows. */
  changed: z.boolean(),
  total: z.number().int().nonnegative(),
})

export const workspaceExecutionSortSchema = z.templateLiteral([
  z.enum(["workflow", "status", "trigger", "duration", "cost", "when"]),
  ".",
  z.enum(["asc", "desc"]),
])

const workspaceExecutionFiltersSchema = z.object({
  status: workspaceExecutionStatusSchema.optional(),
  trigger: workspaceExecutionTriggerSchema.optional(),
})

export const listWorkspaceExecutionsQuerySchema =
  workspaceExecutionFiltersSchema.extend({
    sort: workspaceExecutionSortSchema.optional(),
    /** The previous page's `nextCursor`; only valid with the sort that issued it. */
    cursor: z.string().optional(),
  })

export const countWorkspaceExecutionsQuerySchema =
  workspaceExecutionFiltersSchema.extend({
    since: z.string(),
  })

export type ExecutionStatus = z.infer<typeof workspaceExecutionStatusSchema>
export type ExecutionOrigin = z.infer<typeof workspaceExecutionOriginSchema>
export type ExecutionTrigger = z.infer<typeof workspaceExecutionTriggerSchema>
export type ExecutionEnvironment = z.infer<
  typeof workspaceExecutionEnvironmentSchema
>
export type WorkspaceExecution = z.infer<typeof workspaceExecutionSchema>
export type WorkspaceExecutionStepStatus = z.infer<
  typeof workspaceExecutionStepSchema.shape.status
>
export type WorkspaceExecutionWithWorkflow = z.infer<
  typeof workspaceExecutionWithWorkflowSchema
>
export type WorkspaceExecutionStep = z.infer<
  typeof workspaceExecutionStepSchema
>
export type WorkspaceNestedAgent = z.infer<typeof workspaceNestedAgentSchema>
export type WorkspaceExecutionDetail = z.infer<
  typeof workspaceExecutionDetailSchema
>
export type WorkspaceExecutionPage = z.infer<
  typeof workspaceExecutionPageSchema
>
export type WorkspaceExecutionSort = z.infer<
  typeof workspaceExecutionSortSchema
>
export type ListWorkspaceExecutionsQuery = z.infer<
  typeof listWorkspaceExecutionsQuerySchema
>
export type CountWorkspaceExecutionsQuery = z.infer<
  typeof countWorkspaceExecutionsQuerySchema
>
