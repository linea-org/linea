import type {
  CountNewExecutionsParams,
  Execution,
  ExecutionDetail,
  ListExecutionsParams,
  WorkspaceExecutionPage,
} from "../types/index.js"
import { waitUntilFinished, type WaitOptions } from "../wait-until-finished.js"
import { path, type WorkspaceRequest } from "./workspace-request.js"

/** Workspace execution helpers on `linea.executions`. */
export class Executions {
  constructor(private readonly send: WorkspaceRequest) {}

  /** Loads execution detail, including steps. */
  get(executionId: string): Promise<ExecutionDetail> {
    return this.send({
      method: "GET",
      path: path`/workspace/executions/${executionId}`,
    })
  }

  /** Newest first unless `sort` is given. The next `cursor` is the page's `nextCursor`, valid only
   * with the same `sort`; restart from the first page when a page reports `changed`. */
  list(params: ListExecutionsParams = {}): Promise<WorkspaceExecutionPage> {
    return this.send({
      method: "GET",
      path: "/executions",
      query: {
        status: params.status,
        trigger: params.trigger,
        sort: params.sort,
        cursor: params.cursor,
      },
    })
  }

  /** The workflow's 50 newest executions; the server does not paginate further. */
  listForWorkflow(workflowId: string): Promise<Execution[]> {
    return this.send({
      method: "GET",
      path: path`/workflows/${workflowId}/executions`,
    })
  }

  /** Count of executions newer than `since`. Returns the JSON number body. */
  countNew(params: CountNewExecutionsParams): Promise<number> {
    return this.send({
      method: "GET",
      path: "/executions/new-count",
      query: {
        since: params.since,
        status: params.status,
        trigger: params.trigger,
      },
    })
  }

  /** Polls `get` until succeeded, failed, or cancelled. Throws `LineaTimeoutError`. */
  wait(
    executionId: string,
    options: WaitOptions = {}
  ): Promise<ExecutionDetail> {
    return waitUntilFinished(
      executionId,
      () => this.get(executionId),
      (detail) => detail.execution.status,
      options
    )
  }
}
