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
  Conversation,
  CreateEnvironmentConversation,
  ExternalSubject,
  OperatorConnectorAuditEvent,
  ProvisionExternalSubject,
  Execution,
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
import type {
  IdempotencyOptions,
  RequestOptions,
} from "../http/request-control.js"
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

/**
 * Options for `LineaEnvironment`: the `environmentId`, an
 * `environmentKey(...)` credential and an optional `baseUrl`.
 */
export type LineaEnvironmentOptions = ServerOnlyOptions & {
  environmentId: string
  environmentKey: EnvironmentKey
  baseUrl?: string
}

function idempotencyKey(options: IdempotencyOptions): string {
  return options.idempotencyKey ?? crypto.randomUUID()
}

class Subjects {
  constructor(
    private readonly environmentId: string,
    private readonly transport: ServerTransport
  ) {}

  provision(
    input: ProvisionExternalSubject,
    options: RequestOptions = {}
  ): Promise<ExternalSubject> {
    return this.transport.execute(provisionEnvironmentSubjectOperation, {
      path: { environmentId: this.environmentId },
      body: input,
      ...options,
    })
  }
}

class Conversations {
  constructor(
    private readonly environmentId: string,
    private readonly transport: ServerTransport
  ) {}

  create(
    input: CreateEnvironmentConversation,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<Conversation> {
    return this.transport.execute(createEnvironmentConversationOperation, {
      path: { environmentId: this.environmentId },
      body: input,
      ...options,
      idempotencyKey: idempotencyKey(options),
    })
  }

  list(
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<Conversation>> {
    return this.transport.execute(listEnvironmentConversationsOperation, {
      path: { environmentId: this.environmentId },
      query,
      ...options,
    })
  }

  get(
    conversationId: string,
    options: RequestOptions = {}
  ): Promise<Conversation> {
    return this.transport.execute(getEnvironmentConversationOperation, {
      path: { environmentId: this.environmentId, conversationId },
      ...options,
    })
  }
}

class Executions {
  constructor(
    private readonly environmentId: string,
    private readonly transport: ServerTransport
  ) {}

  start(
    input: StartEnvironmentExecution,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<Execution> {
    return this.transport.execute(startEnvironmentExecutionOperation, {
      path: { environmentId: this.environmentId },
      body: input,
      ...options,
      idempotencyKey: idempotencyKey(options),
    })
  }

  get(executionId: string, options: RequestOptions = {}): Promise<Execution> {
    return this.transport.execute(getEnvironmentExecutionOperation, {
      path: { executionId },
      ...options,
    })
  }

  wait(executionId: string, options: WaitOptions = {}): Promise<Execution> {
    return waitUntilFinished(
      executionId,
      (signal) => this.get(executionId, { signal }),
      (execution) => execution.status,
      options
    )
  }

  cancel(
    executionId: string,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<Execution> {
    return this.transport.execute(cancelEnvironmentExecutionOperation, {
      path: { executionId },
      ...options,
      idempotencyKey: idempotencyKey(options),
    })
  }
}

class WebhookDeliveries {
  constructor(
    private readonly environmentId: string,
    private readonly transport: ServerTransport
  ) {}

  list(
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<ReceivedWebhookDelivery>> {
    return this.transport.execute(listReceivedDeliveries, {
      path: { environmentId: this.environmentId },
      query,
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
    return this.transport.execute(
      listEnvironmentConnectorAuditEventsOperation,
      { path: { environmentId: this.environmentId }, query, ...options }
    )
  }
}

/**
 * Server-side client for one Environment, authenticated with an Environment
 * key. Use it from your backend to provision subjects, open Conversations,
 * start and wait for Executions, and read webhook deliveries and audit events.
 * Never ship the key to a browser.
 */
export class LineaEnvironment {
  readonly subjects: Subjects
  readonly conversations: Conversations
  readonly executions: Executions
  readonly webhookDeliveries: WebhookDeliveries
  readonly auditEvents: AuditEvents

  constructor(options: LineaEnvironmentOptions) {
    assertServerRuntime("LineaEnvironment", options)
    const transport = new ServerTransport(
      resolveBaseUrl(options.baseUrl),
      options.environmentKey.value
    )
    this.subjects = new Subjects(options.environmentId, transport)
    this.conversations = new Conversations(options.environmentId, transport)
    this.executions = new Executions(options.environmentId, transport)
    this.webhookDeliveries = new WebhookDeliveries(
      options.environmentId,
      transport
    )
    this.auditEvents = new AuditEvents(options.environmentId, transport)
  }
}
