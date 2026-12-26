import {
  listEnvironmentConnectionsOperation,
  getConnectionAuthoritiesOperation,
  grantConnectionAccessOperation,
  listWorkspaceConnectorAuditEventsOperation,
} from "@linealabs/protocol/operations"
import type {
  Connection,
  ConnectionAuthorities,
  ConnectionAuthorityRecord,
  OperatorConnectorAuditEvent,
} from "@linealabs/protocol/resources"
import type {
  PaginatedResponse,
  PaginationQuery,
} from "@linealabs/protocol/shared"
import { resolveBaseUrl } from "../http/base-url.js"
import type { RequestOptions } from "../http/request-control.js"
import { workspaceKey } from "./credentials.js"
import { assertServerRuntime, type ServerOnlyOptions } from "./server-only.js"
import { ServerTransport } from "./transport.js"

/** The Environment to administer, the workspace `apiKey` and an optional `baseUrl`. */
export type LineaOperatorOptions = ServerOnlyOptions & {
  /** The Environment whose Connections and audit events the client reads. */
  environmentId: string
  /**
   * A workspace API key (`lin_...`) with the `connections:admin` scope. Add
   * `audit:read` to use `auditEvents.list`.
   */
  apiKey: string
  /** API origin without `/v1`. Defaults to `https://api.getlinea.app`. */
  baseUrl?: string
}

class Connections {
  constructor(
    private readonly environmentId: string,
    private readonly transport: ServerTransport
  ) {}

  /**
   * Lists the shared Connections of the Environment.
   *
   * @throws {LineaApiError} The key lacks the `connections:admin` scope (403)
   * or the Environment does not exist (404).
   * @see {@link listEnvironmentConnectionsOperation}
   */
  list(options: RequestOptions = {}): Promise<Connection[]> {
    return this.transport.execute(listEnvironmentConnectionsOperation, {
      path: { environmentId: this.environmentId },
      ...options,
    })
  }

  /**
   * Shows who may use a shared Connection and who reviews its actions.
   *
   * @throws {LineaApiError} The key lacks the `connections:admin` scope (403)
   * or the Connection is not in this Environment (404).
   * @see {@link getConnectionAuthoritiesOperation}
   */
  getAuthorities(
    connectionId: string,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorities> {
    return this.transport.execute(getConnectionAuthoritiesOperation, {
      path: { environmentId: this.environmentId, connectionId },
      ...options,
    })
  }

  /**
   * Lets an External Subject request actions through a shared Connection.
   *
   * Takes effect immediately. Withdrawing the grant later is dashboard-only.
   *
   * @example
   * await operator.connections.grantAccess(
   *   "3b9f5c2e-6d1a-4e57-8c0b-2f7a9d4e1b63",
   *   "c4a1e0f2-7b3d-4a8e-9f56-1d2e3c4b5a69"
   * )
   *
   * @throws {LineaApiError} The key lacks the `connections:admin` scope (403)
   * or the Connection is not in this Environment (404).
   * @see {@link grantConnectionAccessOperation}
   */
  grantAccess(
    connectionId: string,
    externalSubjectId: string,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorityRecord> {
    return this.transport.execute(grantConnectionAccessOperation, {
      path: { environmentId: this.environmentId, connectionId },
      body: { externalSubjectId },
      ...options,
    })
  }
}

class AuditEvents {
  constructor(
    private readonly environmentId: string,
    private readonly transport: ServerTransport
  ) {}

  /**
   * Lists redacted Connection audit events for the Environment.
   *
   * Needs the `audit:read` scope, which is separate from `connections:admin`.
   *
   * @throws {LineaApiError} The key lacks the `audit:read` scope (403).
   * @see {@link listWorkspaceConnectorAuditEventsOperation}
   */
  list(
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<OperatorConnectorAuditEvent>> {
    return this.transport.execute(listWorkspaceConnectorAuditEventsOperation, {
      query: { ...query, environmentId: this.environmentId },
      ...options,
    })
  }
}

/**
 * Backend client for listing shared Connections, granting access to them and
 * reading audit events in one Environment, with a workspace API key.
 *
 * Revoking access, assigning or removing reviewers, revoking a shared
 * Connection and creating one from a GitHub installation are dashboard-only:
 * the SDK never holds a dashboard session.
 *
 * @example
 * const operator = new LineaOperator({
 *   environmentId: "8f1d6a52-3c1e-4d1b-b6a5-0d9a7f2c4e31",
 *   apiKey: process.env.LINEA_API_KEY!, // needs `connections:admin`
 *   baseUrl: "https://api.getlinea.app",
 * })
 * const connections = await operator.connections.list()
 *
 * @throws {Error} `apiKey` is missing, malformed or an Environment key.
 */
export class LineaOperator {
  readonly connections: Connections
  readonly auditEvents: AuditEvents

  constructor(options: LineaOperatorOptions) {
    assertServerRuntime("LineaOperator", options)
    const apiKey = workspaceKey(options.apiKey).value
    const transport = new ServerTransport(
      resolveBaseUrl(options.baseUrl),
      apiKey,
      options.fetch
    )
    this.connections = new Connections(options.environmentId, transport)
    this.auditEvents = new AuditEvents(options.environmentId, transport)
  }
}
