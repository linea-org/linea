import type { Execution } from "../types/execution.js"
import type {
  CreateWorkflowInput,
  CreateWorkflowVersionInput,
  RunWorkflowInput,
  UpdateWorkflowInput,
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
    input: CreateWorkflowInput,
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
    input: UpdateWorkflowInput,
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
  saveDraft(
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
    input: CreateWorkflowVersionInput,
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

  /** Starts the version published to the dev Environment unless `environment` says otherwise.
   * Production starts need an Environment key and `LineaEnvironmentClient`. */
  run(
    workflowId: string,
    options: RunWorkflowInput = {},
    requestOptions: RequestOptions = {}
  ): Promise<Execution> {
    return this.send({
      method: "POST",
      path: path`/workflows/${workflowId}/executions`,
      idempotencyKey: options.idempotencyKey,
      body: {
        triggerPayload: options.input,
        environment: options.environment ?? "dev",
        externalSubjectId: options.externalSubjectId,
      },
      ...requestOptions,
    })
  }
}
