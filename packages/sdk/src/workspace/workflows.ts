import type {
  CreateWorkflow,
  CreateWorkflowVersion,
  ReplaceWorkflowDraftOptions,
  UpdateWorkflow,
  Workflow,
  WorkflowVersion,
} from "../types/workflow.js"
import {
  createWorkflowOperation,
  createWorkflowVersionOperation,
  getWorkflowOperation,
  getWorkflowVersionOperation,
  listWorkflowsOperation,
  listWorkflowVersionsOperation,
  replaceWorkflowDraftOperation,
  updateWorkflowOperation,
} from "@linealabs/protocol/operations"
import type { RequestOptions } from "../http/request-control.js"
import type { WorkspaceRequest } from "./workspace-request.js"

export class Workflows {
  constructor(private readonly send: WorkspaceRequest) {}

  list(options: RequestOptions = {}): Promise<Workflow[]> {
    return this.send(listWorkflowsOperation, options)
  }

  get(workflowId: string, options: RequestOptions = {}): Promise<Workflow> {
    return this.send(getWorkflowOperation, {
      path: { id: workflowId },
      ...options,
    })
  }

  create(
    input: CreateWorkflow,
    options: RequestOptions = {}
  ): Promise<Workflow> {
    return this.send(createWorkflowOperation, { body: input, ...options })
  }

  update(
    workflowId: string,
    input: UpdateWorkflow,
    options: RequestOptions = {}
  ): Promise<Workflow> {
    return this.send(updateWorkflowOperation, {
      path: { id: workflowId },
      body: input,
      ...options,
    })
  }

  archive(workflowId: string, options: RequestOptions = {}): Promise<Workflow> {
    return this.send(updateWorkflowOperation, {
      path: { id: workflowId },
      body: { archived: true },
      ...options,
    })
  }

  /** Saves the unpublished working copy the builder opens, which may be incomplete; runs keep
   * using the published version. Pass `expectedDraftUpdatedAt` to be refused instead of
   * overwriting a draft someone saved since you read it. */
  replaceDraft(
    workflowId: string,
    graph: Record<string, unknown>,
    options: ReplaceWorkflowDraftOptions & RequestOptions = {}
  ): Promise<Workflow> {
    const { expectedDraftUpdatedAt, ...request } = options
    return this.send(replaceWorkflowDraftOperation, {
      path: { id: workflowId },
      body: { graph, expectedDraftUpdatedAt },
      ...request,
    })
  }

  createVersion(
    workflowId: string,
    input: CreateWorkflowVersion,
    options: RequestOptions = {}
  ): Promise<WorkflowVersion> {
    return this.send(createWorkflowVersionOperation, {
      path: { id: workflowId },
      body: input,
      ...options,
    })
  }

  listVersions(
    workflowId: string,
    options: RequestOptions = {}
  ): Promise<WorkflowVersion[]> {
    return this.send(listWorkflowVersionsOperation, {
      path: { id: workflowId },
      ...options,
    })
  }

  getVersion(
    workflowId: string,
    versionId: string,
    options: RequestOptions = {}
  ): Promise<WorkflowVersion> {
    return this.send(getWorkflowVersionOperation, {
      path: { id: workflowId, versionId },
      ...options,
    })
  }
}
