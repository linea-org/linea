import { afterEach, describe, expect, it, vi } from "vitest"
import { LineaTimeoutError } from "../http/errors.js"
import { environmentKey } from "./credentials.js"
import { LineaEnvironment } from "./environment.js"

const environmentId = "00000000-0000-4000-8000-000000000002"
const agentId = "00000000-0000-4000-8000-000000000005"
const externalSubjectId = "00000000-0000-4000-8000-000000000004"
const executionId = "00000000-0000-4000-8000-000000000001"

function execution(status: string) {
  return {
    id: executionId,
    environmentId,
    workflowId: null,
    agentId,
    externalSubjectId,
    conversationId: null,
    status,
    output: null,
    error: null,
    createdAt: "2026-09-18T10:00:00.000Z",
    startedAt: null,
    completedAt: null,
  }
}

function respond(status: string, httpStatus: number): Response {
  return new Response(JSON.stringify(execution(status)), {
    status: httpStatus,
    headers: { "content-type": "application/json" },
  })
}

function environment() {
  return new LineaEnvironment({
    environmentId,
    environmentKey: environmentKey("lin_env_secret"),
    baseUrl: "https://api.example",
  })
}

type ReviewInput = { repository: string }

describe("agents", () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("starts an Agent with its id and input", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(respond("queued", 202))

    const started = await environment().agents.start<ReviewInput>(
      agentId,
      { externalSubjectId, input: { repository: "acme/demo" } },
      { idempotencyKey: "review-1" }
    )

    expect(started).toEqual(execution("queued"))
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(
      `https://api.example/v1/environments/${environmentId}/executions`
    )
    expect(init.headers).toMatchObject({ "Idempotency-Key": "review-1" })
    expect(JSON.parse(init.body as string)).toEqual({
      agentId,
      externalSubjectId,
      input: { repository: "acme/demo" },
    })
  })

  it("returns a failed run once it finishes, waiting through a pause", async () => {
    vi.useFakeTimers()
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(respond("queued", 202))
      .mockResolvedValueOnce(respond("paused", 200))
      .mockResolvedValueOnce(respond("failed", 200))

    const running = environment().agents.run(agentId, {
      externalSubjectId,
      input: {},
    })
    await vi.advanceTimersByTimeAsync(1_000)

    expect(await running).toEqual(execution("failed"))
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it("counts the time the start took against timeoutMs", async () => {
    vi.useFakeTimers()
    vi.spyOn(globalThis, "fetch")
      .mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 800))
        return respond("queued", 202)
      })
      .mockImplementation(async () => respond("running", 200))

    const running = environment()
      .agents.run(
        agentId,
        { externalSubjectId, input: {} },
        { timeoutMs: 1_000 }
      )
      .catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(1_000)

    const error = await running
    expect(error).toBeInstanceOf(LineaTimeoutError)
    expect(error).toMatchObject({ executionId, status: "running" })
  })

  it("types the input when the caller names its shape", () => {
    interface TicketInput {
      ticketId: string
    }
    const calls = (client: LineaEnvironment) => [
      client.agents.start<TicketInput>(agentId, {
        externalSubjectId,
        input: { ticketId: "T-1" },
      }),
      client.agents.start<ReviewInput>(agentId, {
        externalSubjectId,
        // @ts-expect-error the required field is missing
        input: {},
      }),
      client.agents.run<ReviewInput>(agentId, {
        externalSubjectId,
        // @ts-expect-error the field has the wrong type
        input: { repository: 1 },
      }),
      client.agents.start(agentId, { externalSubjectId, input: { any: 1 } }),
      client.agents.start(agentId, {
        externalSubjectId,
        // @ts-expect-error input is an object
        input: "text",
      }),
    ]

    expect(calls).toBeTypeOf("function")
  })
})
