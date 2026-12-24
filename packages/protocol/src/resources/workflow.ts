import { z } from "zod"

/**
 * What a node in a Workflow graph does, such as `http`, `ai`, `approval` or
 * `branch`.
 */
export type WorkflowNodeType =
  | "start"
  | "end"
  | "http"
  | "connector"
  | "transform"
  | "branch"
  | "ai"
  | "agent"
  | "extract"
  | "evaluator"
  | "approval"
  | "memory"
  | "wait"
  | "datetime"
  | "filter"
  | "merge"
  | "variables"

/**
 * One step in a {@link WorkflowGraph}: its `id`, its {@link WorkflowNodeType}
 * and the `config` that type reads.
 */
export type WorkflowNode = {
  id: string
  type: WorkflowNodeType
  config?: Record<string, unknown>
  position?: { x: number; y: number }
}

/**
 * A link between two node ids in a {@link WorkflowGraph}. `condition` picks
 * the branch an edge belongs to.
 */
export type WorkflowEdge = {
  from: string
  to: string
  condition?: string
}

/**
 * What starts a Workflow: `manual`, a `schedule` with cron and timezone, a
 * `webhook` or the `api`.
 */
export type WorkflowTrigger =
  | { type: "manual" }
  | { type: "schedule"; cron: string; timezone: string }
  | { type: "webhook" }
  | { type: "api" }

/**
 * The runnable definition of a Workflow: its trigger, entry node, nodes and
 * edges.
 */
export type WorkflowGraph = {
  version: 1
  trigger: WorkflowTrigger
  entryNodeId: string
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
}

/**
 * A Workflow's identity and its draft. What runs is the published {@link
 * WorkflowVersion}, referenced by `publishedVersionId`.
 */
export type Workflow = {
  id: string
  workspaceId: string
  applicationId: string
  name: string
  slug: string
  description: string | null
  publishedVersionId: string | null
  draftGraph: Record<string, unknown> | null
  draftUpdatedAt: string | null
  archivedAt: string | null
  scratch: boolean
  createdAt: string
  updatedAt: string
}

/**
 * An immutable snapshot of a Workflow's graph, numbered per Workflow.
 * `publishedAt` is null until it is published.
 */
export type WorkflowVersion = {
  id: string
  workflowId: string
  version: number
  graph: WorkflowGraph
  contentHash: string
  workflowContractRevisionId: string | null
  message: string | null
  publishedAt: string | null
  createdAt: string
}

/** Validates a {@link WorkflowGraph} before it is saved as a version. */
export const workflowGraphSchema = z.object({
  version: z.literal(1),
  trigger: z.discriminatedUnion("type", [
    z.object({ type: z.literal("manual") }),
    z.object({
      type: z.literal("schedule"),
      cron: z.string(),
      timezone: z.string(),
    }),
    z.object({ type: z.literal("webhook") }),
    z.object({ type: z.literal("api") }),
  ]),
  entryNodeId: z.string().min(1),
  nodes: z
    .array(
      z.object({
        id: z.string().min(1),
        type: z.enum([
          "start",
          "end",
          "http",
          "connector",
          "transform",
          "branch",
          "ai",
          "agent",
          "extract",
          "evaluator",
          "approval",
          "memory",
          "wait",
          "datetime",
          "filter",
          "merge",
          "variables",
        ]),
        config: z.record(z.string(), z.unknown()).optional(),
        position: z.object({ x: z.number(), y: z.number() }).optional(),
      })
    )
    .min(1),
  edges: z.array(
    z.object({
      from: z.string().min(1),
      to: z.string().min(1),
      condition: z.string().optional(),
    })
  ),
}) satisfies z.ZodType<WorkflowGraph>

/** Validates a {@link Workflow} returned by the API. */
export const workflowSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  applicationId: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  publishedVersionId: z.string().nullable(),
  draftGraph: z.record(z.string(), z.unknown()).nullable(),
  draftUpdatedAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  scratch: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

/** Validates a {@link WorkflowVersion} returned by the API. */
export const workflowVersionSchema = z.object({
  id: z.string(),
  workflowId: z.string(),
  version: z.number().int(),
  // Node types are not checked on the way out, so a new one does not break an installed SDK.
  graph: z.looseObject({
    nodes: z.array(z.looseObject({ id: z.string(), type: z.string() })),
    edges: z.array(z.looseObject({ from: z.string(), to: z.string() })),
  }),
  contentHash: z.string(),
  workflowContractRevisionId: z.string().nullable(),
  message: z.string().nullable(),
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
})
