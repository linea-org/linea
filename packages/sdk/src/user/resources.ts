import type { z } from "zod"
import {
  createEndUserConversationOperation,
  createEndUserMessageOperation,
  decideEndUserApprovalRequestOperation,
  getConnectionAuthorizationOperation,
  getConnectionOperation,
  getEndUserApprovalRequestOperation,
  getEndUserConversationOperation,
  getEndUserExecutionOperation,
  launchConnectionAuthorizationOperation,
  listConnectionUsesOperation,
  listConnectionsOperation,
  listEndUserApprovalRequestsOperation,
  listEndUserConnectorAuditEventsOperation,
  listEndUserConversationsOperation,
  listEndUserMessagesOperation,
  listPendingActionIntentsOperation,
  revokeConnectionOperation,
  startConnectionAuthorizationOperation,
  startConnectionScopeUpgradeOperation,
  startEndUserExecutionOperation,
} from "@linealabs/protocol/operations"
import type {
  ApprovalDecision,
  ApprovalRequest,
  Connection,
  ConnectionAuthorization,
  ConnectionAuthorizationResponse,
  ConnectionsResponse,
  ConnectionUse,
  Conversation,
  CreateEndUserConversation,
  CreateMessage,
  DecideApprovalRequest,
  EndUserConnectorAuditEvent,
  Execution,
  LaunchConnectionAuthorization,
  ListApprovalRequestsQuery,
  ListConnectionsQuery,
  ListConnectionUsesQuery,
  ListPendingActionIntentsQuery,
  Message,
  PendingActionIntent,
  StartConnectionAuthorization,
  StartConnectionScopeUpgrade,
  StartEndUserExecution,
} from "@linealabs/protocol/resources"
import type {
  PaginatedResponse,
  PaginationQuery,
} from "@linealabs/protocol/shared"
import type {
  IdempotencyOptions,
  RequestOptions,
} from "../http/request-control.js"
import { ExecutionHandle } from "./execution-handle.js"
import { openConnectionAuthorization } from "./open-connection-authorization.js"

export type QueryValue = string | number | readonly string[] | undefined

export type UserCall<T> = {
  method: string
  path: string
  body?: unknown
  schema: z.ZodType<T>
  query?: Record<string, QueryValue>
  idempotencyKey?: string
  options?: RequestOptions
}

/** What the resources need from the user: one authorized JSON call, and a fresh idempotency key. */
export type UserRequests = {
  json<T>(call: UserCall<T>): Promise<T>
  idempotencyKey(options: IdempotencyOptions): string
}

function path(template: string, name: string, value: string): string {
  return template.replace(`{${name}}`, encodeURIComponent(value))
}

export class Conversations {
  constructor(private readonly requests: UserRequests) {}

  async create(
    input: CreateEndUserConversation,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<Conversation> {
    const body = createEndUserConversationOperation.request.body.parse(input)
    return this.requests.json({
      method: createEndUserConversationOperation.method,
      path: createEndUserConversationOperation.path,
      body,
      schema: createEndUserConversationOperation.response.body,
      idempotencyKey: this.requests.idempotencyKey(options),
      options,
    })
  }

  async list(
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<Conversation>> {
    const parsed = listEndUserConversationsOperation.request.query.parse(query)
    return this.requests.json({
      method: listEndUserConversationsOperation.method,
      path: listEndUserConversationsOperation.path,
      schema: listEndUserConversationsOperation.response.body,
      query: parsed,
      options,
    })
  }

  async get(
    conversationId: string,
    options: RequestOptions = {}
  ): Promise<Conversation> {
    return this.requests.json({
      method: getEndUserConversationOperation.method,
      path: path(
        getEndUserConversationOperation.path,
        "conversationId",
        conversationId
      ),
      schema: getEndUserConversationOperation.response.body,
      options,
    })
  }
}

export class Messages {
  constructor(private readonly requests: UserRequests) {}

  async create(
    conversationId: string,
    input: CreateMessage,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<Message> {
    const body = createEndUserMessageOperation.request.body.parse(input)
    return this.requests.json({
      method: createEndUserMessageOperation.method,
      path: path(
        createEndUserMessageOperation.path,
        "conversationId",
        conversationId
      ),
      body,
      schema: createEndUserMessageOperation.response.body,
      idempotencyKey: this.requests.idempotencyKey(options),
      options,
    })
  }

  async list(
    conversationId: string,
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<Message>> {
    const parsed = listEndUserMessagesOperation.request.query.parse(query)
    return this.requests.json({
      method: listEndUserMessagesOperation.method,
      path: path(
        listEndUserMessagesOperation.path,
        "conversationId",
        conversationId
      ),
      schema: listEndUserMessagesOperation.response.body,
      query: parsed,
      options,
    })
  }
}

export class Executions {
  constructor(private readonly requests: UserRequests) {}

  async start(
    input: StartEndUserExecution,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<ExecutionHandle> {
    const body = startEndUserExecutionOperation.request.body.parse(input)
    const execution = await this.requests.json({
      method: startEndUserExecutionOperation.method,
      path: startEndUserExecutionOperation.path,
      body,
      schema: startEndUserExecutionOperation.response.body,
      idempotencyKey: this.requests.idempotencyKey(options),
      options,
    })
    return this.handle(execution)
  }

  async get(
    executionId: string,
    options: RequestOptions = {}
  ): Promise<ExecutionHandle> {
    return this.handle(await this.read(executionId, options))
  }

  private read(
    executionId: string,
    options?: RequestOptions
  ): Promise<Execution> {
    return this.requests.json({
      method: getEndUserExecutionOperation.method,
      path: path(getEndUserExecutionOperation.path, "executionId", executionId),
      schema: getEndUserExecutionOperation.response.body,
      options,
    })
  }

  private handle(execution: Execution): ExecutionHandle {
    return new ExecutionHandle(execution, (executionId, options) =>
      this.read(executionId, options)
    )
  }
}

export class ApprovalRequests {
  constructor(private readonly requests: UserRequests) {}

  async list(
    query: Partial<ListApprovalRequestsQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<ApprovalRequest>> {
    const parsed =
      listEndUserApprovalRequestsOperation.request.query.parse(query)
    return this.requests.json({
      method: listEndUserApprovalRequestsOperation.method,
      path: listEndUserApprovalRequestsOperation.path,
      schema: listEndUserApprovalRequestsOperation.response.body,
      query: parsed,
      options,
    })
  }

  async get(
    approvalRequestId: string,
    options: RequestOptions = {}
  ): Promise<ApprovalRequest> {
    return this.requests.json({
      method: getEndUserApprovalRequestOperation.method,
      path: path(
        getEndUserApprovalRequestOperation.path,
        "approvalRequestId",
        approvalRequestId
      ),
      schema: getEndUserApprovalRequestOperation.response.body,
      options,
    })
  }

  async decide(
    approvalRequestId: string,
    input: DecideApprovalRequest,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<ApprovalDecision> {
    const body = decideEndUserApprovalRequestOperation.request.body.parse(input)
    return this.requests.json({
      method: decideEndUserApprovalRequestOperation.method,
      path: path(
        decideEndUserApprovalRequestOperation.path,
        "approvalRequestId",
        approvalRequestId
      ),
      body,
      schema: decideEndUserApprovalRequestOperation.response.body,
      idempotencyKey: this.requests.idempotencyKey(options),
      options,
    })
  }
}

export class PendingActionIntents {
  constructor(private readonly requests: UserRequests) {}

  async list(
    query: Partial<ListPendingActionIntentsQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<PendingActionIntent>> {
    const parsed = listPendingActionIntentsOperation.request.query.parse(query)
    return this.requests.json({
      method: listPendingActionIntentsOperation.method,
      path: listPendingActionIntentsOperation.path,
      schema: listPendingActionIntentsOperation.response.body,
      query: parsed,
      options,
    })
  }
}

export class AuditEvents {
  constructor(private readonly requests: UserRequests) {}

  async list(
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<EndUserConnectorAuditEvent>> {
    const parsed =
      listEndUserConnectorAuditEventsOperation.request.query.parse(query)
    return this.requests.json({
      method: listEndUserConnectorAuditEventsOperation.method,
      path: listEndUserConnectorAuditEventsOperation.path,
      schema: listEndUserConnectorAuditEventsOperation.response.body,
      query: parsed,
      options,
    })
  }
}

export class Connections {
  constructor(private readonly requests: UserRequests) {}

  async startAuthorization(
    input: StartConnectionAuthorization,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorizationResponse> {
    const body = startConnectionAuthorizationOperation.request.body.parse(input)
    return this.requests.json({
      method: startConnectionAuthorizationOperation.method,
      path: startConnectionAuthorizationOperation.path,
      body,
      schema: startConnectionAuthorizationOperation.response.body,
      options,
    })
  }

  async launchAuthorization(
    authorizationId: string,
    input: LaunchConnectionAuthorization,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorizationResponse> {
    const body =
      launchConnectionAuthorizationOperation.request.body.parse(input)
    return this.requests.json({
      method: launchConnectionAuthorizationOperation.method,
      path: path(
        launchConnectionAuthorizationOperation.path,
        "authorizationId",
        authorizationId
      ),
      body,
      schema: launchConnectionAuthorizationOperation.response.body,
      options,
    })
  }

  /** Requires a user-opened popup, a same-origin returnUri, and an opener policy allowing cross-origin popups. */
  async openAuthorization(
    authorization: ConnectionAuthorizationResponse,
    popup: Window
  ): Promise<void> {
    return openConnectionAuthorization(authorization, popup, (input) =>
      this.launchAuthorization(authorization.authorizationId, input)
    )
  }

  async getAuthorization(
    authorizationId: string,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorization> {
    return this.requests.json({
      method: getConnectionAuthorizationOperation.method,
      path: path(
        getConnectionAuthorizationOperation.path,
        "authorizationId",
        authorizationId
      ),
      schema: getConnectionAuthorizationOperation.response.body,
      options,
    })
  }

  async list(
    query: Partial<ListConnectionsQuery> = {},
    options: RequestOptions = {}
  ): Promise<ConnectionsResponse> {
    const parsed = listConnectionsOperation.request.query.parse(query)
    return this.requests.json({
      method: listConnectionsOperation.method,
      path: listConnectionsOperation.path,
      schema: listConnectionsOperation.response.body,
      query: parsed,
      options,
    })
  }

  async get(
    connectionId: string,
    options: RequestOptions = {}
  ): Promise<Connection> {
    return this.requests.json({
      method: getConnectionOperation.method,
      path: path(getConnectionOperation.path, "connectionId", connectionId),
      schema: getConnectionOperation.response.body,
      options,
    })
  }

  async startScopeUpgrade(
    connectionId: string,
    input: StartConnectionScopeUpgrade,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorizationResponse> {
    const body = startConnectionScopeUpgradeOperation.request.body.parse(input)
    return this.requests.json({
      method: startConnectionScopeUpgradeOperation.method,
      path: path(
        startConnectionScopeUpgradeOperation.path,
        "connectionId",
        connectionId
      ),
      body,
      schema: startConnectionScopeUpgradeOperation.response.body,
      options,
    })
  }

  async listUses(
    connectionId: string,
    query: Partial<ListConnectionUsesQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<ConnectionUse>> {
    const parsed = listConnectionUsesOperation.request.query.parse(query)
    return this.requests.json({
      method: listConnectionUsesOperation.method,
      path: path(
        listConnectionUsesOperation.path,
        "connectionId",
        connectionId
      ),
      schema: listConnectionUsesOperation.response.body,
      query: parsed,
      options,
    })
  }

  async revoke(
    connectionId: string,
    options: RequestOptions = {}
  ): Promise<Connection> {
    return this.requests.json({
      method: revokeConnectionOperation.method,
      path: path(revokeConnectionOperation.path, "connectionId", connectionId),
      schema: revokeConnectionOperation.response.body,
      options,
    })
  }
}
