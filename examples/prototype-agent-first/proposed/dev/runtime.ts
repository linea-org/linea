// Plays the part Linea would: asks the model, runs the developer's tools, and holds a tool back until a person approves it.
import { isDeepStrictEqual } from "node:util"
import { setTimeout as wait } from "node:timers/promises"
import { DemoApi, people, type DemoTurn } from "linea-demo-kit"
import { z } from "zod"
import {
  approverOf,
  type Agent,
  type AgentTool,
  type Approver,
} from "../agent.ts"
import { toWords, type AgentRun, type Step } from "../run.ts"
import { workflowIdOf } from "./load-agent.ts"
import { askScriptedModel } from "./scripted-model.ts"

const maximumSteps = 8

type Run = AgentRun & { conversationId: string }

// A call that runs, or that may have happened.
type Call = {
  tool: string
  input: unknown
  isUnknown: boolean
  ended: Promise<void>
}

export type RuntimeOptions = {
  /** Finds the agent that a Conversation was started with. */
  loadAgent: (workflowId: string) => Promise<Agent>
  origin: string
  approvalMinutes?: number
  thinkingMs?: number
  toolTimeoutMs?: number
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    isObject(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
}

// Whether JSON can carry a value whole. It would quietly change a Map, a Date or Infinity.
function isPlainJson(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value)
  if (Array.isArray(value)) return Array.from(value).every(isPlainJson)
  if (!isObject(value)) {
    return value === null || ["string", "boolean"].includes(typeof value)
  }
  return (
    isPlainObject(value) &&
    // JSON leaves out a value that is undefined, and so the tool does not get it either.
    Object.values(value).every((one) => one === undefined || isPlainJson(one))
  )
}

// An Error says that something went wrong, and a fetch Response or a Map becomes `{}` in JSON, whatever it held.
function isUnreadable(result: unknown, sent: string): boolean {
  if (result instanceof Error) return true
  return sent === "{}" && !isPlainObject(result)
}

// A text that would read as another value, such as "true", or whose spaces a page would not show.
function isMisleading(text: string): boolean {
  if (/^$|^\s|\s$|\s\s|[^\S \n]/.test(text)) return true
  try {
    return typeof JSON.parse(text) !== "number"
  } catch {
    return false
  }
}

// Text stands as it is unless it would mislead. Everything else is written as JSON.
function asText(value: unknown): string {
  if (typeof value === "string" && !isMisleading(value)) return value
  return JSON.stringify(value).replaceAll(
    /(?<=\s)\s|[^\S ]/g,
    (space) =>
      String.raw`\u${(space.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}`
  )
}

// Each input under its own name, exactly as the tool will get it.
function toDetails(input: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(isObject(input) ? input : { input }).map(([name, value]) => [
      asText(name),
      asText(value),
    ])
  )
}

// What a model is told about a tool's input: the name and type of each value.
function inputsOf(input: z.ZodType): Record<string, string> {
  const { properties = {} } = z.toJSONSchema(input, {
    io: "input",
    unrepresentable: "any",
  })
  return Object.fromEntries(
    Object.entries(properties).map(([name, property]) => [
      name,
      typeof property === "object" ? String(property.type) : "",
    ])
  )
}

export class AgentRuntime {
  /** The simulated Linea API as the person chatting sees it. */
  readonly api = new DemoApi({ onMessage: (turn) => this.play(turn) })
  /** The same for the team. A request lives in one of the two, so nobody can answer, or even read, the other's. */
  readonly teamApi = new DemoApi()
  /** The demo's stand-in for a connection that drops just after the tool has run. */
  losesNextResult = false
  private readonly runs = new Map<string, Run>()
  private readonly said = new Map<string, string[]>()
  // For all agents together: two of them may share the code behind a tool.
  private readonly calls = new Set<Call>()
  private isStopped = false

  constructor(private readonly options: RuntimeOptions) {
    this.teamApi.setPerson(people[1].id)
  }

  get(executionId: string): Run | undefined {
    return this.runs.get(executionId)
  }

  /** Starts a run from a server. It gets a conversation of its own, so the user finds it in their chat. */
  start(agentName: string, content: string): Run | undefined {
    const { id: conversationId } = this.api.addConversation(
      null,
      new Date().toISOString(),
      people[0].id,
      workflowIdOf(agentName)
    )
    const executionId = this.api.startRun(conversationId)
    const message = this.api.addMessage({
      conversationId,
      role: "user",
      content,
      executionId,
    })
    void this.play({ message, executionId })
    return this.get(executionId)
  }

  /** Starts no more calls that could change something, and resolves when none is running. */
  async stop(): Promise<void> {
    this.isStopped = true
    await Promise.all([...this.calls].map(({ ended }) => ended))
  }

  /** Plays one message to its end. It never throws: a failure becomes the run's own. */
  async play(turn: DemoTurn): Promise<void> {
    const { message, executionId } = turn
    const run: Run = {
      id: executionId,
      conversationId: message.conversationId,
      status: "running",
      reply: null,
      error: null,
      steps: [],
      approval: null,
    }
    this.runs.set(executionId, run)
    const said = this.said.get(message.conversationId) ?? []
    this.said.set(message.conversationId, [...said, message.content])
    try {
      this.api.setRunning(executionId)
      // One version of the agent for the whole run, so an edit cannot change what was approved.
      const workflowId = this.api.workflowOf(message.conversationId)
      const agent = await this.options.loadAgent(workflowId)
      this.finish(turn, run, await this.converse(agent, turn, run))
    } catch (cause) {
      const error = errorText(cause)
      run.status = "failed"
      run.error = error
      const step = run.steps.at(-1)
      if (step?.status === "running") {
        step.status = "failed"
        step.result = { error }
      }
      this.api.fail(executionId, { code: "execution_failed", message: error })
    }
  }

  private async converse(
    agent: Agent,
    { message, executionId }: DemoTurn,
    run: Run
  ): Promise<string> {
    const said = [...(this.said.get(message.conversationId) ?? [])]
    while (run.steps.length < maximumSteps) {
      await wait(this.options.thinkingMs ?? 600)
      const answer = askScriptedModel({
        instructions: agent.instructions,
        tools: Object.entries(agent.tools).map(([name, { input }]) => ({
          name,
          inputs: inputsOf(input),
        })),
        said,
        steps: run.steps,
      })
      if ("reply" in answer) return answer.reply
      const tool = agent.tools[answer.call]
      if (!tool) throw new Error(`The agent has no tool named ${answer.call}`)
      const step: Step = {
        id: crypto.randomUUID(),
        tool: answer.call,
        input: answer.input,
        status: "running",
      }
      run.steps.push(step)
      await this.take(tool, step, run, executionId)
    }
    throw new Error(`The agent stopped after ${maximumSteps} steps`)
  }

  private async take(
    tool: AgentTool,
    step: Step,
    run: Run,
    executionId: string
  ): Promise<void> {
    const parsed = tool.input.safeParse(step.input)
    if (!parsed.success) {
      step.status = "failed"
      const issues = parsed.error.issues.map(
        ({ path, message }) => `${path.join(".")}: ${message}`
      )
      step.result = { error: issues.join("; ") }
      return
    }
    const approver = approverOf(tool)
    if (!approver) {
      step.input = parsed.data
      await this.execute(tool, step, structuredClone(parsed.data), false)
      return
    }
    if (!isPlainJson(parsed.data)) {
      throw new Error(
        `${step.tool}: its input holds something that is not plain JSON, so an approver could not see all of it`
      )
    }
    // What is shown and what runs are both read from this one text.
    const approved = JSON.stringify(parsed.data)
    step.input = JSON.parse(approved) as unknown
    if (this.sameCall(step)?.isUnknown) {
      step.status = "unknown"
      return
    }
    if (!(await this.isApproved(tool, approver, step, run, executionId))) {
      step.status = "rejected"
      return
    }
    step.status = "running"
    await this.runAlone(step, () =>
      this.execute(tool, step, JSON.parse(approved), true)
    )
  }

  private sameCall({ tool, input }: Step): Call | undefined {
    return [...this.calls].find(
      (call) => call.tool === tool && isDeepStrictEqual(call.input, input)
    )
  }

  // Holds a call back while the same one runs, and for good when that one may have happened.
  private async runAlone(
    step: Step,
    execute: () => Promise<void>
  ): Promise<void> {
    let same = this.sameCall(step)
    while (same && !same.isUnknown) {
      await same.ended
      same = this.sameCall(step)
    }
    if (same) {
      step.status = "unknown"
      return
    }
    if (this.isStopped) throw new Error("The demo was reset")
    // No await from the check above to `add`, or two calls could both pass it.
    const { tool, input } = step
    const call: Call = {
      tool,
      input,
      isUnknown: false,
      ended: execute().then(() => {
        call.isUnknown = step.status === "unknown"
        if (!call.isUnknown) this.calls.delete(call)
      }),
    }
    this.calls.add(call)
    await call.ended
  }

  // The API settles a request once, whatever is clicked, so this resolves once too.
  private async isApproved(
    tool: AgentTool,
    approver: Approver,
    step: Step,
    run: Run,
    executionId: string
  ): Promise<boolean> {
    const { approvalMinutes: expiresInMinutes = 60 } = this.options
    const isTeam = approver === "team"
    const api = isTeam ? this.teamApi : this.api
    const question = tool.question
      ? tool.question(structuredClone(step.input))
      : `Allow "${toWords(step.tool)}"?`
    const { id, settled } = api.requestApproval(
      // The team's copy of the run is only there to hold the request.
      isTeam ? api.startRun(null) : executionId,
      {
        title: question.slice(0, 200),
        description: isTeam
          ? `${tool.description.replace(/\.$/, "")}. Asked by Nadia.`
          : tool.description,
        details: toDetails(step.input),
      },
      { expiresInMinutes }
    )
    step.status = "waiting"
    step.approval = { by: approver, question }
    run.status = "needs_approval"
    run.approval = {
      approver,
      question,
      input: step.input,
      url: isTeam ? `${this.options.origin}/team` : this.options.origin,
    }
    const expiry = setTimeout(() => api.timeOut(id), expiresInMinutes * 60_000)
    expiry.unref()
    const { decision, executionId: askedIn } = await settled
    clearTimeout(expiry)
    if (isTeam) api.succeed(askedIn)
    if (decision?.comment) step.approval.comment = decision.comment
    if (decision?.reason === "timeout") step.approval.hasTimedOut = true
    run.status = "running"
    run.approval = null
    return decision?.outcome === "approved"
  }

  private async execute(
    tool: AgentTool,
    step: Step,
    input: unknown,
    canChangeThings: boolean
  ): Promise<void> {
    const isLost = canChangeThings && this.losesNextResult
    if (isLost) this.losesNextResult = false
    const timeout = new AbortController()
    try {
      const result: unknown = await Promise.race([
        tool.run(input, { callId: step.id, user: "nadia" }),
        wait(this.options.toolTimeoutMs ?? 30_000, undefined, {
          signal: timeout.signal,
        }).then(() => {
          throw new Error(`${step.tool} did not answer in time`)
        }),
      ])
      if (isLost) throw new Error("The result was lost")
      // What the API would carry: plain JSON, or nothing.
      const sent = JSON.stringify(result ?? null)
      if (isUnreadable(result, sent)) {
        throw new Error(
          `${step.tool} returned an Error, a Response or something else that JSON cannot hold`
        )
      }
      const received = JSON.parse(sent) as unknown
      // Many clients answer `error: null` when all went well. Only a text says that nothing happened.
      const error = isObject(received) ? (received.error ?? null) : null
      const isRefusal = typeof error === "string" && error !== ""
      if (error !== null && !isRefusal) {
        throw new Error(`${step.tool} returned an \`error\` that is not a text`)
      }
      step.result = received
      step.status = isRefusal ? "refused" : "done"
    } catch (cause) {
      if (canChangeThings) {
        step.status = "unknown"
      } else {
        step.status = "failed"
        step.result = { error: errorText(cause) }
      }
    } finally {
      timeout.abort()
    }
  }

  private finish(turn: DemoTurn, run: Run, reply: string): void {
    run.reply = reply
    if (run.steps.at(-1)?.status !== "unknown") {
      run.status = "done"
      this.api.reply(turn, reply)
      return
    }
    run.status = "unknown"
    this.api.addMessage({
      conversationId: turn.message.conversationId,
      role: "assistant",
      content: reply,
      executionId: turn.executionId,
      respondsToMessageId: turn.message.id,
    })
    this.api.fail(turn.executionId, {
      code: "action_outcome_unknown",
      message: "Unknown, check before retrying",
    })
  }
}
