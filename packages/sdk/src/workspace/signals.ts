import type {
  Signal,
  SignalDetailResponse,
  SignalEnvironment,
  SignalSummary,
  SignalTrendPoint,
} from "../types/index.js"
import type { RequestOptions } from "../http/request-control.js"
import { path, type WorkspaceRequest } from "./workspace-request.js"

export class Signals {
  constructor(private readonly send: WorkspaceRequest) {}

  list(
    params: { workflowId?: string } = {},
    options: RequestOptions = {}
  ): Promise<SignalSummary[]> {
    return this.send({
      method: "GET",
      path: "/signals",
      query: { workflowId: params.workflowId },
      ...options,
    })
  }

  /** Daily occurrence counts. */
  trend(
    params: { workflowId?: string } = {},
    options: RequestOptions = {}
  ): Promise<SignalTrendPoint[]> {
    return this.send({
      method: "GET",
      path: "/signals/trend",
      query: { workflowId: params.workflowId },
      ...options,
    })
  }

  /** `environment` defaults to production on the server. */
  get(
    signalId: string,
    params: { environment?: SignalEnvironment } = {},
    options: RequestOptions = {}
  ): Promise<SignalDetailResponse> {
    return this.send({
      method: "GET",
      path: path`/signals/${signalId}`,
      query: { environment: params.environment },
      ...options,
    })
  }

  resolve(signalId: string, options: RequestOptions = {}): Promise<Signal> {
    return this.send({
      method: "POST",
      path: path`/signals/${signalId}/resolve`,
      ...options,
    })
  }
}
