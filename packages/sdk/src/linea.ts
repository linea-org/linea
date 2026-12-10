import { resolveBaseUrl } from "./http/base-url.js"
import { workspaceKey } from "./server/credentials.js"
import { ServerTransport } from "./server/transport.js"
import { AuditEvents } from "./workspace/audit-events.js"
import { Executions } from "./workspace/executions.js"
import { Regressions } from "./workspace/regressions.js"
import { Signals } from "./workspace/signals.js"
import { Workflows } from "./workspace/workflows.js"
import { workspaceRequest } from "./workspace/workspace-request.js"

/** Options for the workspace `Linea` client. */
export type LineaOptions = {
  /** A workspace API key (`lin_...`) from Settings → API keys. */
  apiKey: string
  /** API origin without `/v1`. Defaults to `https://api.getlinea.app`. */
  baseUrl?: string
}

/** Server-only: the API key grants its scopes across the whole workspace, so never ship it to a
 * browser or device. */
export class Linea {
  /** Workflow CRUD, drafts, versions, and `run` (dev Environment only). */
  readonly workflows: Workflows
  /** Workspace execution get/list/wait. Does not retry starts. */
  readonly executions: Executions
  /** Workspace Signals list/trend/get/resolve. */
  readonly signals: Signals
  /** Regression cases and runs. Uses `ServerTransport` retries. */
  readonly regressions: Regressions
  /** Workspace connector audit events. Uses `ServerTransport` retries. */
  readonly auditEvents: AuditEvents

  constructor(options: LineaOptions) {
    const apiKey = workspaceKey(options.apiKey).value
    const baseUrl = resolveBaseUrl(options.baseUrl)
    const send = workspaceRequest(baseUrl, apiKey)
    const transport = new ServerTransport(baseUrl, apiKey)
    this.workflows = new Workflows(send)
    this.executions = new Executions(send)
    this.signals = new Signals(send)
    this.regressions = new Regressions(transport)
    this.auditEvents = new AuditEvents(transport)
  }
}
