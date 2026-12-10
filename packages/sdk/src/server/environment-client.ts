import {
  cancelEnvironmentExecutionOperation,
  createEnvironmentConversationOperation,
  getEnvironmentConversationOperation,
  getEnvironmentExecutionOperation,
  listEnvironmentConversationsOperation,
  listEnvironmentConnectorAuditEventsOperation,
  listWebhookDeliveriesOperation,
  provisionEnvironmentSubjectOperation,
  startEnvironmentExecutionOperation,
} from "@linealabs/protocol/operations"
import type {
  ConversationProjection,
  CreateEnvironmentConversation,
  ExternalSubjectProjection,
  OperatorConnectorAuditEvent,
  ProvisionExternalSubject,
  PublicExecution,
  StartEnvironmentExecution,
} from "@linealabs/protocol/resources"
import type {
  PaginatedResponse,
  PaginationQuery,
} from "@linealabs/protocol/shared"
import { paginatedResponseSchema } from "@linealabs/protocol/shared"
import {
  receivedDeliverySchema,
  type ReceivedWebhookDelivery,
} from "../events/received-webhook.js"
import { resolveBaseUrl } from "../http/base-url.js"
import type { RequestOptions } from "../http/request-control.js"
import { waitUntilFinished, type WaitOptions } from "../wait-until-finished.js"
import type { EnvironmentKey } from "./credentials.js"
import { assertServerRuntime, type ServerOnlyOptions } from "./server-only.js"
import { ServerTransport } from "./transport.js"

const listReceivedDeliveries = {
  ...listWebhookDeliveriesOperation,
  response: {
    ...listWebhookDeliveriesOperation.response,
    body: paginatedResponseSchema(receivedDeliverySchema),
  },
}

export type LineaEnvironmentClientOptions = ServerOnlyOptions & {
  environmentId: string
  environmentKey: EnvironmentKey
  baseUrl?: string
}

export type IdempotencyOptions = {
  idempotencyKey?: string
}

function idempotencyKey(options: IdempotencyOptions): string {
  return options.idempotencyKey ?? crypto.randomUUID()
}

export class LineaEnvironmentClient {
  private readonly environmentId: string
  private readonly transport: ServerTransport

  constructor(options: LineaEnvironmentClientOptions) {
    assertServerRuntime("LineaEnvironmentClient", options)
    this.environmentId = options.environmentId
    this.transport = new ServerTransport(
      resolveBaseUrl(options.baseUrl),
      options.environmentKey.value
    )
  }

  provisionSubject(
    input: ProvisionExternalSubject,
    options: RequestOptions = {}
  ): Promise<ExternalSubjectProjection> {
    return this.transport.execute(provisionEnvironmentSubjectOperation, {
      path: { environmentId: this.environmentId },
      body: input,
      ...options,
    })
  }

  createConversation(
    input: CreateEnvironmentConversation,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<ConversationProjection> {
    return this.transport.execute(createEnvironmentConversationOperation, {
      path: { environmentId: this.environmentId },
      body: input,
      ...options,
      idempotencyKey: idempotencyKey(options),
    })
  }

  listConversations(
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<ConversationProjection>> {
    return this.transport.execute(listEnvironmentConversationsOperation, {
      path: { environmentId: this.environmentId },
      query,
      ...options,
    })
  }

  getConversation(
    conversationId: string,
    options: RequestOptions = {}
  ): Promise<ConversationProjection> {
    return this.transport.execute(getEnvironmentConversationOperation, {
      path: { environmentId: this.environmentId, conversationId },
      ...options,
    })
  }

  startExecution(
    input: StartEnvironmentExecution,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<PublicExecution> {
    return this.transport.execute(startEnvironmentExecutionOperation, {
      path: { environmentId: this.environmentId },
      body: input,
      ...options,
      idempotencyKey: idempotencyKey(options),
    })
  }

  getExecution(
    executionId: string,
    options: RequestOptions = {}
  ): Promise<PublicExecution> {
    return this.transport.execute(getEnvironmentExecutionOperation, {
      path: { executionId },
      ...options,
    })
  }

  waitForExecution(
    executionId: string,
    options: WaitOptions = {}
  ): Promise<PublicExecution> {
    return waitUntilFinished(
      executionId,
      (signal) => this.getExecution(executionId, { signal }),
      (execution) => execution.status,
      options
    )
  }

  cancelExecution(
    executionId: string,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<PublicExecution> {
    return this.transport.execute(cancelEnvironmentExecutionOperation, {
      path: { executionId },
      ...options,
      idempotencyKey: idempotencyKey(options),
    })
  }

  listWebhookDeliveries(
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<ReceivedWebhookDelivery>> {
    return this.transport.execute(listReceivedDeliveries, {
      path: { environmentId: this.environmentId },
      query,
      ...options,
    })
  }

  listAuditEvents(
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<OperatorConnectorAuditEvent>> {
    return this.transport.execute(
      listEnvironmentConnectorAuditEventsOperation,
      { path: { environmentId: this.environmentId }, query, ...options }
    )
  }
}
