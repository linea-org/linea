import {
  publicErrorStatuses,
  type PublicErrorCode,
  type PublicIssue,
} from "@linealabs/protocol/errors"
import {
  cancelEnvironmentExecutionOperation,
  createEnvironmentConversationOperation,
  getEnvironmentConversationOperation,
  getEnvironmentExecutionOperation,
  listEnvironmentConnectorAuditEventsOperation,
  listEnvironmentConversationsOperation,
  listEnvironmentMessagesOperation,
  listWebhookDeliveriesOperation,
  provisionEnvironmentSubjectOperation,
  startEnvironmentExecutionOperation,
  type OperationDefinition,
} from "@linealabs/protocol/operations"
import type {
  Conversation,
  Execution,
  ExternalSubject,
  Message,
  StartEnvironmentExecution,
} from "@linealabs/protocol/resources"
import type { JsonValue } from "@linealabs/protocol/shared"
import {
  webhookEnvelopeSchema,
  type WebhookEnvelope,
} from "@linealabs/protocol/webhooks"
import type { z } from "zod"
import { formatIssuePath } from "./http/issue-path.js"
import { environmentKey } from "./server/credentials.js"
import { LineaEnvironment } from "./server/environment.js"
import { signTestWebhook, type SignedWebhook } from "./webhooks.js"

export type {
  StartEnvironmentExecution,
  WebhookEnvelope,
  SignedWebhook,
  LineaEnvironment,
  JsonValue,
}

/**
 * How a run started on the fake ends. A `paused` run waits for
 * `approve` or `reject`; `output` is what it returns once approved.
 */
export type FakeOutcome =
  | { status: "succeeded"; output?: JsonValue }
  | { status: "failed" }
  | { status: "paused"; output?: JsonValue }

/** Options for {@link createFakeEnvironment}. */
export type FakeEnvironmentOptions = {
  /** The one Environment the fake serves. A random UUID by default. */
  environmentId?: string
  /** Decides how each started run ends. By default it succeeds with a null output. */
  outcome?: (input: StartEnvironmentExecution) => FakeOutcome
  /** The secret the fake signs its webhooks with. A random one by default. */
  webhookSecret?: string
}

/** An in-memory Environment, made by {@link createFakeEnvironment}. */
export type FakeEnvironment = {
  /** A real {@link LineaEnvironment} whose requests are answered in memory. */
  readonly environment: LineaEnvironment
  readonly environmentId: string
  /** Pass as the `fetch` option of a `LineaEnvironment` your own code builds. */
  readonly fetch: typeof fetch
  /** The events a webhook endpoint would have received, oldest first. */
  readonly webhookEvents: readonly WebhookEnvelope[]
  /** The same events as signed requests, to send to your webhook handler. */
  readonly webhookRequests: readonly SignedWebhook[]
  /** The secret `webhookRequests` are signed with. */
  readonly webhookSecret: string
  /**
   * Approves a paused run, which then succeeds.
   *
   * @throws {Error} The run is not paused.
   */
  approve(executionId: string): void
  /**
   * Rejects a paused run, which then fails.
   *
   * @throws {Error} The run is not paused.
   */
  reject(executionId: string): void
}

type Run = {
  execution: Execution
  outputOnApproval: JsonValue
}

type Call<Operation extends OperationDefinition> = {
  path: z.output<Operation["request"]["path"]>
  query: z.output<Operation["request"]["query"]>
  body: z.output<Operation["request"]["body"]>
  idempotencyKey: string | undefined
}

type Route = {
  operation: OperationDefinition
  handle: (call: Call<OperationDefinition>) => unknown
}

class Rejection extends Error {
  constructor(
    readonly code: PublicErrorCode,
    message: string,
    readonly issues?: PublicIssue[]
  ) {
    super(message)
  }
}

function route<Operation extends OperationDefinition>(
  operation: Operation,
  handle: (
    call: Call<Operation>
  ) => z.input<Operation["response"]["body"]> | Response
): Route {
  return { operation, handle }
}

function matchPath(
  template: string,
  pathname: string
): Record<string, string> | undefined {
  const names = template.split("/")
  const parts = pathname.split("/")
  if (names.length !== parts.length) return undefined
  const values: Record<string, string> = {}
  for (const [index, name] of names.entries()) {
    const part = parts[index] ?? ""
    if (name.startsWith("{")) {
      values[name.slice(1, -1)] = decodeURIComponent(part)
    } else if (name !== part) return undefined
  }
  return values
}

function checked<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown
): z.output<Schema> {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const issues = result.error.issues.map(({ path, message }) => ({
    path: formatIssuePath(path),
    message,
  }))
  throw new Rejection(
    "validation_failed",
    `${issues[0]?.path || "request"}: ${issues[0]?.message}`,
    issues
  )
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

function notFound(): never {
  throw new Rejection("resource_not_found", "Resource not found")
}

const now = () => new Date().toISOString()

/**
 * Makes an in-memory Environment for tests: no server, network or key.
 *
 * Request input and responses are checked against the protocol schemas the real
 * client uses, so ids must be UUIDs and a subject must be provisioned before
 * it starts a run. Any Workflow or Agent id is accepted. A run with a
 * `conversationId` and an `input.prompt` adds that prompt to the Conversation's
 * Messages, and its `output` as the reply when that is a string. There are no
 * Connections or webhook endpoints, so audit events and deliveries are empty.
 *
 * @example
 * const fake = createFakeEnvironment({
 *   outcome: () => ({ status: "succeeded", output: "hello" }),
 * })
 * const subject = await fake.environment.subjects.provision({ issuerSubject: "user_1" })
 * const run = await fake.environment.executions.start({
 *   workflowId: crypto.randomUUID(),
 *   externalSubjectId: subject.id,
 *   input: {},
 * })
 * const finished = await fake.environment.executions.wait(run.id)
 */
export function createFakeEnvironment(
  options: FakeEnvironmentOptions = {}
): FakeEnvironment {
  const environmentId = options.environmentId ?? crypto.randomUUID()
  const subjects: ExternalSubject[] = []
  const conversations: Conversation[] = []
  const messages: Message[] = []
  const runs = new Map<string, Run>()
  const webhookEvents: WebhookEnvelope[] = []
  const webhookRequests: SignedWebhook[] = []
  const webhookSecret = options.webhookSecret ?? crypto.randomUUID()
  const requests = new Map<
    string,
    { request: string; response: () => Response }
  >()

  function emit(type: WebhookEnvelope["type"], data: Record<string, string>) {
    const event = webhookEnvelopeSchema.parse({
      id: crypto.randomUUID(),
      type,
      version: 1,
      createdAt: now(),
      environmentId,
      data,
    })
    webhookEvents.push(event)
    webhookRequests.push(signTestWebhook({ event, secret: webhookSecret }))
  }

  function runData({ execution }: Run): Record<string, string> {
    return {
      executionId: execution.id,
      ...(execution.conversationId
        ? { conversationId: execution.conversationId }
        : {}),
    }
  }

  function approvalData(run: Run) {
    const { approval } = run.execution
    if (!approval) throw new Error("The run has no Approval Request")
    return {
      ...runData(run),
      approvalRequestId: approval.id,
      status: approval.status,
      ...(approval.reviewUrl ? { reviewUrl: approval.reviewUrl } : {}),
    }
  }

  function addMessage(
    message: Omit<Message, "id" | "clientMessageId" | "sequence" | "createdAt">
  ) {
    messages.push({
      ...message,
      id: crypto.randomUUID(),
      clientMessageId: null,
      sequence: messages.length + 1,
      createdAt: now(),
    })
  }

  function settle(run: Run, status: "succeeded" | "failed") {
    const turn = messages.find(
      ({ executionId }) => executionId === run.execution.id
    )
    if (
      turn &&
      status === "succeeded" &&
      typeof run.outputOnApproval === "string"
    ) {
      addMessage({
        conversationId: turn.conversationId,
        executionId: turn.executionId,
        respondsToMessageId: turn.id,
        role: "assistant",
        content: run.outputOnApproval,
      })
    }
    run.execution = {
      ...run.execution,
      status,
      output: status === "succeeded" ? run.outputOnApproval : null,
      error:
        status === "failed"
          ? {
              code:
                run.execution.approval?.outcome === "rejected"
                  ? "approval_rejected"
                  : "execution_failed",
              message: "Execution failed",
            }
          : null,
      completedAt: now(),
    }
    emit(status === "succeeded" ? "execution.completed" : "execution.failed", {
      ...runData(run),
      status,
    })
  }

  function decide(executionId: string, outcome: "approved" | "rejected") {
    const run = runs.get(executionId)
    const approval = run?.execution.approval
    if (run?.execution.status !== "paused" || !approval) {
      throw new Error(`Execution ${executionId} is not waiting for approval`)
    }
    run.execution = {
      ...run.execution,
      approval: {
        ...approval,
        status: "decided",
        outcome,
        reason: "human",
        decidedAt: now(),
        reviewUrl: undefined,
      },
    }
    emit("approval_request.decided", {
      ...approvalData(run),
      decisionId: crypto.randomUUID(),
      outcome,
      reason: "human",
    })
    settle(run, outcome === "approved" ? "succeeded" : "failed")
  }

  function findRun(executionId: string): Run {
    return runs.get(executionId) ?? notFound()
  }

  function once(
    operation: OperationDefinition,
    call: { idempotencyKey: string | undefined; path: unknown; body: unknown },
    act: () => () => Response
  ): Response {
    const key = `${operation.operationId}:${call.idempotencyKey}`
    const request = JSON.stringify([call.path, call.body])
    const earlier = requests.get(key)
    if (earlier && earlier.request !== request) {
      throw new Rejection("idempotency_conflict", "Idempotency key conflicts")
    }
    if (earlier) return earlier.response()
    const response = act()
    requests.set(key, { request, response })
    return response()
  }

  function answer(operation: OperationDefinition, body: unknown): Response {
    return json(operation.response.status, operation.response.body.parse(body))
  }

  const routes = [
    route(provisionEnvironmentSubjectOperation, ({ body }) => {
      const existing = subjects.find(
        (subject) => subject.issuerSubject === body.issuerSubject
      )
      if (existing) return existing
      const createdAt = now()
      const subject: ExternalSubject = {
        id: crypto.randomUUID(),
        issuerSubject: body.issuerSubject,
        status: "provisioned",
        metadata: body.metadata,
        createdAt,
        updatedAt: createdAt,
      }
      subjects.push(subject)
      return subject
    }),
    route(createEnvironmentConversationOperation, (call) =>
      once(createEnvironmentConversationOperation, call, () => {
        const { body } = call
        if (!subjects.some(({ id }) => id === body.externalSubjectId))
          notFound()
        const createdAt = now()
        const conversation: Conversation = {
          id: crypto.randomUUID(),
          environmentId,
          workflowId: body.workflowId,
          externalSubjectId: body.externalSubjectId,
          externalThreadKey: body.externalThreadKey ?? null,
          title: body.title ?? null,
          metadata: body.metadata,
          environment: "production",
          status: "active",
          lastActivityAt: createdAt,
          createdAt,
          updatedAt: createdAt,
        }
        conversations.unshift(conversation)
        return () =>
          answer(createEnvironmentConversationOperation, conversation)
      })
    ),
    route(listEnvironmentConversationsOperation, ({ query }) => {
      const start = Number(query.cursor ?? 0)
      const end = start + query.limit
      return {
        data: conversations.slice(start, end),
        nextCursor: end < conversations.length ? String(end) : null,
      }
    }),
    route(
      getEnvironmentConversationOperation,
      ({ path }) =>
        conversations.find(({ id }) => id === path.conversationId) ?? notFound()
    ),
    route(listEnvironmentMessagesOperation, ({ path, query }) => {
      const { conversationId } = path
      if (!conversations.some(({ id }) => id === conversationId)) notFound()
      const older = messages.filter(
        (message) =>
          message.conversationId === conversationId &&
          message.sequence < Number(query.cursor ?? Infinity)
      )
      const data = older.slice(-query.limit)
      return {
        data,
        nextCursor:
          older.length > data.length ? String(data[0]?.sequence) : null,
      }
    }),
    route(startEnvironmentExecutionOperation, (call) =>
      once(startEnvironmentExecutionOperation, call, () => {
        const input = call.body
        if (!subjects.some(({ id }) => id === input.externalSubjectId))
          notFound()
        const conversationId =
          "conversationId" in input ? input.conversationId : undefined
        if (
          conversationId &&
          !conversations.some(
            (conversation) =>
              conversation.id === conversationId &&
              conversation.externalSubjectId === input.externalSubjectId &&
              "workflowId" in input &&
              conversation.workflowId === input.workflowId
          )
        )
          notFound()
        const outcome = options.outcome?.(input) ?? { status: "succeeded" }
        const createdAt = now()
        const fields = {
          id: crypto.randomUUID(),
          environmentId,
          externalSubjectId: input.externalSubjectId,
          conversationId: conversationId ?? null,
          status: "queued" as const,
          output: null,
          error: null,
          createdAt,
          startedAt: null,
          completedAt: null,
        }
        const queued: Execution =
          "agentId" in input
            ? { ...fields, workflowId: null, agentId: input.agentId }
            : { ...fields, workflowId: input.workflowId }
        const run: Run = {
          execution: { ...queued, startedAt: createdAt },
          outputOnApproval:
            outcome.status === "failed" ? null : (outcome.output ?? null),
        }
        runs.set(queued.id, run)
        const { prompt } = input.input
        if (conversationId && typeof prompt === "string" && prompt) {
          addMessage({
            conversationId,
            executionId: queued.id,
            respondsToMessageId: null,
            role: "user",
            content: prompt,
          })
        }
        if (outcome.status === "paused") {
          const approvalId = crypto.randomUUID()
          run.execution = {
            ...run.execution,
            status: "paused",
            approval: {
              id: approvalId,
              status: "pending",
              outcome: null,
              reason: null,
              requestedAt: createdAt,
              decidedAt: null,
              expiresAt: null,
              reviewUrl: `https://linea.invalid/review/${approvalId}`,
            },
          }
          emit("approval_request.created", approvalData(run))
        } else settle(run, outcome.status)
        let accepted = false
        return () => {
          const response = answer(
            startEnvironmentExecutionOperation,
            accepted ? run.execution : queued
          )
          accepted = true
          return response
        }
      })
    ),
    route(
      getEnvironmentExecutionOperation,
      ({ path }) => findRun(path.executionId).execution
    ),
    route(cancelEnvironmentExecutionOperation, (call) =>
      once(cancelEnvironmentExecutionOperation, call, () => {
        const run = findRun(call.path.executionId)
        const { status } = run.execution
        if (status === "succeeded" || status === "failed") {
          throw new Rejection(
            "execution_not_cancellable",
            "Execution cannot be cancelled"
          )
        }
        const { approval } = run.execution
        if (status === "paused" && approval) {
          run.execution = {
            ...run.execution,
            approval: {
              ...approval,
              status: "cancelled",
              reviewUrl: undefined,
            },
          }
          emit("approval_request.cancelled", approvalData(run))
        }
        if (status !== "cancelled") {
          run.execution = {
            ...run.execution,
            status: "cancelled",
            completedAt: now(),
          }
          emit("execution.cancelled", { ...runData(run), status: "cancelled" })
        }
        return () => answer(cancelEnvironmentExecutionOperation, run.execution)
      })
    ),
    route(listWebhookDeliveriesOperation, () => ({
      data: [],
      nextCursor: null,
    })),
    route(listEnvironmentConnectorAuditEventsOperation, () => ({
      data: [],
      nextCursor: null,
    })),
  ]

  async function respond(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const text = await request.text()
    for (const { operation, handle } of routes) {
      const values = matchPath(operation.path, url.pathname)
      if (!values || operation.method !== request.method) continue
      const path = checked(operation.request.path, values) as {
        environmentId?: string
      }
      if (path.environmentId && path.environmentId !== environmentId) notFound()
      const result = handle({
        path,
        query: checked(
          operation.request.query,
          Object.fromEntries(url.searchParams)
        ),
        body: checked(
          operation.request.body,
          text ? (JSON.parse(text) as unknown) : undefined
        ),
        idempotencyKey: request.headers.get("idempotency-key") ?? undefined,
      })
      return result instanceof Response ? result : answer(operation, result)
    }
    return notFound()
  }

  const fakeFetch: typeof fetch = async (input, init) => {
    // A DOM test runtime's signal is not one Node's Request accepts.
    const { signal, ...rest } = init ?? {}
    signal?.throwIfAborted()
    try {
      return await respond(new Request(input, rest))
    } catch (error) {
      if (!(error instanceof Rejection)) throw error
      return json(publicErrorStatuses[error.code], {
        error: {
          code: error.code,
          message: error.message,
          issues: error.issues,
        },
      })
    }
  }

  return {
    environment: new LineaEnvironment({
      environmentId,
      environmentKey: environmentKey("lin_env_fake"),
      baseUrl: "https://linea.invalid",
      fetch: fakeFetch,
      // The fake holds no credential, so a DOM test runtime is safe.
      dangerouslyAllowBrowser: true,
    }),
    environmentId,
    fetch: fakeFetch,
    webhookEvents,
    webhookRequests,
    webhookSecret,
    approve: (executionId) => decide(executionId, "approved"),
    reject: (executionId) => decide(executionId, "rejected"),
  }
}
