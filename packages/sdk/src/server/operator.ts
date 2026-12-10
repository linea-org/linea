import {
  listEnvironmentConnectionsOperation,
  createGithubInstallationConnectionOperation,
  getConnectionAuthoritiesOperation,
  grantConnectionAccessOperation,
  revokeConnectionAccessOperation,
  assignConnectionReviewerOperation,
  revokeConnectionReviewerOperation,
  revokeSharedConnectionOperation,
  listWorkspaceConnectorAuditEventsOperation,
} from "@linealabs/protocol/operations"
import type {
  Connection,
  ConnectionAuthorities,
  ConnectionAuthorityRecord,
  CreateGithubInstallationConnection,
  OperatorConnectorAuditEvent,
} from "@linealabs/protocol/resources"
import type {
  PaginatedResponse,
  PaginationQuery,
} from "@linealabs/protocol/shared"
import { resolveBaseUrl } from "../http/base-url.js"
import type { RequestOptions } from "../http/request-control.js"
import { sessionCookieValue } from "./credentials.js"
import { assertServerRuntime, type ServerOnlyOptions } from "./server-only.js"
import { ServerTransport } from "./transport.js"

/**
 * The `environmentId`, the Operator `sessionCookie` and an optional `baseUrl`
 * for a {@link LineaOperator}.
 */
export type LineaOperatorOptions = ServerOnlyOptions & {
  environmentId: string
  sessionCookie: string
  baseUrl?: string
}

class Connections {
  constructor(
    private readonly environmentId: string,
    private readonly transport: ServerTransport
  ) {}

  list(options: RequestOptions = {}): Promise<Connection[]> {
    return this.transport.execute(listEnvironmentConnectionsOperation, {
      path: { environmentId: this.environmentId },
      ...options,
    })
  }

  createGithubInstallation(
    input: CreateGithubInstallationConnection,
    options: RequestOptions = {}
  ): Promise<Connection> {
    return this.transport.execute(createGithubInstallationConnectionOperation, {
      path: { environmentId: this.environmentId },
      body: input,
      ...options,
    })
  }

  getAuthorities(
    connectionId: string,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorities> {
    return this.transport.execute(getConnectionAuthoritiesOperation, {
      path: { environmentId: this.environmentId, connectionId },
      ...options,
    })
  }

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

  assignReviewer(
    connectionId: string,
    externalSubjectId: string,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorityRecord> {
    return this.transport.execute(assignConnectionReviewerOperation, {
      path: { environmentId: this.environmentId, connectionId },
      body: { externalSubjectId },
      ...options,
    })
  }

  revokeAccess(
    connectionId: string,
    authorizationId: string,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorityRecord> {
    return this.transport.execute(revokeConnectionAccessOperation, {
      path: {
        environmentId: this.environmentId,
        connectionId,
        authorizationId,
      },
      ...options,
    })
  }

  revokeReviewer(
    connectionId: string,
    authorizationId: string,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorityRecord> {
    return this.transport.execute(revokeConnectionReviewerOperation, {
      path: {
        environmentId: this.environmentId,
        connectionId,
        authorizationId,
      },
      ...options,
    })
  }

  revoke(
    connectionId: string,
    options: RequestOptions = {}
  ): Promise<Connection> {
    return this.transport.execute(revokeSharedConnectionOperation, {
      path: { environmentId: this.environmentId, connectionId },
      ...options,
    })
  }
}

class AuditEvents {
  constructor(
    private readonly environmentId: string,
    private readonly transport: ServerTransport
  ) {}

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
 * Backend client for administering shared Connections and reading audit events
 * in one Environment, with an Operator session.
 *
 * The session cookie comes from a signed-in workspace administrator; it is not
 * an API key and is only valid for as long as that session.
 *
 * @example
 * const operator = new LineaOperator({
 *   environmentId: "8f1d6a52-3c1e-4d1b-b6a5-0d9a7f2c4e31",
 *   sessionCookie,
 * })
 * const page = await operator.connections.list()
 */
export class LineaOperator {
  readonly connections: Connections
  readonly auditEvents: AuditEvents

  constructor(options: LineaOperatorOptions) {
    assertServerRuntime("LineaOperator", options)
    const transport = new ServerTransport(resolveBaseUrl(options.baseUrl), {
      sessionCookie: sessionCookieValue(options.sessionCookie),
    })
    this.connections = new Connections(options.environmentId, transport)
    this.auditEvents = new AuditEvents(options.environmentId, transport)
  }
}
