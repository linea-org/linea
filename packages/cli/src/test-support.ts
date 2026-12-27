import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Context } from "./context.js"

export const temporaryDirectory = () =>
  mkdtempSync(join(tmpdir(), "linea-cli-"))

export function platformClone(): string {
  const platform = temporaryDirectory()
  mkdirSync(join(platform, "docker", "local"), { recursive: true })
  writeFileSync(
    join(platform, "docker", "local", "compose.yml"),
    "services: {}"
  )
  return platform
}

export function testContext(overrides: Partial<Context> = {}) {
  const out: string[] = []
  const err: string[] = []
  const context: Context = {
    env: {},
    home: temporaryDirectory(),
    cwd: "/",
    fetch: () => Promise.reject(new TypeError("no API in this test")),
    docker: () => ({ status: 0, stdout: "" }),
    portInUse: () => Promise.resolve(false),
    confirm: undefined,
    sleep: () => Promise.resolve(),
    interrupt: () => new AbortController().signal,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    ...overrides,
  }
  return { context, out, err }
}

export const WORKFLOW_ID = "11111111-1111-4111-8111-111111111111"
export const RUN_ID = "22222222-2222-4222-8222-222222222222"
const now = "2026-01-01T00:00:00.000Z"

export const workflow = (fields: Record<string, unknown> = {}) => ({
  id: WORKFLOW_ID,
  workspaceId: "workspace",
  applicationId: "application",
  name: "Hello world",
  slug: "hello-world",
  description: null,
  publishedVersionId: "version",
  draftGraph: null,
  draftUpdatedAt: null,
  archivedAt: null,
  scratch: false,
  createdAt: now,
  updatedAt: now,
  ...fields,
})

export const execution = (fields: Record<string, unknown> = {}) => ({
  id: RUN_ID,
  workspaceId: "workspace",
  workflowId: WORKFLOW_ID,
  workflowVersionId: "version",
  environmentId: "environment",
  workflowContractRevisionId: null,
  status: "queued",
  origin: "native",
  trigger: "api",
  triggerPayload: null,
  environment: "dev",
  triggeredByUserId: null,
  externalSubjectId: null,
  error: null,
  costMicros: "0",
  costUnpriced: null,
  tokensInput: 0,
  tokensOutput: 0,
  startedAt: now,
  completedAt: null,
  createdAt: now,
  ...fields,
})

export const step = (
  nodeId: string,
  sequence: number,
  fields: Record<string, unknown> = {}
) => ({
  id: `step-${nodeId}`,
  executionId: RUN_ID,
  workspaceId: "workspace",
  traceId: "trace",
  spanId: `span-${nodeId}`,
  parentSpanId: null,
  name: nodeId,
  startedAt: now,
  endedAt: now,
  status: "succeeded",
  attributes: null,
  nodeId,
  sequence,
  attempt: 1,
  input: null,
  output: null,
  error: null,
  idempotencyKey: null,
  costMicros: "0",
  tokensInput: 0,
  tokensOutput: 0,
  model: null,
  provider: null,
  replayedFromStepId: null,
  createdAt: now,
  isSystemEvent: false,
  ...fields,
})

export const detail = (
  status: string,
  steps: unknown[] = [],
  fields: {
    error?: unknown
    waitingNodes?: { nodeId: string; type: string }[]
  } = {}
) => ({
  execution: execution({ status, error: fields.error ?? null }),
  steps,
  nodeConfigs: {},
  replayable: false,
  waitingNodes: fields.waitingNodes ?? [],
  nestedAgents: [],
  traceContentRestricted: false,
})

export type Request = {
  method: string
  url: URL
  authorization: string | null
  body: unknown
}

/** An API that answers each request with what `answer` returns, or a 404. */
export function fakeApi(answer: (request: Request) => unknown) {
  const requests: Request[] = []
  const fetch = (
    input: string | URL | globalThis.Request,
    init?: RequestInit
  ) => {
    const call = new globalThis.Request(input, init)
    return call.text().then((text) => {
      const request = {
        method: call.method,
        url: new URL(call.url),
        authorization: call.headers.get("authorization"),
        body: text ? (JSON.parse(text) as unknown) : undefined,
      }
      requests.push(request)
      const body = answer(request)
      return body === undefined
        ? Response.json({ message: "Not found" }, { status: 404 })
        : Response.json(body)
    })
  }
  return { fetch, requests }
}
