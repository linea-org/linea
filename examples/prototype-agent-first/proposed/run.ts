// PROPOSED, not part of the Linea SDK: what a run reports about its tools.
import type { Approver } from "./agent.ts"

/** `refused`: your code said no and nothing happened. `unknown`: it may have happened, so it is not repeated. */
export type StepStatus =
  "running" | "waiting" | "done" | "refused" | "rejected" | "failed" | "unknown"

export type Step = {
  /** The same as the `callId` its tool gets. */
  id: string
  tool: string
  input: unknown
  status: StepStatus
  result?: unknown
  /** Only for a tool that had to ask. */
  approval?: {
    by: Approver
    /** What the approver was asked. */
    question: string
    comment?: string
    hasTimedOut?: boolean
  }
}

export type AgentRun = {
  id: string
  status: "running" | "needs_approval" | "done" | "failed" | "unknown"
  reply: string | null
  /** Why a run `failed`. */
  error: string | null
  steps: Step[]
  /** What is asked, of whom and where they answer, while the run waits. */
  approval: {
    approver: Approver
    question: string
    input: unknown
    url: string
  } | null
}

export type RunInput = {
  input: string
  /** The user's id in your own system. */
  user: string
}

/** "findOrder" reads "Find order". */
export function toWords(name: string): string {
  const words = name.replaceAll(/([a-z\d])([A-Z])/g, "$1 $2").toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
