import type {
  CountNewExecutionsParams,
  Execution,
  ExecutionDetail,
  ListExecutionsParams,
  WorkspaceExecutionPage,
} from "../types/index.js"
import type { RequestOptions } from "../http/request-control.js"
import { waitUntilFinished, type WaitOptions } from "../wait-until-finished.js"
import { path, type WorkspaceRequest } from "./workspace-request.js"

export class Executions {
  constructor(private readonly send: WorkspaceRequest) {}

  get(
    executionId: string,
    options: RequestOptions = {}
  ): Promise<ExecutionDetail> {
    return this.send({
      method: "GET",
      path: path`/workspace/executions/${executionId}`,
      ...options,
    })
  }

  /** Newest first unless `sort` is given. The next `cursor` is the page's `nextCursor`, valid only
   * with the same `sort`; restart from the first page when a page reports `changed`. */
  list(
    params: ListExecutionsParams = {},
    options: RequestOptions = {}
  ): Promise<WorkspaceExecutionPage> {
    return this.send({
      method: "GET",
      path: "/executions",
      query: {
        status: params.status,
        trigger: params.trigger,
        sort: params.sort,
        cursor: params.cursor,
      },
      ...options,
    })
  }

  /** The workflow's 50 newest executions; the server does not paginate further. */
  listForWorkflow(
    workflowId: string,
    options: RequestOptions = {}
  ): Promise<Execution[]> {
    return this.send({
      method: "GET",
      path: path`/workflows/${workflowId}/executions`,
      ...options,
    })
  }

  countNew(
    params: CountNewExecutionsParams,
    options: RequestOptions = {}
  ): Promise<number> {
    return this.send({
      method: "GET",
      path: "/executions/new-count",
      query: {
        since: params.since,
        status: params.status,
        trigger: params.trigger,
      },
      ...options,
    })
  }

  wait(
    executionId: string,
    options: WaitOptions = {}
  ): Promise<ExecutionDetail> {
    return waitUntilFinished(
      executionId,
      (signal) => this.get(executionId, { signal }),
      (detail) => detail.execution.status,
      options
    )
  }
}
