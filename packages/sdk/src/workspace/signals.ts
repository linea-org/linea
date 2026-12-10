import type {
  Signal,
  SignalDetailResponse,
  SignalEnvironment,
  SignalSummary,
  SignalTrendPoint,
} from "../types/index.js"
import { path, type WorkspaceRequest } from "./workspace-request.js"

/** Workspace Signal helpers on `linea.signals`. */
export class Signals {
  constructor(private readonly send: WorkspaceRequest) {}

  /** Lists Signal summaries, optionally for one workflow. */
  list(params: { workflowId?: string } = {}): Promise<SignalSummary[]> {
    return this.send({
      method: "GET",
      path: "/signals",
      query: { workflowId: params.workflowId },
    })
  }

  /** Daily occurrence counts. */
  trend(params: { workflowId?: string } = {}): Promise<SignalTrendPoint[]> {
    return this.send({
      method: "GET",
      path: "/signals/trend",
      query: { workflowId: params.workflowId },
    })
  }

  /** `environment` defaults to production on the server. */
  get(
    signalId: string,
    params: { environment?: SignalEnvironment } = {}
  ): Promise<SignalDetailResponse> {
    return this.send({
      method: "GET",
      path: path`/signals/${signalId}`,
      query: { environment: params.environment },
    })
  }

  /** Marks a Signal resolved. */
  resolve(signalId: string): Promise<Signal> {
    return this.send({
      method: "POST",
      path: path`/signals/${signalId}/resolve`,
    })
  }
}
