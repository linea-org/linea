export type {
  Workflow,
  WorkflowEdge,
  WorkflowGraph,
  WorkflowNode,
  WorkflowNodeType,
  WorkflowTrigger,
  WorkflowVersion,
} from "@linealabs/protocol/resources"
import type { WorkflowGraph } from "@linealabs/protocol/resources"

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
 * `dev`; a workspace API key cannot start `production` runs.
 */
export type StartWorkspaceExecution = {
  input?: Record<string, unknown>
  /** Defaults to `"dev"`. A workspace API key cannot start production runs; the API rejects them
   * with 403 and points at an Environment key. */
  environment?: "dev" | "production"
  externalSubjectId?: string
}
