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
import { waitUntilFinished, type WaitOptions } from "../wait-until-finished.js"
import type { EnvironmentKey } from "./credentials.js"
import { ServerTransport } from "./transport.js"

const listReceivedDeliveries = {
  ...listWebhookDeliveriesOperation,
  response: {
    ...listWebhookDeliveriesOperation.response,
    body: paginatedResponseSchema(receivedDeliverySchema),
  },
}

/** Options for `LineaEnvironmentClient`. `environmentKey` must be branded with
 * `environmentKey()` — a raw `lin_env_...` string will not type-check. */
export type LineaEnvironmentClientOptions = {
  environmentId: string
  environmentKey: EnvironmentKey
  /** API origin without `/v1`. Defaults to `https://api.getlinea.app`. */
  baseUrl?: string
}

/** Optional idempotency key for writes. The client generates a UUID when omitted. */
export type IdempotencyOptions = {
  idempotencyKey?: string
}

function idempotencyKey(options: IdempotencyOptions): string {
  return options.idempotencyKey ?? crypto.randomUUID()
}

/** Starts production runs with an Environment key (`lin_env_...`). Server-only:
 * never construct this from a browser bundle. Retries GET and idempotent
 * writes via `ServerTransport`. */
export class LineaEnvironmentClient {
  private readonly environmentId: string
  private readonly transport: ServerTransport

  constructor(options: LineaEnvironmentClientOptions) {
    this.environmentId = options.environmentId
    this.transport = new ServerTransport(
      resolveBaseUrl(options.baseUrl),
      options.environmentKey.value
    )
  }

  /** Creates or updates an external subject in this Environment. */
  provisionSubject(
    input: ProvisionExternalSubject
  ): Promise<ExternalSubjectProjection> {
    return this.transport.execute(provisionEnvironmentSubjectOperation, {
      path: { environmentId: this.environmentId },
      body: input,
    })
  }

  /** Opens a conversation that later executions can attach to. */
  createConversation(
    input: CreateEnvironmentConversation,
    options: IdempotencyOptions = {}
  ): Promise<ConversationProjection> {
    return this.transport.execute(createEnvironmentConversationOperation, {
      path: { environmentId: this.environmentId },
      body: input,
      idempotencyKey: idempotencyKey(options),
    })
  }

  /** Pages conversations in this Environment. */
  listConversations(
    query: Partial<PaginationQuery> = {}
  ): Promise<PaginatedResponse<ConversationProjection>> {
    return this.transport.execute(listEnvironmentConversationsOperation, {
      path: { environmentId: this.environmentId },
      query,
    })
  }

  /** Loads one conversation by id. */
  getConversation(conversationId: string): Promise<ConversationProjection> {
    return this.transport.execute(getEnvironmentConversationOperation, {
      path: { environmentId: this.environmentId, conversationId },
    })
  }

  /** Starts a production execution. Pass `idempotencyKey` to retry the same start. */
  startExecution(
    input: StartEnvironmentExecution,
    options: IdempotencyOptions = {}
  ): Promise<PublicExecution> {
    return this.transport.execute(startEnvironmentExecutionOperation, {
      path: { environmentId: this.environmentId },
      body: input,
      idempotencyKey: idempotencyKey(options),
    })
  }

  /** Loads one execution by id. */
  getExecution(executionId: string): Promise<PublicExecution> {
    return this.transport.execute(getEnvironmentExecutionOperation, {
      path: { executionId },
    })
  }

  /** Polls until the execution is succeeded, failed, or cancelled. */
  waitForExecution(
    executionId: string,
    options: WaitOptions = {}
  ): Promise<PublicExecution> {
    return waitUntilFinished(
      executionId,
      () => this.getExecution(executionId),
      (execution) => execution.status,
      options
    )
  }

  /** Cancels a running execution. */
  cancelExecution(
    executionId: string,
    options: IdempotencyOptions = {}
  ): Promise<PublicExecution> {
    return this.transport.execute(cancelEnvironmentExecutionOperation, {
      path: { executionId },
      idempotencyKey: idempotencyKey(options),
    })
  }

  /** Lists deliveries for this Environment. Unknown event types have `envelope: null`. */
  listWebhookDeliveries(
    query: Partial<PaginationQuery> = {}
  ): Promise<PaginatedResponse<ReceivedWebhookDelivery>> {
    return this.transport.execute(listReceivedDeliveries, {
      path: { environmentId: this.environmentId },
      query,
    })
  }

  /** Pages connector audit events for this Environment. */
  listAuditEvents(
    query: Partial<PaginationQuery> = {}
  ): Promise<PaginatedResponse<OperatorConnectorAuditEvent>> {
    return this.transport.execute(
      listEnvironmentConnectorAuditEventsOperation,
      { path: { environmentId: this.environmentId }, query }
    )
  }
}
