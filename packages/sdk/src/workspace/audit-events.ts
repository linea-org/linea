import { listWorkspaceConnectorAuditEventsOperation } from "@linealabs/protocol/operations"
import type {
  OperatorConnectorAuditEvent,
  WorkspaceConnectorAuditQuery,
} from "@linealabs/protocol/resources"
import type { PaginatedResponse } from "@linealabs/protocol/shared"
import type { ServerTransport } from "../server/transport.js"

/** Workspace connector audit helpers on `linea.auditEvents`. */
export class AuditEvents {
  constructor(private readonly transport: ServerTransport) {}

  /** Pages workspace connector audit events. */
  list(
    query: Partial<WorkspaceConnectorAuditQuery> = {}
  ): Promise<PaginatedResponse<OperatorConnectorAuditEvent>> {
    return this.transport.execute(listWorkspaceConnectorAuditEventsOperation, {
      path: {},
      query,
    })
  }
}
