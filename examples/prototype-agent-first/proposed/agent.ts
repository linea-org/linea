// PROPOSED, not part of the Linea SDK: how a developer would define an agent.
import type { z } from "zod"

/** What a tool gets besides its input. */
export type ToolContext = {
  /** The same for one call however often it is sent. Pass it on as your payment provider's idempotency key. */
  callId: string
  /** Who the agent is working for. */
  user: string
}

/** `user` is the person chatting with the agent. `team` is someone who answers on the team page. */
export type Approver = "user" | "team"

export type AgentTool = {
  description: string
  input: z.ZodType
  readOnly?: boolean
  approver?: Approver
  question?: (input: unknown) => string
  run: (input: unknown, context: ToolContext) => unknown
}

type ToolBase<Input extends z.ZodType> = {
  /** What it does. The model reads it, and so does the person who is asked. */
  description: string
  /** What the model has to give. A tool that asks can only take plain JSON, so that the approver sees all of it. */
  input: Input
  /**
   * Your code. Return `{ error: "..." }` when you know that nothing happened, and the agent passes it on.
   * `error: null` is no error. When a tool that is not `readOnly` throws, or returns any other `error`,
   * an `Error` or a fetch `Response`, its outcome is unknown: the same call is not made again.
   * So read a `Response` yourself, and check its status.
   */
  run: (input: z.output<Input>, context: ToolContext) => unknown
}

type ReadOnlyTool = {
  /** It changes nothing, so it runs without asking. Every other tool waits until a person approves. */
  readOnly: true
  approver?: never
  question?: never
}

type AskingTool<Input extends z.ZodType> = {
  readOnly?: false
  /** Who may approve. `team` when you leave it out. */
  approver?: Approver
  /** What the approver is asked. They always see the exact input too. */
  question?: (input: z.output<Input>) => string
}

/** One function of yours that the agent may call. */
export function tool<Input extends z.ZodType>(
  definition: ToolBase<Input> & (ReadOnlyTool | AskingTool<Input>)
): AgentTool {
  // The runtime parses the input with this same schema before it calls any function here.
  return definition as unknown as AgentTool
}

/** Who has to approve a tool. Anything unclear asks the team. */
export function approverOf({ readOnly, approver }: AgentTool): Approver | null {
  if (readOnly === true) return null
  return approver === "user" ? "user" : "team"
}

export type Agent = {
  name: string
  /** Only the scripted stand-in exists in this prototype. */
  model: "scripted"
  instructions: string
  tools: Record<string, AgentTool>
}

// Types say the same, but this also runs for someone who skipped them.
function checkTools({ tools }: Agent): void {
  for (const [name, tool] of Object.entries(tools)) {
    const { readOnly, approver, question } = tool
    if (readOnly !== undefined && typeof readOnly !== "boolean") {
      throw new Error(`${name}: readOnly must be true or false`)
    }
    if (approver !== undefined && approver !== "user" && approver !== "team") {
      throw new Error(`${name}: approver must be "user" or "team"`)
    }
    if (readOnly && (approver || question)) {
      throw new Error(
        `${name}: a readOnly tool never asks, so it cannot have an approver or a question`
      )
    }
  }
}

/** Throws when a tool's settings contradict each other. */
export function defineAgent(agent: Agent): Agent {
  checkTools(agent)
  return agent
}
