import { resolveBaseUrl } from "./http/base-url.js"
import { workspaceKey } from "./server/credentials.js"
import {
  assertServerRuntime,
  type ServerOnlyOptions,
} from "./server/server-only.js"
import { ServerTransport } from "./server/transport.js"
import { AuditEvents } from "./workspace/audit-events.js"
import { Executions } from "./workspace/executions.js"
import { Regressions } from "./workspace/regressions.js"
import { Signals } from "./workspace/signals.js"
import { Workflows } from "./workspace/workflows.js"
import { workspaceRequest } from "./workspace/workspace-request.js"

/** The workspace `apiKey` and optional `baseUrl` for a {@link Linea} client. */
export type LineaOptions = ServerOnlyOptions & {
  /** A workspace API key (`lin_...`) from Settings → API keys. */
  apiKey: string
  /** API origin without `/v1`. Defaults to `https://api.getlinea.app`. */
  baseUrl?: string
}

/**
 * Client for managing Workflows, Executions, Signals and Regression Cases with
 * a workspace API key.
 *
 * Server-only: the key grants its scopes across the whole workspace, so never
 * ship it to a browser or device. Create keys in Settings, API keys.
 *
 * @example
 * const linea = new Linea({
 *   apiKey: process.env.LINEA_API_KEY!,
 *   baseUrl: "https://api.getlinea.app",
 * })
 * const run = await linea.executions.start("5f0c8c4e-8b1a-4f3b-9d55-2a6c1c0e7a10", {
 *   input: { ticketId: "T-123" },
 * })
 * const { execution } = await linea.executions.wait(run.id)
 */
export class Linea {
  readonly workflows: Workflows
  readonly executions: Executions
  readonly signals: Signals
  readonly regressions: Regressions
  readonly auditEvents: AuditEvents

  constructor(options: LineaOptions) {
    assertServerRuntime("Linea", options)
    const apiKey = workspaceKey(options.apiKey).value
    const baseUrl = resolveBaseUrl(options.baseUrl)
    const send = workspaceRequest(baseUrl, apiKey, options.fetch)
    const transport = new ServerTransport(baseUrl, apiKey, options.fetch)
    this.workflows = new Workflows(send)
    this.executions = new Executions(send)
    this.signals = new Signals(send)
    this.regressions = new Regressions(transport)
    this.auditEvents = new AuditEvents(transport)
  }
}
