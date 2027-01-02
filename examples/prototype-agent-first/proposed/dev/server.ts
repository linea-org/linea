// PROPOSED, not part of the Linea SDK: the local server. It serves the page, the simulated
// Linea API and the developer's tools from one local process. Everything but the order data is kept in memory.
import { readFileSync } from "node:fs"
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { build } from "esbuild"
import { readOrders, resetOrders } from "../../shop/orders.ts"
import type { AgentRun, RunInput } from "../run.ts"
import {
  loadAgent,
  loadAgentOf,
  loadAgents,
  workflowIdOf,
} from "./load-agent.ts"
import { RequestError } from "./request-error.ts"
import { AgentRuntime } from "./runtime.ts"

const port = Number(process.env.PORT ?? 4114)
const teamPrefix = "/team-api"
const origin = `http://localhost:${port}`

type Answer = { status: number; type: string; body: string }

const newRuntime = () => new AgentRuntime({ loadAgent: loadAgentOf, origin })
let runtime = newRuntime()
// Changes with each reset and restart, so that every open page starts again with it.
let generation = crypto.randomUUID()
// The SDK sends a write again when its answer is lost, with the same key. The real API answers that from memory, and so does this.
let answers = new Map<string, Promise<Answer>>()
let page = new Map<string, Answer>()

const json = (status: number, value: unknown): Answer => ({
  status,
  type: "application/json",
  body: JSON.stringify(value, null, 2),
})
const failure = (status: number, cause: unknown): Answer =>
  json(status, { error: cause instanceof Error ? cause.message : cause })

function send(response: ServerResponse, answer: Answer): void {
  response.writeHead(answer.status, {
    "content-type": answer.type,
    "cache-control": "no-store",
    // Another website must not show the team page in a frame and have someone click Approve in it.
    "content-security-policy": "frame-ancestors 'none'",
  })
  response.end(answer.body)
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString("utf8")
}

function parseObject(body: string): Record<string, unknown> {
  let value: unknown
  try {
    value = JSON.parse(body)
  } catch {
    // Refused below, like any other body that is not an object.
  }
  if (typeof value !== "object" || value === null) {
    throw new RequestError(400, "The body must be a JSON object")
  }
  return value as Record<string, unknown>
}

function decodePart(part: string): string {
  try {
    return decodeURIComponent(part)
  } catch {
    throw new RequestError(400, "The address is not valid")
  }
}

async function buildPage(): Promise<void> {
  const { outputFiles } = await build({
    entryPoints: { main: "proposed/dev/main.tsx" },
    bundle: true,
    write: false,
    outdir: "dist/page",
    format: "esm",
    target: "es2022",
    jsx: "automatic",
    loader: { ".woff2": "dataurl" },
    logLevel: "silent",
  })
  const file = (extension: string, type: string): [string, Answer] => [
    `/main${extension}`,
    {
      status: 200,
      type,
      body:
        outputFiles.find(({ path }) => path.endsWith(extension))?.text ?? "",
    },
  ]
  page = new Map([file(".js", "text/javascript"), file(".css", "text/css")])
}

// The real API reports no steps. Here they travel in the `output` of a run, where the SDK lets any JSON through.
function withSteps(body: string): string {
  const execution = JSON.parse(body) as { id: string; status: string }
  const run = runtime.get(execution.id)
  // A request to the team is not in this API, so the run has to say for itself that it waits.
  const status = run?.status === "needs_approval" ? "paused" : execution.status
  return JSON.stringify({
    ...execution,
    status,
    output: { steps: run?.steps ?? [] },
  })
}

function callApi(
  request: IncomingMessage,
  path: string,
  body: string,
  signal: AbortSignal
): Promise<Response> {
  const isTeam = path.startsWith(teamPrefix)
  const api = isTeam ? runtime.teamApi : runtime.api
  const apiPath = isTeam ? path.slice(teamPrefix.length) : path
  return api.fetch(`${origin}${apiPath}`, {
    method: request.method,
    headers: Object.entries(request.headers).map(([name, value]) => [
      name,
      String(value),
    ]),
    body: body || undefined,
    signal,
  })
}

async function answerApi(
  request: IncomingMessage,
  response: ServerResponse,
  path: string
): Promise<void> {
  const closed = new AbortController()
  response.once("close", () => closed.abort())
  const body = await readBody(request)
  if (body) parseObject(body)
  const { "idempotency-key": givenKey, authorization } = request.headers
  // With the caller's token, so that nobody gets an answer meant for someone else.
  const key =
    givenKey && `${request.method} ${path} ${authorization} ${givenKey}`
  const answer = async (signal: AbortSignal): Promise<Answer> => {
    const answered = await callApi(request, path, body, signal)
    return {
      status: answered.status,
      type: "application/json",
      body: await answered.text(),
    }
  }

  if (key) {
    // Not stopped when the page goes away: the write has been asked for.
    const earlier = answers.get(key) ?? answer(new AbortController().signal)
    answers.set(key, earlier)
    const result = await earlier
    if (result.status >= 400) answers.delete(key)
    return send(response, result)
  }
  if (/^(\/team-api)?\/v1\/user\/events/.test(path)) {
    const stream = await callApi(request, path, body, closed.signal)
    response.writeHead(stream.status, {
      "content-type": stream.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store",
    })
    if (!stream.body) return void response.end()
    return pipeline(Readable.fromWeb(stream.body as never), response)
  }
  const result = await answer(closed.signal)
  const isRun = /^\/v1\/user\/executions\/[^/]+$/.test(path)
  if (isRun && result.status === 200) result.body = withSteps(result.body)
  // 204 has no body.
  if (result.status === 204) return void response.writeHead(204).end()
  send(response, result)
}

function publicRun(run: AgentRun): AgentRun {
  const { id, status, reply, error, steps, approval } = run
  return { id, status, reply, error, steps, approval }
}

async function startRun(name: string, body: string): Promise<Answer> {
  const { input, user } = parseObject(body) as Partial<RunInput>
  if (typeof input !== "string" || input.trim() === "") {
    return failure(400, "`input` must be some text")
  }
  if (user !== "nadia") {
    return failure(400, 'This prototype has one user: "nadia"')
  }
  const agent = await loadAgent(name)
  const run = runtime.start(agent.name, input)
  return run ? json(201, publicRun(run)) : failure(500, "The run is missing")
}

async function answerPage(
  request: IncomingMessage,
  path: string
): Promise<Answer> {
  const route = `${request.method} ${path}`
  const agentPath = /^\/proposed\/agents\/([^/]+)(\/runs)?$/.exec(path)
  const runId = /^\/proposed\/runs\/([^/]+)$/.exec(path)?.[1]
  const name = agentPath?.[1] && decodePart(agentPath[1])
  if (name && request.method === "POST" && agentPath[2]) {
    return startRun(name, await readBody(request))
  }
  if (name && request.method === "GET" && !agentPath[2]) {
    const agent = await loadAgent(name)
    return json(200, { workflowId: workflowIdOf(agent.name) })
  }
  if (runId && request.method === "GET") {
    const run = runtime.get(runId)
    return run ? json(200, publicRun(run)) : failure(404, "No such run")
  }
  switch (route) {
    case "GET /":
    case "GET /team":
      await buildPage()
      return {
        status: 200,
        type: "text/html",
        body: readFileSync("proposed/dev/index.html", "utf8"),
      }
    case "GET /demo/orders":
      return json(200, readOrders())
    case "GET /demo/state":
      return json(200, {
        generation,
        losesNextResult: runtime.losesNextResult,
      })
    case "POST /demo/lose-next-result":
      runtime.losesNextResult = !runtime.losesNextResult
      return json(200, {})
    case "POST /demo/reset":
      // A tool that is still running would write its change after the reset.
      await runtime.stop()
      runtime = newRuntime()
      generation = crypto.randomUUID()
      answers = new Map()
      resetOrders()
      return json(200, {})
    default:
      return page.get(path) ?? failure(404, "Not found")
  }
}

// Another website open in the same browser must not reach this server.
function isOwnRequest({ headers }: IncomingMessage): boolean {
  const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`])
  return (
    hosts.has(headers.host ?? "") &&
    (!headers.origin || hosts.has(headers.origin.replace("http://", "")))
  )
}

const server = createServer((request, response) => {
  if (!isOwnRequest(request)) return send(response, failure(403, "Not allowed"))
  const path = request.url ?? "/"
  const work = /^(\/team-api)?\/v1\//.test(path)
    ? answerApi(request, response, path)
    : answerPage(request, path.split("?")[0] ?? "/").then((answer) =>
        send(response, answer)
      )
  work.catch((cause: unknown) => {
    // A page that has gone away needs no answer.
    if (response.headersSent || response.destroyed) response.destroy()
    else {
      const status = cause instanceof RequestError ? cause.status : 500
      send(response, failure(status, cause))
    }
  })
})

server.once("error", (cause: NodeJS.ErrnoException) => {
  console.error(
    cause.code === "EADDRINUSE"
      ? `Port ${port} is in use. Choose another: PORT=4120 pnpm start`
      : cause.message
  )
  process.exit(1)
})
server.listen(port, "127.0.0.1", () => {
  console.log(`\n  Chat   ${origin}`)
  console.log(`  Team   ${origin}/team`)
  console.log(`  Agent  agents/support.ts (edit it, then reload the page)`)
  console.log(`  Model  scripted: no AI, no key, no network\n`)
  loadAgents().catch((cause: Error) => console.error(cause.message))
})
