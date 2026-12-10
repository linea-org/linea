import {
  getRegressionRunOperation,
  listRegressionCasesOperation,
  listRegressionRunsOperation,
} from "@linealabs/protocol/operations"
import type {
  ListRegressionCasesQuery,
  ListRegressionRunsQuery,
  RegressionCase,
  RegressionRun,
  RegressionRunDetail,
} from "@linealabs/protocol/resources"
import type { RequestOptions } from "../http/request-control.js"
import type { ServerTransport } from "../server/transport.js"

export class Regressions {
  constructor(private readonly transport: ServerTransport) {}

  listCases(
    workflowId: string,
    query: ListRegressionCasesQuery = {},
    options: RequestOptions = {}
  ): Promise<RegressionCase[]> {
    return this.transport.execute(listRegressionCasesOperation, {
      path: { workflowId },
      query: {
        includeArchived:
          query.includeArchived === undefined
            ? undefined
            : String(query.includeArchived),
      },
      ...options,
    })
  }

  listRuns(
    workflowId: string,
    query: ListRegressionRunsQuery = {},
    options: RequestOptions = {}
  ): Promise<RegressionRun[]> {
    return this.transport.execute(listRegressionRunsOperation, {
      path: { workflowId },
      query,
      ...options,
    })
  }

  getRun(
    workflowId: string,
    regressionRunId: string,
    options: RequestOptions = {}
  ): Promise<RegressionRunDetail> {
    return this.transport.execute(getRegressionRunOperation, {
      path: { workflowId, id: regressionRunId },
      ...options,
    })
  }
}
