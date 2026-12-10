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

/**
 * What `workflows.create` needs: the owning application, a name and slug, and
 * optionally a starting graph.
 */
export type CreateWorkflow = {
  applicationId: string
  name: string
  slug: string
  description?: string
  graph?: WorkflowGraph
}

/** Fields `workflows.update` can change. Leave a field out to keep it. */
export type UpdateWorkflow = {
  name?: string
  slug?: string
  description?: string
}

/**
 * A graph to save as a new {@link WorkflowVersion}, with an optional message.
 */
export type CreateWorkflowVersion = {
  graph: WorkflowGraph
  message?: string
  workflowContractRevisionId?: string
}

/**
 * Options for `executions.start` on {@link Linea}. `environment` defaults to
 * `dev`; a workspace key cannot start `production` runs.
 */
export type StartWorkspaceExecution = {
  input?: Record<string, unknown>
  /** Defaults to `"dev"`. A workspace API key cannot start production runs; the API rejects them
   * with 403 and points at an Environment key. */
  environment?: "dev" | "production"
  externalSubjectId?: string
}
