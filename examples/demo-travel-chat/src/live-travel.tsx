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

/**
 * Reads the run until it ends. ConversationView already follows it with `useExecution`, and a second one here would
 * hold another of the three event streams that a person may have.
 */
function useResult(executionId: string): Result {
  const client = useLineaUser()
  const [execution, setExecution] = useState<Execution>()
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined
    let isActive = true
    async function read() {
      const latest = await client.executions.get(executionId).then(
        ({ current }) => current,
        // ConversationView reports it, and the next read may work.
        () => undefined
      )
      if (!isActive) return
      if (latest && finished.has(latest.status)) setExecution(latest)
      else timeout = setTimeout(() => void read(), 2_000)
    }
    void read()
    return () => {
      isActive = false
      clearTimeout(timeout)
    }
  }, [client, executionId])
  return resultOf(execution)
}

/** Moves the flight on the page once the run says so, and shows a fixed answer, which Linea does not save as a message. */
function RunResult({
  executionId,
  conversationId,
}: Readonly<{ executionId: string; conversationId: string }>) {
  const { moved, reply } = useResult(executionId)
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
        <RunResult
          executionId={message.executionId}
          conversationId={message.conversationId}
        />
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
