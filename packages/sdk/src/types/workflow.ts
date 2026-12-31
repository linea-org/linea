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
  /**
   * The `draftUpdatedAt` your graph is based on, or `null` for no draft. A newer
   * draft is kept and the call throws `LineaApiError` with `status` 409; leave it
   * out to overwrite.
   */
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

/** Options for `executions.start` on {@link Linea}. */
export type StartWorkspaceExecution = {
  input?: Record<string, unknown>
  /**
   * Defaults to `"dev"`. The API rejects a workspace API key's production run
   * with 403; use an Environment key.
   */
  environment?: "dev" | "production"
  externalSubjectId?: string
}
