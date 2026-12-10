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
import { ServerTransport } from "./transport.js"

/** Cookie-authenticated Connection admin. Pass the workspace session cookie, not
 * an API key. Import from `@linealabs/sdk/server` only — never construct this
 * in a browser bundle. */
export type LineaConnectionAdminClientOptions = {
  environmentId: string
  /** Workspace session cookie. Not an API key. */
  sessionCookie: string
  /** API origin without `/v1`. Defaults to `https://api.getlinea.app`. */
  baseUrl?: string
}

/** Manages Connections with a workspace session cookie. Server-only. */
export class LineaConnectionAdminClient {
  private readonly environmentId: string
  private readonly transport: ServerTransport
  constructor(options: LineaConnectionAdminClientOptions) {
    this.environmentId = options.environmentId
    this.transport = new ServerTransport(resolveBaseUrl(options.baseUrl), {
      sessionCookie: options.sessionCookie,
    })
  }
  /** Lists Connections in this Environment. */
  listConnections(): Promise<Connection[]> {
    return this.transport.execute(listEnvironmentConnectionsOperation, {
      path: { environmentId: this.environmentId },
    })
  }
  /** Creates a GitHub App installation Connection. */
  createGithubInstallation(
    input: CreateGithubInstallationConnection
  ): Promise<Connection> {
    return this.transport.execute(createGithubInstallationConnectionOperation, {
      path: { environmentId: this.environmentId },
      body: input,
    })
  }
  /** Lists who can use or review a Connection. */
  getAuthorities(connectionId: string): Promise<ConnectionAuthorities> {
    return this.transport.execute(getConnectionAuthoritiesOperation, {
      path: { environmentId: this.environmentId, connectionId },
    })
  }
  /** Grants an external subject access to a Connection. */
  grantAccess(
    connectionId: string,
    externalSubjectId: string
  ): Promise<ConnectionAuthorityRecord> {
    return this.transport.execute(grantConnectionAccessOperation, {
      path: { environmentId: this.environmentId, connectionId },
      body: { externalSubjectId },
    })
  }
  /** Assigns an external subject as a Connection reviewer. */
  assignReviewer(
    connectionId: string,
    externalSubjectId: string
  ): Promise<ConnectionAuthorityRecord> {
    return this.transport.execute(assignConnectionReviewerOperation, {
      path: { environmentId: this.environmentId, connectionId },
      body: { externalSubjectId },
    })
  }
  /** Revokes a subject's access grant. */
  revokeAccess(
    connectionId: string,
    authorizationId: string
  ): Promise<ConnectionAuthorityRecord> {
    return this.transport.execute(revokeConnectionAccessOperation, {
      path: {
        environmentId: this.environmentId,
        connectionId,
        authorizationId,
      },
    })
  }
  /** Revokes a subject's reviewer grant. */
  revokeReviewer(
    connectionId: string,
    authorizationId: string
  ): Promise<ConnectionAuthorityRecord> {
    return this.transport.execute(revokeConnectionReviewerOperation, {
      path: {
        environmentId: this.environmentId,
        connectionId,
        authorizationId,
      },
    })
  }
  /** Revokes the shared Connection itself. */
  revokeConnection(connectionId: string): Promise<Connection> {
    return this.transport.execute(revokeSharedConnectionOperation, {
      path: { environmentId: this.environmentId, connectionId },
    })
  }
  /** Pages workspace connector audit events for this Environment. */
  listAuditEvents(
    query: Partial<PaginationQuery> = {}
  ): Promise<PaginatedResponse<OperatorConnectorAuditEvent>> {
    return this.transport.execute(listWorkspaceConnectorAuditEventsOperation, {
      query: { ...query, environmentId: this.environmentId },
    })
  }
}
