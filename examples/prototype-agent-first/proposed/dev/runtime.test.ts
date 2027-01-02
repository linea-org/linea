import assert from "node:assert/strict"
import { suite, test } from "node:test"
import { setTimeout as wait } from "node:timers/promises"
import type { DemoApi } from "linea-demo-kit"
import { z } from "zod"
import { defineAgent, tool, type Approver } from "../agent.ts"
import type { AgentRun } from "../run.ts"
import { AgentRuntime } from "./runtime.ts"

type Call = { order: string; amount: number }
type SetUp = {
  approver?: Approver
  refund?: (input: Call) => unknown
  timeoutMs?: number
}

// The demo API tells people apart by the end of their token.
const nadia = "DPoP lnu_0"
const sam = "DPoP lnu_1"

const findOrder = tool({
  description: "Look up",
  input: z.object({ order: z.string() }),
  readOnly: true,
  run: ({ order }) =>
    order === "4821"
      ? { order, total: 184, refunded: 0 }
      : { error: `There is no order ${order}.` },
})

function runtimeFor(
  tools: Parameters<typeof defineAgent>[0]["tools"],
  timeoutMs = 1_000
): AgentRuntime {
  const agent = defineAgent({
    name: "support",
    model: "scripted",
    instructions: 'End every reply with "Bye."',
    tools,
  })
  return new AgentRuntime({
    loadAgent: () => Promise.resolve(agent),
    origin: "http://localhost",
    thinkingMs: 10,
    toolTimeoutMs: timeoutMs,
  })
}

// The look-up always finds £184 left, so only the runtime can stop a second refund.
function setUp({ approver, refund, timeoutMs }: SetUp = {}) {
  const calls: Call[] = []
  const runtime = runtimeFor(
    {
      findOrder,
      refund: tool({
        description: "Send money back",
        input: z.object({ order: z.string(), amount: z.number().positive() }),
        approver,
        run: (input) => {
          calls.push(input)
          return refund ? refund(input) : { ok: true }
        },
      }),
    },
    timeoutMs
  )
  return { runtime, calls }
}

async function until(run: AgentRun, status: AgentRun["status"]) {
  for (let tries = 0; run.status !== status; tries += 1) {
    assert.ok(tries < 300, `expected ${status}, got ${run.status}`)
    await wait(20)
  }
}

function start(runtime: AgentRuntime, content: string): AgentRun {
  const run = runtime.start(content)
  assert.ok(run)
  return run
}

function call(api: DemoApi, who: string, path: string, body?: object) {
  return api.fetch(`http://localhost/v1/user/approval-requests${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: who,
      dpop: "proof",
      "idempotency-key": crypto.randomUUID(),
    },
    body: body && JSON.stringify(body),
  })
}

async function waitingIds(api: DemoApi, who: string): Promise<string[]> {
  const { data } = (await (await call(api, who, "")).json()) as {
    data: { id: string }[]
  }
  return data.map(({ id }) => id)
}

async function decide(
  api: DemoApi,
  who: string,
  decision: "approved" | "rejected",
  comment?: string
): Promise<number> {
  const [id] = await waitingIds(api, who)
  const path = `/${id}/decisions`
  return (await call(api, who, path, { decision, comment })).status
}

suite("agent runtime", { concurrency: true }, () => {
  test("a read-only tool runs without asking", async () => {
    const { runtime } = setUp()
    const run = start(runtime, "Where is order 4821?")
    await until(run, "done")
    assert.equal(run.reply, "Here is order 4821. Bye.")
    assert.equal(run.steps[0]?.approval, undefined)
  })

  test("a tool with no setting asks the team, with its exact input", async () => {
    const { runtime, calls } = setUp()
    const run = start(runtime, "Refund £20 of order 4821")
    await until(run, "needs_approval")
    assert.deepEqual(run.approval, {
      approver: "team",
      question: 'Allow "Refund"?',
      input: { order: "4821", amount: 20 },
      url: "http://localhost/team",
    })
    const [id] = await waitingIds(runtime.teamApi, sam)
    const request = (await (
      await call(runtime.teamApi, sam, `/${id}`)
    ).json()) as { display: unknown }
    assert.deepEqual(request.display, {
      title: 'Allow "Refund"?',
      description: "Send money back. Asked by Nadia.",
      details: { Order: "4821", Amount: "20" },
    })
    assert.deepEqual(calls, [])
  })

  test("the person chatting cannot see or answer a request to the team", async () => {
    const { runtime, calls } = setUp()
    const run = start(runtime, "Refund order 4821")
    await until(run, "needs_approval")
    const [id] = await waitingIds(runtime.teamApi, sam)
    assert.ok(id)
    for (const api of [runtime.api, runtime.teamApi]) {
      assert.deepEqual(await waitingIds(api, nadia), [])
      const read = await call(api, nadia, `/${id}`)
      const answer = await call(api, nadia, `/${id}/decisions`, {
        decision: "approved",
      })
      assert.deepEqual([read.status, answer.status], [404, 404])
    }
    await wait(50)
    assert.equal(run.status, "needs_approval")
    assert.deepEqual(calls, [])

    assert.equal(await decide(runtime.teamApi, sam, "approved"), 201)
    await until(run, "done")
    assert.equal(calls.length, 1)
  })

  test("the person chatting answers when the tool says so, and the team cannot", async () => {
    const { runtime, calls } = setUp({ approver: "user" })
    const run = start(runtime, "Refund order 4821")
    await until(run, "needs_approval")
    const [id] = await waitingIds(runtime.api, nadia)
    assert.deepEqual(await waitingIds(runtime.teamApi, sam), [])
    const other = await call(runtime.api, sam, `/${id}/decisions`, {
      decision: "approved",
    })
    assert.equal(other.status, 404)
    assert.equal(await decide(runtime.api, nadia, "approved"), 201)
    await until(run, "done")
    assert.equal(calls.length, 1)
  })

  test("refunds once, with the input that was shown, however often it is approved", async () => {
    for (const approver of ["team", "user"] as const) {
      const { runtime, calls } = setUp({ approver })
      const run = start(runtime, "Refund £20 of order 4821")
      await until(run, "needs_approval")
      const isTeam = approver === "team"
      const api = isTeam ? runtime.teamApi : runtime.api
      const who = isTeam ? sam : nadia
      const [id] = await waitingIds(api, who)
      const answers = await Promise.all(
        [1, 2, 3, 4].map(() =>
          call(api, who, `/${id}/decisions`, { decision: "approved" })
        )
      )
      const statuses = answers.map(({ status }) => status).toSorted()
      assert.deepEqual(statuses, [201, 409, 409, 409])
      await until(run, "done")
      assert.deepEqual(calls, [{ order: "4821", amount: 20 }])
    }
  })

  test("does not run after a rejection, and passes the reason on", async () => {
    const { runtime, calls } = setUp()
    const run = start(runtime, "Refund order 4821")
    await until(run, "needs_approval")
    await decide(runtime.teamApi, sam, "rejected", "Ask for a photo")
    await until(run, "done")
    assert.match(
      run.reply ?? "",
      /The team rejected the refund .*Ask for a photo/
    )
    assert.deepEqual(calls, [])
  })

  test("does not repeat a refund whose result was lost", async () => {
    const { runtime, calls } = setUp()
    const run = start(runtime, "Refund £20 of order 4821")
    await until(run, "needs_approval")
    const waiting = start(runtime, "Refund £20 of order 4821")
    await until(waiting, "needs_approval")
    runtime.losesNextResult = true
    await decide(runtime.teamApi, sam, "approved")
    await until(run, "unknown")
    assert.equal(calls.length, 1)

    // One that was already waiting, and one that is asked for later.
    await decide(runtime.teamApi, sam, "approved")
    await until(waiting, "unknown")
    const later = start(runtime, "Refund £20 of order 4821")
    await until(later, "unknown")
    assert.equal(later.approval, null)
    assert.equal(calls.length, 1)
  })

  test("a refund that throws or never answers is unknown", async () => {
    for (const refund of [
      () => {
        throw new Error("socket closed")
      },
      () => new Promise(() => undefined),
    ]) {
      const { runtime, calls } = setUp({ refund, timeoutMs: 50 })
      const run = start(runtime, "Refund order 4821")
      await until(run, "needs_approval")
      await decide(runtime.teamApi, sam, "approved")
      await until(run, "unknown")
      assert.equal(calls.length, 1)
    }
  })

  test("an error the tool returns means that nothing happened", async () => {
    const { runtime } = setUp({ refund: () => ({ error: "Card closed." }) })
    const run = start(runtime, "Refund order 4821")
    await until(run, "needs_approval")
    await decide(runtime.teamApi, sam, "approved")
    await until(run, "done")
    assert.equal(run.reply, "Card closed. Bye.")
  })

  test("calls a cancel tool whatever its input is called", async () => {
    for (const input of [
      z.object({ orderNumber: z.string() }),
      z.object({ id: z.number() }),
    ]) {
      const calls: unknown[] = []
      const runtime = runtimeFor({
        findOrder,
        cancelOrder: tool({
          description: "Cancel",
          input,
          run: (value) => calls.push(value),
        }),
      })
      const run = start(runtime, "Cancel order 4821")
      await until(run, "needs_approval")
      await decide(runtime.teamApi, sam, "approved")
      await until(run, "done")
      assert.equal(run.reply, "The cancellation of order 4821 is done. Bye.")
      assert.equal(calls.length, 1)
    }
  })

  test("refuses settings that contradict each other", () => {
    const base = { description: "", input: z.object({}), run: () => null }
    // @ts-expect-error A read-only tool never asks.
    const both = tool({ ...base, readOnly: true, approver: "team" })
    // @ts-expect-error There is no such approver.
    const nobody = tool({ ...base, approver: "nobody" })
    assert.throws(
      () => runtimeFor({ both }),
      /both: a readOnly tool never asks/
    )
    assert.throws(() => runtimeFor({ nobody }), /must be "user" or "team"/)
  })

  test("says what it cannot do", async () => {
    const { runtime, calls } = setUp()
    const replies = [
      ["Where is order 9999?", /There is no order 9999/],
      ["Write me a poem", /scripted stand-in, not a real model/],
      ["Do not refund order 4821", /scripted stand-in, not a real model/],
      ["Cancel the refund of order 4821", /scripted stand-in/],
      ["Cancel order 4821", /I have no cancelOrder tool/],
      ["Refund half of order 4821", /How much should I refund/],
      ["Refund orders 4821 and 4790", /One order at a time/],
    ] as const
    for (const [content, expected] of replies) {
      const run = start(runtime, content)
      await until(run, "done")
      assert.match(run.reply ?? "", expected)
    }
    assert.deepEqual(calls, [])
  })
})
