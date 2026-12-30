import {
  cancelEnvironmentExecutionOperation,
  createEnvironmentConversationOperation,
  getEnvironmentConversationOperation,
  getEnvironmentExecutionOperation,
  listEnvironmentConversationsOperation,
  listEnvironmentMessagesOperation,
  listEnvironmentConnectorAuditEventsOperation,
  listWebhookDeliveriesOperation,
  provisionEnvironmentSubjectOperation,
  startEnvironmentExecutionOperation,
} from "@linealabs/protocol/operations"
import type {
  Conversation,
  CreateEnvironmentConversation,
  ExternalSubject,
  Message,
  OperatorConnectorAuditEvent,
  ProvisionExternalSubject,
  Execution,
  StartEnvironmentExecution,
} from "@linealabs/protocol/resources"
import type {
  JsonValue,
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
 * The `environmentId`, an {@link environmentKey} and an optional `baseUrl` for
 * a {@link LineaEnvironment}.
 */
export type LineaEnvironmentOptions = ServerOnlyOptions & {
  environmentId: string
  environmentKey: EnvironmentKey
  baseUrl?: string
}

/**
 * What `agents.start` and `agents.run` send with an Agent id. Give the shape of
 * the Agent's input contract as the type argument to have `input` checked.
 */
export type StartAgent<Input extends object = Record<string, unknown>> = {
  externalSubjectId: string
  input: Input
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

class Messages {
  constructor(
    private readonly environmentId: string,
    private readonly transport: ServerTransport
  ) {}

  /**
   * Lists the Messages of a Conversation, in `sequence` order. The first page
   * holds the newest ones; pass `nextCursor` as `cursor` for older ones.
   */
  list(
    conversationId: string,
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<Message>> {
    return this.transport.execute(listEnvironmentMessagesOperation, {
      path: { environmentId: this.environmentId, conversationId },
      query,
      ...options,
    })
  }
}

class Executions {
  constructor(
    private readonly environmentId: string,
    private readonly transport: ServerTransport
  ) {}

  /**
   * Starts an Execution of a Workflow for an External Subject. It returns at
   * once; use `wait` or webhooks to learn the result. Passing an `agentId`
   * starts an Agent, which `agents.start` does with a typed input.
   *
   * Ids must be UUIDs, and the Workflow must be bound to this Environment. The
   * External Subject id is the one `subjects.provision` returns.
   *
   * A random `idempotencyKey` is used if you pass none. It covers the retries
   * inside this call, not a second call: to start exactly once per intent, such
   * as across a process restart, pass the same key built from that intent.
   *
   * @throws {LineaApiError} The call was rejected, for example
   * `validation_failed` or `workflow_binding_not_found`.
   *
   * @see {@link StartEnvironmentExecution}
   */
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

  /**
   * Polls until the Execution succeeds, fails or is cancelled. A paused
   * Execution keeps waiting.
   *
   * @throws {LineaTimeoutError} The Execution is still unfinished after
   * `timeoutMs`; the default is five minutes.
   *
   * @example
   * const finished = await environment.executions.wait(run.id, { timeoutMs: 60_000 })
   */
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

class Agents {
  constructor(private readonly executions: Executions) {}

  /**
   * Starts an Execution of a deployed Agent for an External Subject. It returns
   * at once; `run` also waits for the result. A Workflow is started with
   * `executions.start` instead.
   *
   * The SDK cannot read the Agent's input contract, so pass its shape as the
   * type argument to have TypeScript check `input`. Without one, `input` is a
   * `Record<string, unknown>`. The API checks it against the contract either
   * way. A random `idempotencyKey` is used if you pass none; to start exactly
   * once per intent, pass your own, as `executions.start` describes.
   *
   * @throws {LineaApiError} The call was rejected, for example
   * `validation_failed` when `input` does not match the contract.
   *
   * @example
   * type ReviewInput = { repository: string }
   * const started = await environment.agents.start<ReviewInput>(
   *   "5f0c8c4e-8b1a-4f3b-9d55-2a6c1c0e7a10",
   *   { externalSubjectId: subject.id, input: { repository: "acme/demo" } }
   * )
   */
  start<Input extends object = Record<string, unknown>>(
    agentId: string,
    { externalSubjectId, input }: StartAgent<NoInfer<Input>>,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<Execution> {
    return this.executions.start(
      {
        agentId,
        externalSubjectId,
        input: input as Record<string, JsonValue>,
      },
      options
    )
  }

  /**
   * Starts an Agent and polls until the Execution succeeds, fails or is
   * cancelled. A paused Execution keeps waiting. Check `status`: a failed or
   * cancelled Execution is returned, not thrown.
   *
   * `timeoutMs` (default five minutes) covers the start and the wait, and
   * `signal` stops both. Neither cancels the Execution. Pass your own
   * `idempotencyKey` to repeat a call safely if the start itself fails.
   *
   * @throws {LineaTimeoutError} The Execution started but is still unfinished
   * after `timeoutMs`; its `executionId` can be passed to `executions.wait`.
   * @throws {LineaNetworkError} The start got no answer within `timeoutMs`.
   *
   * @example
   * const finished = await environment.agents.run<ReviewInput>(agentId, {
   *   externalSubjectId: subject.id,
   *   input: { repository: "acme/demo" },
   * })
   * if (finished.status === "succeeded") console.log(finished.output)
   */
  async run<Input extends object = Record<string, unknown>>(
    agentId: string,
    agent: StartAgent<NoInfer<Input>>,
    {
      idempotencyKey,
      intervalMs,
      timeoutMs = 300_000,
      signal,
    }: IdempotencyOptions & WaitOptions = {}
  ): Promise<Execution> {
    const deadline = Date.now() + timeoutMs
    const started = await this.start<Input>(agentId, agent, {
      idempotencyKey,
      signal,
      timeoutMs,
    })
    return this.executions.wait(started.id, {
      intervalMs,
      signal,
      timeoutMs: deadline - Date.now(),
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
 * Backend client for one Environment, using an Environment key. Provision your
 * users, open Conversations and read their Messages, start Agents and Workflows
 * and read webhook deliveries and audit events.
 *
 * Server-only: never ship the key to a browser or device.
 *
 * @example
 * const environment = new LineaEnvironment({
 *   environmentId: "8f1d6a52-3c1e-4d1b-b6a5-0d9a7f2c4e31",
 *   environmentKey: environmentKey(process.env.LINEA_ENVIRONMENT_KEY!),
 *   baseUrl: "https://api.getlinea.app",
 * })
 * const subject = await environment.subjects.provision({ issuerSubject: "user_123" })
 * const run = await environment.executions.start({
 *   workflowId: "5f0c8c4e-8b1a-4f3b-9d55-2a6c1c0e7a10",
 *   externalSubjectId: subject.id,
 *   input: { ticketId: "T-123" },
 * })
 */
export class LineaEnvironment {
  readonly subjects: Subjects
  readonly conversations: Conversations
  readonly messages: Messages
  readonly executions: Executions
  readonly agents: Agents
  readonly webhookDeliveries: WebhookDeliveries
  readonly auditEvents: AuditEvents

  constructor(options: LineaEnvironmentOptions) {
    assertServerRuntime("LineaEnvironment", options)
    const transport = new ServerTransport(
      resolveBaseUrl(options.baseUrl),
      options.environmentKey.value,
      options.fetch
    )
    this.subjects = new Subjects(options.environmentId, transport)
    this.conversations = new Conversations(options.environmentId, transport)
    this.messages = new Messages(options.environmentId, transport)
    this.executions = new Executions(options.environmentId, transport)
    this.agents = new Agents(this.executions)
    this.webhookDeliveries = new WebhookDeliveries(
      options.environmentId,
      transport
    )
    this.auditEvents = new AuditEvents(options.environmentId, transport)
  }
}
