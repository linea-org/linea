import { startEnvironmentExecutionOperation } from "@linealabs/protocol/operations"
import { build } from "esbuild"
import { describe, expect, it, vi } from "vitest"
import { LineaApiError } from "./http/errors.js"
import { environmentKey } from "./server/credentials.js"
import { LineaEnvironment } from "./server/environment.js"
import { createFakeEnvironment, type FakeEnvironment } from "./testing.js"
import { verifyWebhookRequest } from "./webhooks.js"

const workflowId = "00000000-0000-4000-8000-000000000001"
const agentId = "00000000-0000-4000-8000-000000000002"

async function subjectId(fake: FakeEnvironment): Promise<string> {
  const subject = await fake.environment.subjects.provision({
    issuerSubject: "user_1",
  })
  return subject.id
}

async function paused() {
  const fake = createFakeEnvironment({
    outcome: () => ({ status: "paused", output: "sent" }),
  })
  const run = await fake.environment.executions.start({
    workflowId,
    externalSubjectId: await subjectId(fake),
    input: {},
  })
  return { fake, run }
}

describe("createFakeEnvironment", () => {
  it("runs a Workflow to the output the test chose", async () => {
    const fake = createFakeEnvironment({
      outcome: () => ({ status: "succeeded", output: { reply: "hello" } }),
    })
    const run = await fake.environment.executions.start({
      workflowId,
      externalSubjectId: await subjectId(fake),
      input: {},
    })
    expect(run).toMatchObject({ status: "queued", output: null, workflowId })

    const finished = await fake.environment.executions.wait(run.id)

    expect(finished.status).toBe("succeeded")
    expect(finished.output).toEqual({ reply: "hello" })
    expect(fake.webhookEvents).toMatchObject([
      { type: "execution.completed", data: { executionId: run.id } },
    ])
  })

  it("runs an Agent and can fail it", async () => {
    const fake = createFakeEnvironment({
      outcome: () => ({ status: "failed" }),
    })
    const run = await fake.environment.executions.start({
      agentId,
      externalSubjectId: await subjectId(fake),
      input: {},
    })

    const finished = await fake.environment.executions.get(run.id)

    expect(finished).toMatchObject({
      workflowId: null,
      agentId,
      status: "failed",
      error: { code: "execution_failed" },
    })
    expect(fake.webhookEvents.map((event) => event.type)).toEqual([
      "execution.failed",
    ])
  })

  it("pauses until the run is approved", async () => {
    const { fake, run } = await paused()
    expect(await fake.environment.executions.get(run.id)).toMatchObject({
      status: "paused",
      approval: { status: "pending", outcome: null },
    })

    fake.approve(run.id)

    expect(await fake.environment.executions.get(run.id)).toMatchObject({
      status: "succeeded",
      output: "sent",
      approval: { status: "decided", outcome: "approved" },
    })
    expect(fake.webhookEvents.map((event) => event.type)).toEqual([
      "approval_request.created",
      "approval_request.decided",
      "execution.completed",
    ])
    expect(() => fake.approve(run.id)).toThrow("not waiting for approval")
  })

  it("gives a review link until the approval is decided", async () => {
    const { fake, run } = await paused()
    const { approval } = await fake.environment.executions.get(run.id)
    const reviewUrl = approval?.reviewUrl

    expect(reviewUrl).toContain(`/review/${approval?.id}`)
    expect(fake.webhookEvents[0]?.data).toMatchObject({ reviewUrl })

    fake.approve(run.id)

    const decided = await fake.environment.executions.get(run.id)
    expect(decided.approval?.reviewUrl).toBeUndefined()
    expect(fake.webhookEvents[1]?.data).not.toHaveProperty("reviewUrl")
  })

  it("signs the webhooks it would have sent", async () => {
    const { fake, run } = await paused()
    fake.approve(run.id)

    const received = await Promise.all(
      fake.webhookRequests.map((webhook) =>
        verifyWebhookRequest(webhook, { secret: fake.webhookSecret })
      )
    )

    expect(received).toEqual(
      fake.webhookEvents.map((envelope) => ({
        valid: true,
        secret: "current",
        envelope,
      }))
    )
  })

  it("signs with the secret the test gave", async () => {
    const fake = createFakeEnvironment({ webhookSecret: "from-the-test" })
    await fake.environment.executions.start({
      workflowId,
      externalSubjectId: await subjectId(fake),
      input: {},
    })

    const webhook = fake.webhookRequests[0]

    expect(
      webhook &&
        (await verifyWebhookRequest(webhook, { secret: "from-the-test" }))
    ).toMatchObject({ valid: true })
  })

  it("fails a rejected run", async () => {
    const { fake, run } = await paused()

    fake.reject(run.id)

    expect(await fake.environment.executions.get(run.id)).toMatchObject({
      status: "failed",
      error: { code: "approval_rejected" },
      approval: { outcome: "rejected" },
    })
    expect(fake.webhookEvents[1]).toMatchObject({
      type: "approval_request.decided",
      data: { outcome: "rejected", reason: "human" },
    })
  })

  it("cancels a paused run and its approval", async () => {
    const { fake, run } = await paused()

    const cancelled = await fake.environment.executions.cancel(run.id)

    expect(cancelled).toMatchObject({
      status: "cancelled",
      approval: { status: "cancelled" },
    })
    expect(fake.webhookEvents[1]?.type).toBe("approval_request.cancelled")
  })

  it("sends execution.cancelled once, however often the run is cancelled", async () => {
    const { fake, run } = await paused()

    await fake.environment.executions.cancel(run.id)
    await fake.environment.executions.cancel(run.id)

    expect(
      fake.webhookEvents.filter(({ type }) => type === "execution.cancelled")
    ).toMatchObject([{ data: { executionId: run.id, status: "cancelled" } }])
  })

  it("refuses to cancel a finished run", async () => {
    const fake = createFakeEnvironment()
    const run = await fake.environment.executions.start({
      workflowId,
      externalSubjectId: await subjectId(fake),
      input: {},
    })

    await expect(
      fake.environment.executions.cancel(run.id)
    ).rejects.toMatchObject({ status: 409, code: "execution_not_cancellable" })
  })

  it("replays an idempotent start", async () => {
    const fake = createFakeEnvironment()
    const input = {
      workflowId,
      externalSubjectId: await subjectId(fake),
      input: {},
    }
    const options = { idempotencyKey: "start-1" }

    const first = await fake.environment.executions.start(input, options)
    const second = await fake.environment.executions.start(input, options)

    expect(second.id).toBe(first.id)
    expect(second.status).toBe("succeeded")
    expect(fake.webhookEvents).toHaveLength(1)
    await expect(
      fake.environment.executions.start({ ...input, input: { a: 1 } }, options)
    ).rejects.toMatchObject({ code: "idempotency_conflict" })
  })

  it("rejects what the protocol rejects", async () => {
    const fake = createFakeEnvironment()

    await expect(
      fake.environment.executions.start({
        workflowId: "wf_123",
        externalSubjectId: await subjectId(fake),
        input: {},
      })
    ).rejects.toMatchObject({
      status: 400,
      code: "validation_failed",
      issues: [{ path: "workflowId", message: "Invalid UUID" }],
    })
    await expect(
      fake.environment.executions.start({
        workflowId,
        externalSubjectId: agentId,
        input: {},
      })
    ).rejects.toBeInstanceOf(LineaApiError)
  })

  it("writes an array index in an issue path the way the API does", async () => {
    const fake = createFakeEnvironment()
    const externalSubjectId = await subjectId(fake)
    // No body the fake accepts holds an array of checked values, so the refusal is supplied.
    vi.spyOn(
      startEnvironmentExecutionOperation.request.body,
      "safeParse"
    ).mockReturnValueOnce({
      success: false,
      error: {
        issues: [{ path: ["input", "items", 0, "name"], message: "Required" }],
      },
    } as never)

    await expect(
      fake.environment.executions.start({
        workflowId,
        externalSubjectId,
        input: {},
      })
    ).rejects.toMatchObject({
      message: "input.items[0].name: Required",
      issues: [{ path: "input.items[0].name", message: "Required" }],
    })
  })

  it("pages through conversations, newest first", async () => {
    const fake = createFakeEnvironment()
    const externalSubjectId = await subjectId(fake)
    const create = (title: string) =>
      fake.environment.conversations.create({
        workflowId,
        externalSubjectId,
        title,
      })
    const older = await create("older")
    const newer = await create("newer")

    const first = await fake.environment.conversations.list({ limit: 1 })
    const second = await fake.environment.conversations.list({
      limit: 1,
      cursor: first.nextCursor ?? "",
    })

    expect(first.data).toEqual([newer])
    expect(second).toEqual({ data: [older], nextCursor: null })
    expect(await fake.environment.conversations.get(older.id)).toEqual(older)
  })

  it("saves each turn of a conversation and pages back through them", async () => {
    const fake = createFakeEnvironment({
      outcome: ({ input }) => ({
        status: "succeeded",
        output: `Re: ${JSON.stringify(input.prompt)}`,
      }),
    })
    const externalSubjectId = await subjectId(fake)
    const { conversations, executions, messages } = fake.environment
    const conversation = await conversations.create({
      workflowId,
      externalSubjectId,
    })
    const other = await conversations.create({ workflowId, externalSubjectId })
    const say = (prompt: string, conversationId: string) =>
      executions.start({
        workflowId,
        externalSubjectId,
        conversationId,
        input: { prompt },
      })
    const first = await say("one", conversation.id)
    await say("elsewhere", other.id)
    await say("two", conversation.id)

    const newest = await messages.list(conversation.id, { limit: 3 })
    const oldest = await messages.list(conversation.id, {
      limit: 3,
      cursor: newest.nextCursor ?? "",
    })

    expect(newest.data.map(({ content }) => content)).toEqual([
      'Re: "one"',
      "two",
      'Re: "two"',
    ])
    expect(oldest).toMatchObject({
      data: [{ role: "user", content: "one", executionId: first.id }],
      nextCursor: null,
    })
    expect(newest.data[0]).toMatchObject({
      role: "assistant",
      executionId: first.id,
      respondsToMessageId: oldest.data[0]?.id,
    })
    await expect(messages.list(crypto.randomUUID())).rejects.toMatchObject({
      status: 404,
    })
  })

  it("saves a reply only once a paused run is approved", async () => {
    const fake = createFakeEnvironment({
      outcome: () => ({ status: "paused", output: "sent" }),
    })
    const externalSubjectId = await subjectId(fake)
    const { conversations, executions, messages } = fake.environment
    const { id: conversationId } = await conversations.create({
      workflowId,
      externalSubjectId,
    })
    const start = (prompt: string) =>
      executions.start({
        workflowId,
        externalSubjectId,
        conversationId,
        input: { prompt },
      })
    const approved = await start("send it")
    const rejected = await start("send that")
    const before = await messages.list(conversationId)

    fake.approve(approved.id)
    fake.reject(rejected.id)
    const after = await messages.list(conversationId)

    expect(before.data.map(({ role }) => role)).toEqual(["user", "user"])
    expect(after.data.slice(2)).toMatchObject([
      { role: "assistant", content: "sent", executionId: approved.id },
    ])
    expect(after.data).toHaveLength(3)
  })

  it("has no webhook deliveries or audit events", async () => {
    const fake = createFakeEnvironment()
    const empty = { data: [], nextCursor: null }

    expect(await fake.environment.webhookDeliveries.list()).toEqual(empty)
    expect(await fake.environment.auditEvents.list()).toEqual(empty)
  })

  it("serves a client the code under test builds", async () => {
    const fake = createFakeEnvironment()
    const client = new LineaEnvironment({
      environmentId: fake.environmentId,
      environmentKey: environmentKey("lin_env_test"),
      baseUrl: "http://localhost:3000",
      fetch: fake.fetch,
    })

    const subject = await client.subjects.provision({ issuerSubject: "user_1" })

    expect(subject.id).toBe(await subjectId(fake))
  })

  it("stays out of the other entry points", async () => {
    const result = await build({
      entryPoints: ["src/index.ts", "src/server.ts", "src/user.ts"],
      bundle: true,
      format: "esm",
      platform: "neutral",
      mainFields: ["module", "main"],
      external: ["node:*"],
      outdir: "unused",
      metafile: true,
      write: false,
    })

    expect(
      Object.keys(result.metafile.inputs).filter((input) =>
        input.endsWith("src/testing.ts")
      )
    ).toEqual([])
  })
})
