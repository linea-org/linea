import { afterEach, describe, expect, it, vi } from "vitest"
import { LineaProtocolError } from "../http/errors.js"
import { Linea } from "../linea.js"

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

const workflow = {
  id: "wf-1",
  workspaceId: "ws-1",
  applicationId: "app-1",
  name: "Support triage",
  slug: "support-triage",
  description: null,
  publishedVersionId: null,
  draftGraph: null,
  draftUpdatedAt: null,
  archivedAt: null,
  scratch: false,
  createdAt: "2026-09-05T00:00:00.000Z",
  updatedAt: "2026-09-05T00:00:00.000Z",
}

const execution = {
  id: "exec-1",
  workspaceId: "ws-1",
  workflowId: "wf-1",
  workflowVersionId: "wfv-1",
  environmentId: "env-1",
  workflowContractRevisionId: null,
  status: "queued",
  origin: "native",
  trigger: "api",
  triggerPayload: null,
  environment: "dev",
  triggeredByUserId: null,
  externalSubjectId: null,
  leasedBy: null,
  leaseExpiresAt: null,
  enqueueAttempts: 0,
  error: null,
  costMicros: "0",
  costUnpriced: null,
  tokensInput: 0,
  tokensOutput: 0,
  startedAt: null,
  completedAt: null,
  createdAt: "2026-09-05T00:00:00.000Z",
}

const linea = () =>
  new Linea({ apiKey: "lin_test", baseUrl: "http://localhost:3000" })

describe("workspace responses", () => {
  afterEach(() => vi.restoreAllMocks())

  it("rejects a workflow whose fields have the wrong type", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ ...workflow, scratch: "no" })
    )
    const failure = await linea()
      .workflows.get("wf-1")
      .catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(LineaProtocolError)
    expect((failure as LineaProtocolError).endpoint).toBe("/workflows/wf-1")
    expect((failure as LineaProtocolError).message).toContain("scratch")
  })

  it("names the missing field in the message", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({}))
    const failure = await linea()
      .executions.get("exec-1")
      .catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(LineaProtocolError)
    const message = (failure as LineaProtocolError).message
    expect(
      message.startsWith(
        "Invalid protocol response from /workspace/executions/exec-1 ("
      )
    ).toBe(true)
    expect(message).toContain("execution")
  })

  it("rejects a list that is not an array", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ workflows: [] }))
    await expect(linea().workflows.list()).rejects.toBeInstanceOf(
      LineaProtocolError
    )
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ signals: [] }))
    await expect(linea().signals.list()).rejects.toBeInstanceOf(
      LineaProtocolError
    )
  })

  it("rejects an execution detail without steps", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ execution }))
    await expect(linea().executions.get("exec-1")).rejects.toBeInstanceOf(
      LineaProtocolError
    )
  })

  it("rejects a count that is not a number", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ count: 3 }))
    await expect(
      linea().executions.count({ since: "2026-09-05T00:00:00.000Z" })
    ).rejects.toBeInstanceOf(LineaProtocolError)
  })

  it("ignores fields it does not know", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ ...execution, addedLater: true }, 201)
    )
    const started = await linea().executions.start("wf-1")
    expect(started.id).toBe("exec-1")
  })

  it("does not turn an API error into a protocol error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ statusCode: 404, message: "Not found" }, 404)
    )
    await expect(linea().workflows.get("wf-1")).rejects.toMatchObject({
      name: "LineaApiError",
      status: 404,
    })
  })
})

describe("workflow version graph", () => {
  afterEach(() => vi.restoreAllMocks())

  const version = {
    id: "v1",
    workflowId: "wf-1",
    version: 1,
    contentHash: "hash",
    workflowContractRevisionId: null,
    message: null,
    publishedAt: null,
    createdAt: "2026-09-05T00:00:00.000Z",
  }

  it("accepts a node type this version does not know", async () => {
    const graph = {
      version: 1,
      nodes: [{ id: "n1", type: "added-later" }],
      edges: [],
    }
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ ...version, graph }))
    const read = await linea().workflows.getVersion("wf-1", "v1")
    expect(read.graph).toEqual(graph)
  })

  it("rejects a graph without nodes and edges", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ ...version, graph: { version: 1, nodes: [] } })
    )
    await expect(
      linea().workflows.getVersion("wf-1", "v1")
    ).rejects.toBeInstanceOf(LineaProtocolError)
  })
})

describe("executions.start idempotency", () => {
  afterEach(() => vi.restoreAllMocks())

  it("sends the key it is given", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(json(execution, 201))
    await linea().executions.start("wf-1", {}, { idempotencyKey: "run-123" })
    const init = fetchMock.mock.calls[0][1]!
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      "run-123"
    )
    expect(JSON.parse(init.body as string)).not.toHaveProperty("idempotencyKey")
  })

  it("sends no key when none is given", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(json(execution, 201))
    await linea().executions.start("wf-1")
    const init = fetchMock.mock.calls[0][1]!
    expect(init.headers).not.toHaveProperty("Idempotency-Key")
  })
})
