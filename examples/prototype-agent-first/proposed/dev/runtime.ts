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
import { askScriptedModel } from "./scripted-model.ts"

const approvalMinutes = 60
const maximumSteps = 8

type Run = AgentRun & { conversationId: string }

export type RuntimeOptions = {
  loadAgent: () => Promise<Agent>
  origin: string
  thinkingMs?: number
  toolTimeoutMs?: number
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value)
}

// Each input under its own name, exactly as the tool will get it.
function toDetails(input: unknown): Record<string, string> {
  const isObject = typeof input === "object" && input !== null
  return Object.fromEntries(
    Object.entries(isObject ? input : { input }).map(([name, value]) => [
      toWords(name),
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
  // Calls that may have happened. The same call is never made again.
  private readonly unknownCalls: { tool: string; input: unknown }[] = []

  constructor(private readonly options: RuntimeOptions) {
    this.teamApi.setPerson(people[1].id)
  }

  get(executionId: string): Run | undefined {
    return this.runs.get(executionId)
  }

  /** Starts a run from a server. It gets a conversation of its own, so the user finds it in their chat. */
  start(content: string): Run | undefined {
    const now = new Date().toISOString()
    const conversationId = this.api.addConversation(null, now).id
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

  /** Plays one message to its end. It never throws: a failure becomes the run's own. */
  async play(turn: DemoTurn): Promise<void> {
    const { message, executionId } = turn
    const run: Run = {
      id: executionId,
      conversationId: message.conversationId,
      status: "running",
      reply: null,
      steps: [],
      approval: null,
    }
    this.runs.set(executionId, run)
    const said = this.said.get(message.conversationId) ?? []
    this.said.set(message.conversationId, [...said, message.content])
    try {
      this.api.setRunning(executionId)
      // One version of the agent for the whole run, so an edit cannot change what was approved.
      const agent = await this.options.loadAgent()
      this.finish(turn, run, await this.converse(agent, turn, run))
    } catch (cause) {
      run.status = "failed"
      this.api.fail(executionId, {
        code: "execution_failed",
        message: errorText(cause),
      })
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
    step.input = parsed.data
    const input = structuredClone(parsed.data)
    const approver = approverOf(tool)
    if (approver) {
      if (this.mayHaveHappened(step)) {
        step.status = "unknown"
        return
      }
      if (!(await this.isApproved(tool, approver, step, run, executionId))) {
        step.status = "rejected"
        return
      }
      // Another run may have lost the same call while this one waited.
      if (this.mayHaveHappened(step)) {
        step.status = "unknown"
        return
      }
    }
    step.status = "running"
    await this.execute(tool, step, input, approver !== null)
  }

  private mayHaveHappened({ tool, input }: Step): boolean {
    return this.unknownCalls.some(
      (call) => call.tool === tool && isDeepStrictEqual(call.input, input)
    )
  }

  // The API settles a request once, whatever is clicked, so this resolves once too.
  private async isApproved(
    tool: AgentTool,
    approver: Approver,
    step: Step,
    run: Run,
    executionId: string
  ): Promise<boolean> {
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
      { expiresInMinutes: approvalMinutes }
    )
    step.status = "waiting"
    step.approval = { by: approver }
    run.status = "needs_approval"
    run.approval = {
      approver,
      question,
      input: step.input,
      url: isTeam ? `${this.options.origin}/team` : this.options.origin,
    }
    const expiry = setTimeout(() => api.timeOut(id), approvalMinutes * 60_000)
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
      step.result = JSON.parse(sent) as unknown
      const isRefusal =
        typeof step.result === "object" &&
        step.result !== null &&
        "error" in step.result
      step.status = isRefusal ? "refused" : "done"
    } catch (cause) {
      if (canChangeThings) {
        this.unknownCalls.push({ tool: step.tool, input: step.input })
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
