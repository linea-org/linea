import { LineaOperator } from "./operator.js"
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http"
import { afterEach, describe, expect, it } from "vitest"
import { LineaApiError } from "../http/errors.js"
import { LineaEnvironment } from "./environment.js"
import { environmentKey } from "./credentials.js"
import { Linea } from "../linea.js"

type RecordedRequest = {
  method: string | undefined
  url: string | undefined
  authorization: string | undefined
  idempotencyKey: string | undefined
  body: unknown
}

type Handler = (
  request: IncomingMessage,
  response: ServerResponse,
  recorded: RecordedRequest
) => void

const servers: ReturnType<typeof createServer>[] = []

async function testServer(
  handler: Handler
): Promise<{ baseUrl: string; requests: RecordedRequest[] }> {
  const requests: RecordedRequest[] = []
  const server = createServer((request, response) => {
    const chunks: Uint8Array[] = []
    request.on("data", (chunk: unknown) => {
      if (typeof chunk === "string") chunks.push(Buffer.from(chunk))
      else if (chunk instanceof Uint8Array) chunks.push(chunk)
      else throw new Error("Unexpected request body chunk")
    })
    request.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8")
      const idempotencyHeader = request.headers["idempotency-key"]
      const body = text ? (JSON.parse(text) as unknown) : undefined
      const recorded = {
        method: request.method,
        url: request.url,
        authorization: request.headers.authorization,
        idempotencyKey: Array.isArray(idempotencyHeader)
          ? idempotencyHeader[0]
          : idempotencyHeader,
        body,
      }
      requests.push(recorded)
      handler(request, response, recorded)
    })
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  if (!address || typeof address === "string")
    throw new Error("Test server has no TCP address")
  return { baseUrl: `http://127.0.0.1:${address.port}`, requests }
}

function json(response: ServerResponse, body: unknown, status = 200): void {
  response.writeHead(status, { "content-type": "application/json" })
  response.end(JSON.stringify(body))
}

function execution() {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    environmentId: "00000000-0000-4000-8000-000000000002",
    workflowId: "00000000-0000-4000-8000-000000000003",
    externalSubjectId: "00000000-0000-4000-8000-000000000004",
    conversationId: null,
    status: "queued",
    output: null,
    error: null,
    createdAt: "2026-09-18T10:00:00.000Z",
    startedAt: null,
    completedAt: null,
  }
}

describe("server SDK public HTTP contract", () => {
  afterEach(async () => {
    await Promise.all(
      servers
        .splice(0)
        .map(
          (server) =>
            new Promise<void>((resolve) => server.close(() => resolve()))
        )
    )
  })
  it("lists shared connections with a workspace key and never sends a cookie", async () => {
    const envId = "00000000-0000-4000-8000-000000000002"
    const server = await testServer((request, response) => {
      expect(request.headers.cookie).toBeUndefined()
      json(response, [])
    })
    const client = new LineaOperator({
      baseUrl: server.baseUrl,
      environmentId: envId,
      apiKey: "lin_operator-test",
    })
    expect(await client.connections.list()).toEqual([])
    expect(server.requests[0]?.authorization).toBe("Bearer lin_operator-test")
    expect(server.requests[0]?.url).toBe(
      `/v1/environments/${envId}/connections`
    )
  })
  it("reads authorities and grants access with a workspace key", async () => {
    const envId = "00000000-0000-4000-8000-000000000002"
    const connectionId = "00000000-0000-4000-8000-000000000003"
    const subjectId = "00000000-0000-4000-8000-000000000004"
    const record = {
      id: "00000000-0000-4000-8000-000000000005",
      externalSubjectId: subjectId,
      createdAt: "2026-09-18T10:00:00.000Z",
      revokedAt: null,
    }
    const server = await testServer((request, response) =>
      request.method === "GET"
        ? json(response, { grants: [record], reviewers: [] })
        : json(response, record, 201)
    )
    const client = new LineaOperator({
      baseUrl: server.baseUrl,
      environmentId: envId,
      apiKey: "lin_operator-test",
    })
    const authorities = await client.connections.getAuthorities(connectionId)
    const granted = await client.connections.grantAccess(
      connectionId,
      subjectId
    )
    expect(authorities.grants).toEqual([record])
    expect(granted).toEqual(record)
    expect(server.requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      `GET /v1/environments/${envId}/connections/${connectionId}/authorities`,
      `POST /v1/environments/${envId}/connections/${connectionId}/access-grants`,
    ])
    expect(server.requests[1]?.body).toEqual({ externalSubjectId: subjectId })
    expect(
      server.requests.every(
        (r) => r.authorization === "Bearer lin_operator-test"
      )
    ).toBe(true)
  })
  it("does not offer the operations that need a dashboard session", () => {
    const client = new LineaOperator({
      environmentId: "00000000-0000-4000-8000-000000000002",
      apiKey: "lin_operator-test",
    })
    for (const name of [
      "createGithubInstallation",
      "assignReviewer",
      "revokeAccess",
      "revokeReviewer",
      "revoke",
    ]) {
      expect(client.connections).not.toHaveProperty(name)
    }
  })
  it("scopes Environment operations to the constructed Environment and sends idempotency", async () => {
    const fixture = execution()
    const server = await testServer((_request, response) =>
      json(response, fixture, 202)
    )
    const client = new LineaEnvironment({
      environmentId: fixture.environmentId,
      environmentKey: environmentKey("lin_env_secret"),
      baseUrl: server.baseUrl,
    })
    const result = await client.executions.start(
      {
        workflowId: fixture.workflowId,
        externalSubjectId: fixture.externalSubjectId,
        input: { ticketId: "ticket-1" },
      },
      { idempotencyKey: "start-ticket-1" }
    )
    expect(result).toEqual(fixture)
    expect(server.requests).toEqual([
      {
        method: "POST",
        url: `/v1/environments/${fixture.environmentId}/executions`,
        authorization: "Bearer lin_env_secret",
        idempotencyKey: "start-ticket-1",
        body: {
          workflowId: fixture.workflowId,
          externalSubjectId: fixture.externalSubjectId,
          input: { ticketId: "ticket-1" },
        },
      },
    ])
  })
  it("retries safe reads after a transient response", async () => {
    const fixture = execution()
    let attempts = 0
    const server = await testServer((_request, response) => {
      attempts += 1
      if (attempts === 1)
        json(
          response,
          { error: { code: "service_unavailable", message: "retry" } },
          503
        )
      else json(response, fixture)
    })
    const client = new LineaEnvironment({
      environmentId: fixture.environmentId,
      environmentKey: environmentKey("lin_env_secret"),
      baseUrl: server.baseUrl,
    })
    await expect(client.executions.get(fixture.id)).resolves.toEqual(fixture)
    expect(attempts).toBe(2)
  })
  it("surfaces terminal conflicts without retrying", async () => {
    let attempts = 0
    const server = await testServer((_request, response) => {
      attempts += 1
      json(
        response,
        { error: { code: "idempotency_conflict", message: "Key reused" } },
        409
      )
    })
    const client = new LineaEnvironment({
      environmentId: "00000000-0000-4000-8000-000000000002",
      environmentKey: environmentKey("lin_env_secret"),
      baseUrl: server.baseUrl,
    })
    let error: unknown
    try {
      await client.executions.cancel("00000000-0000-4000-8000-000000000001", {
        idempotencyKey: "cancel-1",
      })
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(LineaApiError)
    expect(error).toMatchObject({ status: 409, code: "idempotency_conflict" })
    expect(attempts).toBe(1)
  })
  it("ignores fields that a newer API adds to responses and errors", async () => {
    let status = 200
    const server = await testServer((_request, response) =>
      status === 200
        ? json(response, { ...execution(), addedLater: { nested: true } })
        : json(
            response,
            {
              error: {
                code: "resource_not_found",
                message: "Execution not found",
                helpUrl: "https://example.com",
              },
              requestId: "r1",
            },
            status
          )
    )
    const client = new LineaEnvironment({
      environmentId: "00000000-0000-4000-8000-000000000002",
      environmentKey: environmentKey("lin_env_secret"),
      baseUrl: server.baseUrl,
    })
    await expect(client.executions.get(execution().id)).resolves.toEqual(
      execution()
    )
    status = 404
    await expect(client.executions.get(execution().id)).rejects.toMatchObject({
      status: 404,
      code: "resource_not_found",
      message: "Execution not found",
    })
  })
  it("lists webhook deliveries of event types it does not know", async () => {
    const envelope = {
      id: "event-1",
      type: "execution.completed",
      version: 1,
      createdAt: "2026-09-18T10:00:00.000Z",
      environmentId: "environment-1",
      data: { executionId: execution().id, status: "succeeded" },
    }
    const delivery = {
      id: "00000000-0000-4000-8000-000000000005",
      webhookId: "00000000-0000-4000-8000-000000000006",
      eventId: "event-1",
      eventType: "execution.completed",
      status: "succeeded",
      url: "https://example.com/hook",
      envelope,
      attempts: 1,
      responseStatus: 200,
      responseBody: null,
      lastError: null,
      nextAttemptAt: null,
      deliveredAt: "2026-09-18T10:00:00.000Z",
      failedAt: null,
      createdAt: "2026-09-18T10:00:00.000Z",
    }
    let data: object[] = [
      { ...delivery, addedLater: 1 },
      {
        ...delivery,
        eventType: "execution.archived",
        envelope: { ...envelope, type: "execution.archived", data: {} },
      },
    ]
    const server = await testServer((_request, response) =>
      json(response, { data, nextCursor: null })
    )
    const client = new LineaEnvironment({
      environmentId: "00000000-0000-4000-8000-000000000002",
      environmentKey: environmentKey("lin_env_secret"),
      baseUrl: server.baseUrl,
    })
    await expect(client.webhookDeliveries.list()).resolves.toEqual({
      data: [
        delivery,
        { ...delivery, eventType: "execution.archived", envelope: null },
      ],
      nextCursor: null,
    })
    data = [{ ...delivery, envelope: { ...envelope, data: {} } }]
    await expect(client.webhookDeliveries.list()).rejects.toThrow(
      "Invalid protocol response"
    )
  })
  it("lists a conversation's messages with the Environment key", async () => {
    const environmentId = "00000000-0000-4000-8000-000000000002"
    const conversationId = "00000000-0000-4000-8000-000000000005"
    const message = {
      id: "00000000-0000-4000-8000-000000000006",
      conversationId,
      clientMessageId: null,
      executionId: "00000000-0000-4000-8000-000000000001",
      respondsToMessageId: null,
      sequence: 7,
      role: "user",
      content: "Where is my refund?",
      createdAt: "2026-09-18T10:00:00.000Z",
    }
    const server = await testServer((_request, response) =>
      json(response, { data: [message], nextCursor: "older" })
    )
    const client = new LineaEnvironment({
      environmentId,
      environmentKey: environmentKey("lin_env_secret"),
      baseUrl: server.baseUrl,
    })

    await expect(
      client.messages.list(conversationId, { limit: 1, cursor: "newer" })
    ).resolves.toEqual({ data: [message], nextCursor: "older" })
    expect(server.requests).toMatchObject([
      {
        method: "GET",
        url: `/v1/environments/${environmentId}/conversations/${conversationId}/messages?limit=1&cursor=newer`,
        authorization: "Bearer lin_env_secret",
      },
    ])
  })
  it("uses the workspace key for Signal and Regression operations", async () => {
    const server = await testServer((request, response) => {
      if (request.url === "/v1/signals") json(response, [])
      else json(response, [])
    })
    const client = new Linea({
      apiKey: "lin_workspace_secret",
      baseUrl: server.baseUrl,
    })
    await expect(client.signals.list()).resolves.toEqual([])
    await expect(client.regressions.listRuns("workflow-1")).resolves.toEqual([])
    expect(server.requests.map(({ url }) => url)).toEqual([
      "/v1/signals",
      "/v1/workflows/workflow-1/regression-runs",
    ])
  })
  it("exposes separate bounded audit clients for Environment and workspace audiences", async () => {
    const environmentId = "00000000-0000-4000-8000-000000000002"
    const auditEvent = {
      id: "10000000-0000-4000-8000-000000000001",
      type: "connection.revoked",
      environmentId,
      subjectReference: "30000000-0000-4000-8000-000000000003",
      connectionId: "40000000-0000-4000-8000-000000000004",
      actionIntentId: null,
      decisionId: null,
      provider: "github",
      operation: null,
      digest: null,
      outcome: "revoked",
      failureClass: null,
      display: null,
      occurredAt: "2026-09-20T00:00:00.000Z",
    }
    const server = await testServer((_request, response) =>
      json(response, { data: [auditEvent], nextCursor: null })
    )
    const environment = new LineaEnvironment({
      environmentId,
      environmentKey: environmentKey("lin_env_secret"),
      baseUrl: server.baseUrl,
    })
    const workspace = new Linea({
      apiKey: "lin_workspace_secret",
      baseUrl: server.baseUrl,
    })
    await expect(environment.auditEvents.list({ limit: 10 })).resolves.toEqual({
      data: [auditEvent],
      nextCursor: null,
    })
    await expect(
      workspace.auditEvents.list({ environmentId, limit: 20 })
    ).resolves.toEqual({ data: [auditEvent], nextCursor: null })
    expect(server.requests.map(({ url }) => url)).toEqual([
      `/v1/environments/${environmentId}/audit-events?limit=10`,
      `/v1/audit-events?environmentId=${environmentId}&limit=20`,
    ])
  })
  it("rejects credential kinds at construction boundaries", () => {
    expect(() => new Linea({} as { apiKey: string })).toThrow(/lin_/)
    expect(() => environmentKey("lin_workspace_secret")).toThrow(/lin_env_/)
    expect(() => new Linea({ apiKey: "workspace_secret" })).toThrow(/lin_/)
    expect(() => new Linea({ apiKey: "lin_" })).toThrow(/lin_/)
    expect(() => new Linea({ apiKey: "lin_env_secret" })).toThrow(
      /Environment keys/
    )
  })
})
