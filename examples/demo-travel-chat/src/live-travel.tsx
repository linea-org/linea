import type { Execution, Message } from "@linealabs/sdk/user"
import { useExecution } from "@linealabs/sdk-react"
import type { LiveConfig } from "linea-demo-kit"
import { useEffect } from "react"
import { Bubble, type TravelService } from "./travel-assistant"
import { lisbonTrip, moveFlight, setSampleTrip } from "./trips"

/** What demo-kit/live/workflows.mjs ends with. */
type Result = { moved?: boolean; reply?: string }

function resultOf(execution: Execution | undefined): Result {
  if (execution?.status !== "succeeded") return {}
  return (execution.output as { variables?: Result } | null)?.variables ?? {}
}

/** Moves the flight on the page once the run says so, and shows a fixed answer, which Linea does not save as a message. */
function RunResult({
  executionId,
  conversationId,
}: Readonly<{ executionId: string; conversationId: string }>) {
  const { moved, reply } = resultOf(useExecution(executionId).execution)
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

export function liveNote({ model }: LiveConfig): string {
  const answers = model
    ? `The answers are written by AI (${model}) and can be wrong.`
    : "The answers are fixed texts."
  return `Trips, messages and runs are real. ${answers} Your team decides flight changes in Linea: an end user can decide only actions in a connected account. The booking is made up, and nothing is booked.`
}
