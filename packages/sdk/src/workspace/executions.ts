import type {
  CountWorkspaceExecutionsQuery,
  WorkspaceExecution,
  WorkspaceExecutionDetail,
  ListWorkspaceExecutionsQuery,
  StartWorkspaceExecution,
  WorkspaceExecutionPage,
} from "../types/index.js"
import {
  countWorkspaceExecutionsOperation,
  getWorkspaceExecutionOperation,
  listWorkflowExecutionsOperation,
  listWorkspaceExecutionsOperation,
  startWorkflowExecutionOperation,
} from "@linealabs/protocol/operations"
import type {
  IdempotencyOptions,
  RequestOptions,
} from "../http/request-control.js"
import { waitUntilFinished, type WaitOptions } from "../wait-until-finished.js"
import type { WorkspaceRequest } from "./workspace-request.js"

export class Executions {
  constructor(private readonly send: WorkspaceRequest) {}

  get(
    executionId: string,
    options: RequestOptions = {}
  ): Promise<WorkspaceExecutionDetail> {
    return this.send(getWorkspaceExecutionOperation, {
      path: { id: executionId },
      ...options,
    })
  }

  /** Newest first unless `sort` is given. The next `cursor` is the page's `nextCursor`, valid only
   * with the same `sort`; restart from the first page when a page reports `changed`. */
  list(
    params: ListWorkspaceExecutionsQuery = {},
    options: RequestOptions = {}
  ): Promise<WorkspaceExecutionPage> {
    return this.send(listWorkspaceExecutionsOperation, {
      query: {
        status: params.status,
        trigger: params.trigger,
        sort: params.sort,
        cursor: params.cursor,
      },
      ...options,
    })
  }

  /** Starts a Workflow: the version published to the dev Environment unless `environment` says
   * otherwise. Production starts need an Environment key and `LineaEnvironment`, and so does
   * starting an Agent, with `LineaEnvironment.agents.start`. */
  start(
    workflowId: string,
    input: StartWorkspaceExecution = {},
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<WorkspaceExecution> {
    const { idempotencyKey, ...requestOptions } = options
    return this.send(startWorkflowExecutionOperation, {
      path: { workflowId },
      idempotencyKey,
      body: {
        triggerPayload: input.input,
        environment: input.environment ?? "dev",
        externalSubjectId: input.externalSubjectId,
      },
      ...requestOptions,
    })
  }

  /** The workflow's 50 newest executions; the server does not paginate further. */
  listForWorkflow(
    workflowId: string,
    options: RequestOptions = {}
  ): Promise<WorkspaceExecution[]> {
    return this.send(listWorkflowExecutionsOperation, {
      path: { workflowId },
      ...options,
    })
  }

  count(
    params: CountWorkspaceExecutionsQuery,
    options: RequestOptions = {}
  ): Promise<number> {
    return this.send(countWorkspaceExecutionsOperation, {
      query: {
        since: params.since,
        status: params.status,
        trigger: params.trigger,
      },
      ...options,
    })
  }

  /**
   * Polls until the Execution succeeds, fails or is cancelled, then returns
   * its detail. A paused Execution keeps waiting.
   *
   * @throws {LineaTimeoutError} The Execution is still running after
   * `timeoutMs`; the default is five minutes.
   *
   * @example
   * const { execution, steps } = await linea.executions.wait(run.id, {
   *   timeoutMs: 60_000,
   * })
   */
  wait(
    executionId: string,
    options: WaitOptions = {}
  ): Promise<WorkspaceExecutionDetail> {
    return waitUntilFinished(
      executionId,
      (signal) => this.get(executionId, { signal }),
      (detail) => detail.execution.status,
      options
    )
  }
}
