import assert from "node:assert/strict"
import { spawn, type ChildProcess } from "node:child_process"
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { request as httpRequest } from "node:http"
import { createServer, type AddressInfo } from "node:net"
import { join } from "node:path"
import { after, before, suite, test } from "node:test"
import { setTimeout as wait } from "node:timers/promises"
import type { AgentRun } from "../run.ts"
import { createLinea } from "../server.ts"

// The server runs in a directory of its own, so it does not touch the order data of a demo that is open.
const directory = join(process.cwd(), "dist/test/app")
const nadia = "DPoP lnu_0"
const sam = "DPoP lnu_1"

const agentFile = (name: string) => `
  import { defineAgent, tool } from "#proposed/agent"
  import { z } from "zod"
  import { findOrder, refundOrder } from "../../../../shop/orders.ts"
  export default defineAgent({
    name: "${name}",
    model: "scripted",
    instructions: 'Start every reply with "${name}:"',
    tools: {
      findOrder: tool({
        description: "Look up",
        input: z.object({ order: z.string() }),
        readOnly: true,
        run: ({ order }) => findOrder(order),
      }),
      refund: tool({
        description: "Refund",
        input: z.object({ order: z.string(), amount: z.number() }),
        run: ({ order, amount }, { callId }) => refundOrder(order, amount, callId),
      }),
    },
  })`

async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo
  await new Promise((resolve) => server.close(resolve))
  return port
}

suite("local server", () => {
  let server: ChildProcess
  let port: number
  let base: string

  before(async () => {
    rmSync(directory, { recursive: true, force: true })
    mkdirSync(join(directory, "agents"), { recursive: true })
    symlinkSync(join(process.cwd(), "proposed"), join(directory, "proposed"))
    for (const name of ["support", "billing"]) {
      writeFileSync(join(directory, `agents/${name}.ts`), agentFile(name))
    }
    port = await freePort()
    base = `http://localhost:${port}`
    server = spawn(
      process.execPath,
      [join(process.cwd(), "dist/test/server-under-test.mjs")],
      { cwd: directory, env: { ...process.env, PORT: String(port) } }
    )
    for (let tries = 0; ; tries += 1) {
      const response = await fetch(`${base}/demo/state`).catch(() => undefined)
      if (response?.ok) return
      assert.ok(tries < 100, "the server did not start")
      await wait(50)
    }
  })
  after(() => server.kill())

  function post(
    path: string,
    body: unknown,
    headers: Record<string, string> = {}
  ): Promise<Response> {
    return fetch(`${base}${path}`, {
      method: "POST",
      headers: { dpop: "proof", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  }

  async function waitingId(): Promise<string> {
    const response = await fetch(
      `${base}/team-api/v1/user/approval-requests?status=pending`,
      { headers: { authorization: sam, dpop: "proof" } }
    )
    const { data } = (await response.json()) as { data: { id: string }[] }
    assert.ok(data[0])
    return data[0].id
  }

  test("runs the agent that was named, and knows no other", async () => {
    const linea = createLinea({ baseUrl: base })
    const input = { input: "Where is order 4821?", user: "nadia" }
    const check = async (name: string) => {
      const run = await linea.agent(name).run(input)
      assert.equal(run.reply, `${name}: Here is order 4821.`)

      // As the chat does it: a conversation with the agent's Workflow.
      const agent = await fetch(`${base}/proposed/agents/${name}`)
      const { workflowId } = (await agent.json()) as { workflowId: string }
      const as = { authorization: nadia }
      const created = await post("/v1/user/conversations", { workflowId }, as)
      const conversation = (await created.json()) as {
        id: string
        workflowId: string
      }
      assert.equal(conversation.workflowId, workflowId)
      const messages = `/v1/user/conversations/${conversation.id}/messages`
      await post(messages, { content: input.input }, as)
      for (let tries = 0; ; tries += 1) {
        const listed = await fetch(`${base}${messages}`, {
          headers: { ...as, dpop: "proof" },
        })
        const { data } = (await listed.json()) as {
          data: { content: string }[]
        }
        if (data.length === 2) {
          assert.equal(data[1]?.content, `${name}: Here is order 4821.`)
          return
        }
        assert.ok(tries < 20, `${name} did not answer`)
      }
    }
    await Promise.all(["support", "billing"].map(check))
    await assert.rejects(
      linea.agent("sales").run(input),
      /no agent named "sales".*Found: .*billing/
    )
    const unknown = await post("/proposed/agents/sales/runs", input)
    assert.equal(unknown.status, 404)
  })

  test("refuses another website, and cannot be shown in its frame", async () => {
    for (const origin of ["http://evil.localhost:4199", "null"]) {
      const response = await post("/demo/lose-next-result", {}, { origin })
      assert.equal(response.status, 403)
    }
    const foreignHost = await new Promise((resolve, reject) => {
      httpRequest(
        { port, host: "127.0.0.1", path: "/", headers: { host: "evil.test" } },
        (response) => {
          response.resume()
          resolve(response.statusCode)
        }
      )
        .on("error", reject)
        .end()
    })
    assert.equal(foreignHost, 403)
    for (const path of ["/", "/team"]) {
      const { status, headers } = await fetch(`${base}${path}`)
      assert.equal(status, 200)
      assert.equal(
        headers.get("content-security-policy"),
        "frame-ancestors 'none'"
      )
    }
  })

  test("answers a repeated key once, and only to the same caller", async () => {
    const path = "/v1/user/conversations"
    const key = { "idempotency-key": crypto.randomUUID() }
    const send = async (headers: Record<string, string>) => {
      const response = await post(path, {}, { ...key, ...headers })
      const { id } = (await response.json()) as { id?: string }
      return { status: response.status, id }
    }
    const first = await send({ authorization: nadia })
    assert.equal(first.status, 201)
    assert.deepEqual(await send({ authorization: nadia }), first)
    assert.notEqual((await send({ authorization: sam })).id, first.id)
    assert.equal((await send({})).status, 401)
  })

  test("answers 400 to a request it cannot read", async () => {
    const runs = "/proposed/agents/support/runs"
    for (const body of ["{", "null", "", '"text"']) {
      assert.equal((await post(runs, body)).status, 400)
    }
    assert.equal((await post("/proposed/agents/%E0/runs", {})).status, 400)
    const as = { authorization: nadia }
    for (const body of ["{", "null"]) {
      const answer = await post("/v1/user/conversations", body, as)
      assert.equal(answer.status, 400)
    }
  })

  test("takes only a real decision, and Reset waits for a tool that runs", async () => {
    const started = await post("/proposed/agents/support/runs", {
      input: "Refund order 4821",
      user: "nadia",
    })
    let run = (await started.json()) as AgentRun
    for (let tries = 0; run.status !== "needs_approval"; tries += 1) {
      assert.ok(tries < 100)
      await wait(50)
      const read = await fetch(`${base}/proposed/runs/${run.id}`)
      run = (await read.json()) as AgentRun
    }
    const path = `/team-api/v1/user/approval-requests/${await waitingId()}/decisions`
    const as = { authorization: sam }
    for (const body of [{ decision: "banana" }, {}]) {
      assert.equal((await post(path, body, as)).status, 400)
    }
    assert.equal((await post(path, { decision: "approved" }, as)).status, 201)
    assert.equal((await post("/demo/reset", {})).status, 200)
    // Longer than the refund takes.
    await wait(1_200)
    const orders = await fetch(`${base}/demo/orders`)
    const { "4821": order } = (await orders.json()) as {
      "4821": { refunds: unknown[] }
    }
    assert.deepEqual(order.refunds, [])
  })
})
