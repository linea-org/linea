import {
  getRegressionRunOperation,
  listRegressionCasesOperation,
  listRegressionRunsOperation,
} from "@linealabs/protocol/operations"
import type {
  ListRegressionCases,
  ListRegressionRuns,
  RegressionCase,
  RegressionRun,
  RegressionRunDetail,
} from "@linealabs/protocol/resources"
import type { ServerTransport } from "../server/transport.js"

/** Regression helpers on `linea.regressions`. Uses `ServerTransport` retries. */
export class Regressions {
  constructor(private readonly transport: ServerTransport) {}

  /** Lists regression cases for a workflow. */
  listCases(
    workflowId: string,
    query: ListRegressionCases = {}
  ): Promise<RegressionCase[]> {
    return this.transport.execute(listRegressionCasesOperation, {
      path: { workflowId },
      query: {
        includeArchived:
          query.includeArchived === undefined
            ? undefined
            : String(query.includeArchived),
      },
    })
  }

  /** Lists regression runs for a workflow. */
  listRuns(
    workflowId: string,
    query: ListRegressionRuns = {}
  ): Promise<RegressionRun[]> {
    return this.transport.execute(listRegressionRunsOperation, {
      path: { workflowId },
      query,
    })
  }

  /** Loads one regression run, including case results. */
  getRun(
    workflowId: string,
    regressionRunId: string
  ): Promise<RegressionRunDetail> {
    return this.transport.execute(getRegressionRunOperation, {
      path: { workflowId, id: regressionRunId },
    })
  }
}
