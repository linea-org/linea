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
export type LineaConnectionAdminClientOptions = ServerOnlyOptions & {
  environmentId: string
  sessionCookie: string
  baseUrl?: string
}
export class LineaConnectionAdminClient {
  private readonly environmentId: string
  private readonly transport: ServerTransport
  constructor(options: LineaConnectionAdminClientOptions) {
    assertServerRuntime("LineaConnectionAdminClient", options)
    this.environmentId = options.environmentId
    this.transport = new ServerTransport(resolveBaseUrl(options.baseUrl), {
      sessionCookie: sessionCookieValue(options.sessionCookie),
    })
  }
  listConnections(options: RequestOptions = {}): Promise<Connection[]> {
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
  revokeConnection(
    connectionId: string,
    options: RequestOptions = {}
  ): Promise<Connection> {
    return this.transport.execute(revokeSharedConnectionOperation, {
      path: { environmentId: this.environmentId, connectionId },
      ...options,
    })
  }
  listAuditEvents(
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<OperatorConnectorAuditEvent>> {
    return this.transport.execute(listWorkspaceConnectorAuditEventsOperation, {
      query: { ...query, environmentId: this.environmentId },
      ...options,
    })
  }
}
