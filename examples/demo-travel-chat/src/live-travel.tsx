import type { Execution, Message } from "@linealabs/sdk/user"
import { useLineaUser } from "@linealabs/sdk-react"
import type { LiveConfig } from "linea-demo-kit"
import { useEffect, useState } from "react"
import { Bubble, type TravelService } from "./travel-assistant"
import { lisbonTrip, moveFlight, setSampleTrip } from "./trips"

/** What demo-kit/live/workflows.mjs ends with. */
type Result = { moved?: boolean; reply?: string }

function resultOf(execution: Execution | undefined): Result {
  if (execution?.status !== "succeeded") return {}
  return (execution.output as { variables?: Result } | null)?.variables ?? {}
}

const finished = new Set(["succeeded", "failed", "cancelled"])
const firstWaitMs = 2_000
const longestWaitMs = 16_000

/**
 * Reads the run until it ends. ConversationView already follows it with `useExecution`, and a second one here would
 * hold another of the three event streams that a person may have. It also loads its messages again when the run ends,
 * so a new `message` is the time to look, and the reads in between can be rare.
 */
function useResult(message: Message): Result {
  const client = useLineaUser()
  const { executionId } = message
  const [ended, setEnded] = useState<Execution>()
  const hasEnded = ended !== undefined
  useEffect(() => {
    if (!executionId || hasEnded) return
    let timeout: ReturnType<typeof setTimeout> | undefined
    let isActive = true
    async function read(id: string, waitMs: number) {
      const latest = await client.executions.get(id).then(
        ({ current }) => current,
        // ConversationView reports it, and the next read may work.
        () => undefined
      )
      if (!isActive) return
      if (latest && finished.has(latest.status)) setEnded(latest)
      else {
        const nextWaitMs = Math.min(waitMs * 2, longestWaitMs)
        timeout = setTimeout(() => void read(id, nextWaitMs), waitMs)
      }
    }
    void read(executionId, firstWaitMs)
    return () => {
      isActive = false
      clearTimeout(timeout)
    }
  }, [client, message, executionId, hasEnded])
  return resultOf(ended)
}

/** Moves the flight on the page once the run says so, and shows a fixed answer, which Linea does not save as a message. */
function RunResult({ message }: Readonly<{ message: Message }>) {
  const { conversationId } = message
  const { moved, reply } = useResult(message)
  useEffect(() => {
    if (moved) moveFlight(conversationId)
  }, [moved, conversationId])
  return reply ? <p className="fixed-answer">{reply}</p> : null
}

function LiveMessage({ message }: Readonly<{ message: Message }>) {
  return (
    <>
      <Bubble message={message} />
      {message.role === "assistant" ? (
        <small className="by-ai">Written by AI</small>
      ) : null}
      {message.role === "user" && message.executionId ? (
        <RunResult message={message} />
      ) : null}
    </>
  )
}

export function liveTravel({ workflowIds }: LiveConfig): TravelService {
  setSampleTrip(lisbonTrip)
  return {
    workflowId: workflowIds.travel,
    newTripTitle: "Long weekend in Lisbon",
    starters: [
      // The Workflow sends exactly this to the team.
      "Move my flight to Friday",
      "What can I bring as luggage?",
      "Book an airport transfer",
    ],
    Message: LiveMessage,
    runLabels: {
      paused: "Waiting for the travel team",
      succeeded: "Fixed answer from the workflow",
    },
  }
}

export const liveNote =
  "Trips, messages and runs are real. An answer marked Written by AI comes from a model and can be wrong, and the others are fixed texts. Your team decides flight changes in Linea: an end user can decide only actions in a connected account. The booking is made up, and nothing is booked."
