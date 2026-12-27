import {
  Linea,
  LineaError,
  type WorkspaceExecutionDetail,
} from "@linealabs/sdk"
import { CliError, type Context } from "./context.js"
import { API_URL, APP_URL } from "./dev.js"
import { readState } from "./state.js"

const HOSTED_API_URL = "https://api.getlinea.app"
const POLL_MS = 1000
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Target = {
  apiKey: string
  baseUrl: string
  /** The workspace's dashboard address, known only for the local Linea. */
  dashboard?: string
}

const origin = (url: string): string | undefined =>
  URL.canParse(url) ? new URL(url).origin : undefined

/** The environment wins. The key `linea dev` saved is only ever sent to the local API. */
export function resolveTarget(context: Context): Target {
  const apiKey = context.env.LINEA_API_KEY || undefined
  const url = context.env.LINEA_API_URL || undefined
  if (apiKey) return { apiKey, baseUrl: url ?? HOSTED_API_URL }
  const seeded = readState(context.home)?.seeded
  if (!seeded) {
    throw new CliError(
      'No API key. Set LINEA_API_KEY, or start a local Linea with "linea dev".'
    )
  }
  if (url && origin(url) !== API_URL) {
    throw new CliError(
      `LINEA_API_URL is ${url} but LINEA_API_KEY is not set. The key saved by "linea dev" is only used for ${API_URL}.`
    )
  }
  return {
    apiKey: seeded.apiKey,
    baseUrl: API_URL,
    dashboard: `${APP_URL}/w/${seeded.workspaceSlug}`,
  }
}

async function workflowId(linea: Linea, reference: string, baseUrl: string) {
  if (uuid.test(reference)) return reference
  const matches = (await linea.workflows.list()).filter(
    (workflow) => workflow.slug === reference && !workflow.archivedAt
  )
  const [first, ...others] = matches
  if (!first) {
    throw new CliError(`No Workflow has the slug "${reference}" on ${baseUrl}.`)
  }
  if (others.length > 0) {
    const list = matches
      .map(({ id, applicationId }) => `  ${id}  (Application ${applicationId})`)
      .join("\n")
    throw new CliError(
      `${matches.length} Workflows have the slug "${reference}". Run one by id:\n${list}`
    )
  }
  return first.id
}

function parseInput(input: string | undefined) {
  if (input === undefined) return undefined
  let value: unknown
  try {
    value = JSON.parse(input)
  } catch {
    value = undefined
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new CliError(
      `--input takes a JSON object, such as '{"hello":"world"}'.`
    )
  }
  return value as Record<string, unknown>
}

function waitingMessage(
  { execution, waitingNodes }: WorkspaceExecutionDetail,
  dashboard: string | undefined
): string {
  const decision = waitingNodes.find(
    ({ type }) => type !== "wait" && type !== "agent"
  )
  const node = decision ?? waitingNodes[0]
  if (!node) return "Paused."
  if (node.type === "wait") return `Waiting at ${node.nodeId}.`
  const what = decision
    ? `Waiting for approval at ${node.nodeId}.`
    : `Waiting on the Agent at ${node.nodeId}.`
  if (!dashboard) return `${what} Open the run in the dashboard.`
  const link = decision
    ? `${dashboard}/approvals?executionId=${execution.id}`
    : `${dashboard}/executions/${execution.id}`
  return `${what} ${link}`
}

const finished = new Set(["succeeded", "failed", "cancelled"])

/** Prints the steps whose status is not the one in `shown`, and records it there. */
function printChanged(
  detail: WorkspaceExecutionDetail,
  shown: Map<string, string>,
  log: (line: string) => void
) {
  for (const step of nodeSteps(detail)) {
    if (shown.get(step.id) === step.status) continue
    shown.set(step.id, step.status)
    const name =
      step.attempt > 1
        ? `${step.nodeId} (attempt ${step.attempt})`
        : step.nodeId
    log(`  ${name.padEnd(12)} ${step.status}`)
  }
}

/** The trace also records the runtime's own events, such as a resume, which are not steps. */
const nodeSteps = ({ steps }: WorkspaceExecutionDetail) =>
  steps
    .filter(({ isSystemEvent }) => !isSystemEvent)
    .toSorted((a, b) => a.sequence - b.sequence)

async function follow(
  context: Context,
  linea: Linea,
  executionId: string,
  { dashboard, log }: { dashboard?: string; log: (line: string) => void },
  signal: AbortSignal
) {
  const shown = new Map<string, string>()
  let waiting = ""
  for (;;) {
    const detail = await linea.executions.get(executionId, { signal })
    printChanged(detail, shown, log)
    if (finished.has(detail.execution.status)) return detail
    const message =
      detail.execution.status === "paused"
        ? waitingMessage(detail, dashboard)
        : ""
    if (message && message !== waiting) log(message)
    waiting = message
    await context.sleep(POLL_MS, signal)
  }
}

function summarise(context: Context, detail: WorkspaceExecutionDetail) {
  const { execution, steps } = detail
  if (execution.status === "cancelled") return context.out("Cancelled")
  if (execution.status === "failed") {
    const step = steps.find(({ id }) => id === execution.error?.stepId)
    const where = step?.nodeId ?? execution.error?.stepId
    const at = where ? ` at ${where}` : ""
    const reason = execution.error?.message ?? "no reason recorded"
    return context.out(`Failed${at}: ${reason}`)
  }
  context.out("Succeeded")
  // The run detail has no output of its own: it is what the last step to succeed returned.
  const last = nodeSteps(detail).findLast(
    ({ status }) => status === "succeeded"
  )
  if (last?.output) context.out(JSON.stringify(last.output, null, 2))
}

/** Returns the exit code: 0 succeeded, 1 failed or cancelled, 130 stopped following. */
export async function run(
  context: Context,
  reference: string,
  { input, json }: { input?: string; json?: boolean }
): Promise<number> {
  const payload = parseInput(input)
  const { apiKey, baseUrl, dashboard } = resolveTarget(context)
  const linea = new Linea({ apiKey, baseUrl, fetch: context.fetch })
  // With --json, stdout carries the final detail and nothing else.
  const log = json ? context.err : context.out
  let started: string | undefined
  let signal: AbortSignal | undefined
  try {
    const id = await workflowId(linea, reference, baseUrl)
    const execution = await linea.executions.start(id, { input: payload })
    started = execution.id
    log(`Started ${reference} on ${baseUrl}`)
    signal = context.interrupt()
    const detail = await follow(
      context,
      linea,
      execution.id,
      { dashboard, log },
      signal
    )
    if (json) context.out(JSON.stringify(detail))
    else summarise(context, detail)
    return detail.execution.status === "succeeded" ? 0 : 1
  } catch (error) {
    if (signal?.aborted) {
      context.err(`Stopped following. The run continues: ${started}`)
      return 130
    }
    if (!(error instanceof LineaError)) throw error
    const lost = started ? ` The run ${started} was started and continues.` : ""
    throw new CliError(`${describe(error, baseUrl)}${lost}`, { cause: error })
  }
}

function describe(error: LineaError, baseUrl: string): string {
  if (error.name === "LineaNetworkError") {
    return `Could not reach the API at ${baseUrl}. Is it running? "linea dev" starts a local one.`
  }
  if (error.name === "LineaApiError") {
    return `${baseUrl} answered ${error.status}: ${error.message}`
  }
  return error.message
}
