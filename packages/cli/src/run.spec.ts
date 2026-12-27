import { describe, expect, it } from "vitest"
import { main } from "./main.js"
import { writeState } from "./state.js"
import {
  detail,
  execution,
  fakeApi,
  RUN_ID,
  step,
  testContext,
  workflow,
  WORKFLOW_ID,
  type Request,
} from "./test-support.js"

const OTHER_ID = "33333333-3333-4333-8333-333333333333"

/** A run that reports each of `details` in turn and then keeps the last. */
function api(details: unknown[], workflows: unknown[] = [workflow()]) {
  let reads = 0
  return fakeApi(({ method, url }: Request) => {
    if (url.pathname === "/v1/workflows") return workflows
    if (method === "POST") return execution()
    if (url.pathname === `/v1/workspace/executions/${RUN_ID}`) {
      return details[Math.min(reads++, details.length - 1)]
    }
    return undefined
  })
}

function savedKey(home: string) {
  writeState(home, {
    platform: "/platform",
    secrets: {
      encryptionKey: "a",
      connectionKey: "b",
      authSecret: "c",
      dashboardSecret: "d",
    },
    seeded: {
      apiKey: "lin_saved",
      workflowId: WORKFLOW_ID,
      workflowSlug: "hello-world",
      workspaceSlug: "dev",
      email: "dev@example.com",
      password: "password",
    },
  })
}

async function cli(
  args: string[],
  server: ReturnType<typeof fakeApi>,
  env: NodeJS.ProcessEnv = {}
) {
  const test = testContext({ fetch: server.fetch, env })
  savedKey(test.context.home)
  const code = await main(test.context, args)
  return { code, out: test.out, err: test.err.join("\n") }
}

describe("linea run", () => {
  it("prints each step as it changes and the last step's output", async () => {
    const server = api([
      detail("running", [step("start", 0, { status: "running" })]),
      detail("running", [step("start", 0)]),
      detail("succeeded", [
        step("end", 1, { output: { hello: "world" } }),
        step("start", 0),
      ]),
    ])

    const { code, out } = await cli(
      ["run", "hello-world", "--input", '{"hello":"world"}'],
      server
    )

    expect(code).toBe(0)
    expect(out).toEqual([
      "Started hello-world on http://localhost:4100",
      "  start        running",
      "  start        succeeded",
      "  end          succeeded",
      "Succeeded",
      '{\n  "hello": "world"\n}',
    ])
    expect(server.requests[1]?.body).toEqual({
      triggerPayload: { hello: "world" },
      environment: "dev",
    })
  })

  it("leaves the runtime's own events out of the steps and the output", async () => {
    const final = detail("succeeded", [
      step("start", 0, { output: { hello: "world" } }),
      step("__resumed__", 1, {
        isSystemEvent: true,
        output: { from: "the runtime" },
      }),
    ])

    const { out } = await cli(["run", "hello-world"], api([final]))

    expect(out.join("\n")).not.toContain("__resumed__")
    expect(out.at(-1)).toBe('{\n  "hello": "world"\n}')
  })

  it("exits 1 and names the step when the run fails", async () => {
    const failed = detail("failed", [step("call", 0, { status: "failed" })], {
      error: { message: "The request timed out", stepId: "step-call" },
    })

    const { code, out } = await cli(["run", "hello-world"], api([failed]))

    expect(code).toBe(1)
    expect(out.at(-1)).toBe("Failed at call: The request timed out")
  })

  it("exits 1 when the run is cancelled", async () => {
    const { code, out } = await cli(
      ["run", "hello-world"],
      api([detail("cancelled")])
    )

    expect(code).toBe(1)
    expect(out.at(-1)).toBe("Cancelled")
  })

  it("prints the dashboard link once while a run waits for approval", async () => {
    const paused = detail("paused", [], {
      waitingNodes: [{ nodeId: "review", type: "approval" }],
    })

    const { code, out } = await cli(
      ["run", "hello-world"],
      api([paused, paused, detail("succeeded")])
    )

    expect(code).toBe(0)
    expect(out.filter((line) => line.startsWith("Waiting"))).toEqual([
      `Waiting for approval at review. http://localhost:4101/w/dev/approvals?executionId=${RUN_ID}`,
    ])
  })

  it("links the run page while it waits on an Agent", async () => {
    const paused = detail("paused", [], {
      waitingNodes: [{ nodeId: "research", type: "agent" }],
    })

    const { out } = await cli(
      ["run", "hello-world"],
      api([paused, detail("succeeded")])
    )

    expect(out).toContain(
      `Waiting on the Agent at research. http://localhost:4101/w/dev/executions/${RUN_ID}`
    )
  })

  it("gives no link for a timer or for an API whose dashboard it does not know", async () => {
    const timer = detail("paused", [], {
      waitingNodes: [{ nodeId: "delay", type: "wait" }],
    })
    const approval = detail("paused", [], {
      waitingNodes: [{ nodeId: "review", type: "approval" }],
    })

    const { out } = await cli(
      ["run", "hello-world"],
      api([timer, approval, detail("succeeded")]),
      { LINEA_API_KEY: "lin_mine", LINEA_API_URL: "https://linea.test" }
    )

    expect(out).toContain("Waiting at delay.")
    expect(out).toContain(
      "Waiting for approval at review. Open the run in the dashboard."
    )
  })

  it("keeps stdout to the final detail with --json", async () => {
    const final = detail("succeeded", [step("start", 0)])

    const { code, out, err } = await cli(
      ["run", "hello-world", "--json"],
      api([final])
    )

    expect(code).toBe(0)
    expect(out).toHaveLength(1)
    expect(JSON.parse(out[0] ?? "")).toMatchObject({
      execution: { status: "succeeded" },
    })
    expect(err).toContain("Started hello-world")
  })

  it("stops following on Ctrl-C and says the run continues", async () => {
    const controller = new AbortController()
    const server = api([detail("running")])
    const test = testContext({
      fetch: server.fetch,
      interrupt: () => controller.signal,
      sleep: () => {
        controller.abort()
        return Promise.reject(new Error("aborted"))
      },
    })
    savedKey(test.context.home)

    expect(await main(test.context, ["run", "hello-world"])).toBe(130)
    expect(test.err).toEqual([
      `Stopped following. The run continues: ${RUN_ID}`,
    ])
  })

  it("exits 2 when no Workflow has the slug", async () => {
    const { code, err } = await cli(["run", "missing"], api([]))

    expect(code).toBe(2)
    expect(err).toBe(
      'No Workflow has the slug "missing" on http://localhost:4100.'
    )
  })

  it("lists the ids when two Workflows share a slug", async () => {
    const server = api(
      [],
      [workflow(), workflow({ id: OTHER_ID, applicationId: "second" })]
    )

    const { code, err } = await cli(["run", "hello-world"], server)

    expect(code).toBe(2)
    expect(err).toContain(`${WORKFLOW_ID}  (Application application)`)
    expect(err).toContain(`${OTHER_ID}  (Application second)`)
    expect(server.requests.map(({ method }) => method)).toEqual(["GET"])
  })

  it("passes over an archived Workflow", async () => {
    const server = api(
      [detail("succeeded")],
      [
        workflow({ id: OTHER_ID, archivedAt: "2026-01-01T00:00:00.000Z" }),
        workflow(),
      ]
    )

    expect((await cli(["run", "hello-world"], server)).code).toBe(0)
    expect(server.requests[1]?.url.pathname).toBe(
      `/v1/workflows/${WORKFLOW_ID}/executions`
    )
  })

  it("starts an id without listing", async () => {
    const server = api([detail("succeeded")])

    await cli(["run", WORKFLOW_ID], server)

    expect(server.requests[0]?.method).toBe("POST")
  })

  it.each([
    [{}, "http://localhost:4100", "Bearer lin_saved"],
    [
      { LINEA_API_URL: "http://localhost:4100/" },
      "http://localhost:4100",
      "Bearer lin_saved",
    ],
    [
      { LINEA_API_KEY: "lin_mine" },
      "https://api.getlinea.app",
      "Bearer lin_mine",
    ],
    [
      { LINEA_API_KEY: "lin_mine", LINEA_API_URL: "https://linea.test" },
      "https://linea.test",
      "Bearer lin_mine",
    ],
  ])("with %j calls %s", async (env, url, authorization) => {
    const server = api([detail("succeeded")])

    await cli(["run", "hello-world"], server, env)

    expect(server.requests[0]?.url.origin).toBe(url)
    expect(server.requests[0]?.authorization).toBe(authorization)
  })

  it("never sends the saved local key to another API", async () => {
    const server = api([detail("succeeded")])

    const { code, err } = await cli(["run", "hello-world"], server, {
      LINEA_API_URL: "https://linea.test",
    })

    expect(code).toBe(2)
    expect(err).toContain("only used for http://localhost:4100")
    expect(server.requests).toEqual([])
  })

  it("exits 2 without any key", async () => {
    const test = testContext()

    expect(await main(test.context, ["run", "hello-world"])).toBe(2)
    expect(test.err.join()).toContain("No API key")
  })

  it("exits 2 and names the API when it cannot be reached", async () => {
    const test = testContext()
    savedKey(test.context.home)

    expect(await main(test.context, ["run", "hello-world"])).toBe(2)
    expect(test.err.join()).toContain(
      "Could not reach the API at http://localhost:4100"
    )
  })

  it("exits 2 with the API's status when a start is refused", async () => {
    const server = fakeApi(() => undefined)

    const { code, err } = await cli(["run", WORKFLOW_ID], server)

    expect(code).toBe(2)
    expect(err).toContain("http://localhost:4100 answered 404")
  })

  it("says the run continues when following it fails", async () => {
    const server = fakeApi(({ method }) =>
      method === "POST" ? execution() : undefined
    )

    const { code, err } = await cli(["run", WORKFLOW_ID], server)

    expect(code).toBe(2)
    expect(err).toContain(`The run ${RUN_ID} was started and continues.`)
  })

  it.each(["nope", "[1]", "null", '"text"'])(
    "refuses --input %s",
    async (input) => {
      const server = api([])

      const { code, err } = await cli(
        ["run", "hello-world", "--input", input],
        server
      )

      expect(code).toBe(2)
      expect(err).toContain("--input takes a JSON object")
      expect(server.requests).toEqual([])
    }
  )
})
