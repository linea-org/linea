import type {
  CreateWorkflow,
  CreateWorkflowVersion,
  UpdateWorkflow,
  Workflow,
  WorkflowVersion,
} from "../types/workflow.js"
import type { RequestOptions } from "../http/request-control.js"
import { path, type WorkspaceRequest } from "./workspace-request.js"

export class Workflows {
  constructor(private readonly send: WorkspaceRequest) {}

  list(options: RequestOptions = {}): Promise<Workflow[]> {
    return this.send({ method: "GET", path: "/workflows", ...options })
  }

  get(workflowId: string, options: RequestOptions = {}): Promise<Workflow> {
    return this.send({
      method: "GET",
      path: path`/workflows/${workflowId}`,
      ...options,
    })
  }

  create(
    input: CreateWorkflow,
    options: RequestOptions = {}
  ): Promise<Workflow> {
    return this.send({
      method: "POST",
      path: "/workflows",
      body: input,
      ...options,
    })
  }

  update(
    workflowId: string,
    input: UpdateWorkflow,
    options: RequestOptions = {}
  ): Promise<Workflow> {
    return this.send({
      method: "PATCH",
      path: path`/workflows/${workflowId}`,
      body: input,
      ...options,
    })
  }

  archive(workflowId: string, options: RequestOptions = {}): Promise<Workflow> {
    return this.send({
      method: "PATCH",
      path: path`/workflows/${workflowId}`,
      body: { archived: true },
      ...options,
    })
  }

  /** Saves the unpublished working copy the builder opens, which may be incomplete; runs keep
   * using the published version. */
  replaceDraft(
    workflowId: string,
    graph: Record<string, unknown>,
    options: RequestOptions = {}
  ): Promise<Workflow> {
    return this.send({
      method: "PUT",
      path: path`/workflows/${workflowId}/draft`,
      body: { graph },
      ...options,
    })
  }

  createVersion(
    workflowId: string,
    input: CreateWorkflowVersion,
    options: RequestOptions = {}
  ): Promise<WorkflowVersion> {
    return this.send({
      method: "POST",
      path: path`/workflows/${workflowId}/versions`,
      body: input,
      ...options,
    })
  }

  listVersions(
    workflowId: string,
    options: RequestOptions = {}
  ): Promise<WorkflowVersion[]> {
    return this.send({
      method: "GET",
      path: path`/workflows/${workflowId}/versions`,
      ...options,
    })
  }

  getVersion(
    workflowId: string,
    versionId: string,
    options: RequestOptions = {}
  ): Promise<WorkflowVersion> {
    return this.send({
      method: "GET",
      path: path`/workflows/${workflowId}/versions/${versionId}`,
      ...options,
    })
  }
}
