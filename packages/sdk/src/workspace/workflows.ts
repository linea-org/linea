import type { Execution } from "../types/execution.js"
import type {
  CreateWorkflowInput,
  CreateWorkflowVersionInput,
  RunWorkflowInput,
  UpdateWorkflowInput,
  Workflow,
  WorkflowVersion,
} from "../types/workflow.js"
import { path, type WorkspaceRequest } from "./workspace-request.js"

/** Workspace Workflow helpers on `linea.workflows`. */
export class Workflows {
  constructor(private readonly send: WorkspaceRequest) {}

  /** Lists workflows in the workspace. */
  list(): Promise<Workflow[]> {
    return this.send({ method: "GET", path: "/workflows" })
  }

  /** Loads one workflow by id. */
  get(workflowId: string): Promise<Workflow> {
    return this.send({ method: "GET", path: path`/workflows/${workflowId}` })
  }

  /** Creates a workflow. */
  create(input: CreateWorkflowInput): Promise<Workflow> {
    return this.send({ method: "POST", path: "/workflows", body: input })
  }

  /** Patches name, slug, or description. */
  update(workflowId: string, input: UpdateWorkflowInput): Promise<Workflow> {
    return this.send({
      method: "PATCH",
      path: path`/workflows/${workflowId}`,
      body: input,
    })
  }

  /** Archives a workflow. */
  archive(workflowId: string): Promise<Workflow> {
    return this.send({
      method: "PATCH",
      path: path`/workflows/${workflowId}`,
      body: { archived: true },
    })
  }

  /** Saves the unpublished working copy the builder opens, which may be incomplete; runs keep
   * using the published version. */
  saveDraft(
    workflowId: string,
    graph: Record<string, unknown>
  ): Promise<Workflow> {
    return this.send({
      method: "PUT",
      path: path`/workflows/${workflowId}/draft`,
      body: { graph },
    })
  }

  /** Publishes a new immutable version from a graph. */
  createVersion(
    workflowId: string,
    input: CreateWorkflowVersionInput
  ): Promise<WorkflowVersion> {
    return this.send({
      method: "POST",
      path: path`/workflows/${workflowId}/versions`,
      body: input,
    })
  }

  /** Lists published versions of a workflow. */
  listVersions(workflowId: string): Promise<WorkflowVersion[]> {
    return this.send({
      method: "GET",
      path: path`/workflows/${workflowId}/versions`,
    })
  }

  /** Loads one published version. */
  getVersion(workflowId: string, versionId: string): Promise<WorkflowVersion> {
    return this.send({
      method: "GET",
      path: path`/workflows/${workflowId}/versions/${versionId}`,
    })
  }

  /** Starts the version published to the dev Environment. Production starts need an Environment key
   * and `LineaEnvironmentClient`. */
  run(workflowId: string, options: RunWorkflowInput = {}): Promise<Execution> {
    return this.send({
      method: "POST",
      path: path`/workflows/${workflowId}/executions`,
      body: {
        triggerPayload: options.input,
        externalSubjectId: options.externalSubjectId,
      },
    })
  }
}
