import {
  useApprovalRequests,
  useDecision,
  type ApprovalRequest,
  type ApprovalRequestsConnection,
  type DecideApprovalRequest,
} from "@linealabs/sdk-react"
import {
  useApprovalCard,
  type ApprovalCardStatus,
} from "@linealabs/sdk-react/ui"
import { visibleText } from "linea-demo-kit"
import { useEffect, useRef, useState } from "react"
import { AgentFlag } from "./agents"
import { FigureFirst } from "./figure-first"

const settleMs = 1_000

/**
 * The SDK's cards ignore a press until their buttons have been in one place for a second, as it may be meant for what was there before.
 * `useApprovalCard` leaves the press guard to the caller. This example waits when the
 * list changes. The SDK's cards also track button movement.
 */
function useIsSettled(requestIds: string): boolean {
  const [settledIds, setSettledIds] = useState<string>()
  useEffect(() => {
    const timer = setTimeout(() => setSettledIds(requestIds), settleMs)
    return () => clearTimeout(timer)
  }, [requestIds])
  return settledIds === requestIds
}

/** Only the hooks: none of the SDK's markup or styles. */
export function OwnQueue({
  onError,
}: Readonly<{ onError: (error: unknown) => void }>) {
  const { requests, connection, error } = useApprovalRequests()
  const { decide } = useDecision()
  useEffect(() => onError(error), [error, onError])
  const isSettled = useIsSettled(requests.map(({ id }) => id).join())
  const waiting = requests.filter(({ status }) => status === "pending")
  return (
    <section className="tickets" aria-label="Requests">
      <h2>
        {connection === "loading" ? "Loading requests" : null}
        {connection === "error" && requests.length === 0
          ? "Requests could not be loaded"
          : null}
        {connection === "ready" && requests.length === 0
          ? "Nothing to decide"
          : null}
        {connection === "ready" && requests.length > 0 && waiting.length === 0
          ? "All decided"
          : null}
        {waiting.length > 0 ? `${waiting.length} to decide` : null}
      </h2>
      {requests.map((request) => (
        <Ticket
          key={request.id}
          request={request}
          connection={connection}
          isSettled={isSettled}
          onDecide={(input) => decide(request.id, input)}
          onError={onError}
        />
      ))}
    </section>
  )
}

type TicketProps = {
  request: ApprovalRequest
  connection: ApprovalRequestsConnection
  /** False while a mouse or touch press does not count yet. */
  isSettled: boolean
  onDecide: (input: DecideApprovalRequest) => Promise<unknown>
  onError: (error: unknown) => void
}

// The other statuses are outcomes, and most read well as they are.
const openText: Partial<Record<ApprovalCardStatus, string>> = {
  pending: "",
  sending: "Sending",
  failed: "That was not sent. Choose again.",
}

function outcome(status: ApprovalCardStatus, request: ApprovalRequest): string {
  if (status !== "timeout-decided") return status
  return request.decision?.outcome === "approved"
    ? "approved after time ran out"
    : "expired"
}

function Ticket(props: Readonly<TicketProps>) {
  const card = useApprovalCard(props)
  const { title, description, details } = card.request.display
  const isOpen = card.status in openText
  const name = visibleText(title)
  const result = useRef<HTMLOutputElement>(null)
  const hasFocus = useRef(false)
  useEffect(() => {
    // The button that was pressed is gone, so its focus goes to what came of it.
    if (!isOpen && hasFocus.current) result.current?.focus()
    hasFocus.current = false
  }, [isOpen])
  const answers = [
    { text: "Yes", decision: "approved" },
    { text: "No", decision: "rejected" },
  ] as const
  return (
    <article className="ticket" data-status={card.status}>
      <AgentFlag agent={details?.["Agent"] ?? ""} />
      <h3 className="sticky-title" dir="auto">
        {name}
      </h3>
      {description ? <p dir="auto">{visibleText(description)}</p> : null}
      <FigureFirst request={card.request} classNames={{}} />
      {isOpen ? (
        <div
          onFocus={() => {
            hasFocus.current = true
          }}
          onBlur={() => {
            hasFocus.current = false
          }}
        >
          {answers.map(({ text, decision }) => (
            <button
              key={decision}
              type="button"
              aria-label={`${text}: ${name}`}
              aria-disabled={!card.canDecide || !props.isSettled}
              onClick={(event) => {
                // A press by keyboard has no `detail`. It goes by focus, so it always counts.
                if (props.isSettled || event.detail === 0) {
                  void card.decide(decision)
                }
              }}
            >
              {text}
            </button>
          ))}
        </div>
      ) : null}
      <output ref={result} tabIndex={-1}>
        {openText[card.status] ?? outcome(card.status, card.request)}
      </output>
    </article>
  )
}
