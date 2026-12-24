import type {
  Signal,
  SignalDetail,
  SignalEnvironment,
  SignalSummary,
  SignalTrendPoint,
} from "../types/index.js"
import {
  getSignalOperation,
  getSignalTrendOperation,
  listSignalsOperation,
  resolveSignalOperation,
} from "@linealabs/protocol/operations"
import type { RequestOptions } from "../http/request-control.js"
import type { WorkspaceRequest } from "./workspace-request.js"

export class Signals {
  constructor(private readonly send: WorkspaceRequest) {}

  list(
    params: { workflowId?: string } = {},
    options: RequestOptions = {}
  ): Promise<SignalSummary[]> {
    return this.send(listSignalsOperation, {
      query: { workflowId: params.workflowId },
      ...options,
    })
  }

  /** Daily occurrence counts. */
  getTrend(
    params: { workflowId?: string } = {},
    options: RequestOptions = {}
  ): Promise<SignalTrendPoint[]> {
    return this.send(getSignalTrendOperation, {
      query: { workflowId: params.workflowId },
      ...options,
    })
  }

  /** `environment` defaults to production on the server. */
  get(
    signalId: string,
    params: { environment?: SignalEnvironment } = {},
    options: RequestOptions = {}
  ): Promise<SignalDetail> {
    return this.send(getSignalOperation, {
      path: { id: signalId },
      query: { environment: params.environment },
      ...options,
    })
  }

  resolve(signalId: string, options: RequestOptions = {}): Promise<Signal> {
    return this.send(resolveSignalOperation, {
      path: { id: signalId },
      ...options,
    })
  }
}
