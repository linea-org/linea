export type {
  AiNodeConfig,
  AiNodeMcpServer,
  AiNodeTool,
  AiWorkflowNode,
  NodeRetryPolicy,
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

/** Options for `workflows.replaceDraft` on {@link Linea}. */
export type ReplaceWorkflowDraftOptions = {
  /** The `draftUpdatedAt` of the Workflow your graph is based on, or `null` if it had no draft.
   * A draft saved since is left alone and the call throws a `LineaApiError` with `status` 409.
   * Leave it out to replace the draft whatever is stored. */
  expectedDraftUpdatedAt?: string | null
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
