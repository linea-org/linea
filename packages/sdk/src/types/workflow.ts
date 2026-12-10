/** Kind of node in a workflow graph. */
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

/** One node in a workflow graph. */
export type WorkflowNode = {
  id: string
  type: WorkflowNodeType
  config?: Record<string, unknown>
  position?: { x: number; y: number }
}

/** Directed edge. `condition` is set on branch edges. */
export type WorkflowEdge = {
  from: string
  to: string
  condition?: string
}

/** How a workflow is started. */
export type WorkflowTrigger =
  | { type: "manual" }
  | { type: "schedule"; cron: string; timezone: string }
  | { type: "webhook" }
  | { type: "api" }

/** Published or draft graph. `version` is always 1. */
export type WorkflowGraph = {
  version: 1
  trigger: WorkflowTrigger
  entryNodeId: string
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
}

/** Workspace workflow. `draftGraph` may be incomplete; runs use the published version. */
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

/** Immutable published (or publishable) graph snapshot. */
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

/** Body for `workflows.create`. */
export type CreateWorkflowInput = {
  applicationId: string
  name: string
  slug: string
  description?: string
  graph?: WorkflowGraph
}

/** Body for `workflows.update`. Omitted fields stay unchanged. */
export type UpdateWorkflowInput = {
  name?: string
  slug?: string
  description?: string
}

/** Body for `workflows.createVersion`. */
export type CreateWorkflowVersionInput = {
  graph: WorkflowGraph
  message?: string
  workflowContractRevisionId?: string
}

/** Body for `workflows.run`. Starts the version published to the **dev** Environment. */
export type RunWorkflowInput = {
  input?: Record<string, unknown>
  externalSubjectId?: string
}
