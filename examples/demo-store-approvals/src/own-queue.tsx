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
import { useEffect, useRef } from "react"
import { AgentFlag } from "./agents"
import { FigureFirst } from "./figure-first"
import { useScrollNote } from "./scroll-note"

/** Only the hooks: none of the SDK's markup or styles. */
export function OwnQueue({
  onError,
}: Readonly<{ onError: (error: unknown) => void }>) {
  const { requests, connection, error } = useApprovalRequests()
  const { decide } = useDecision()
  useEffect(() => onError(error), [error, onError])
  useScrollNote()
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
  const { title, description } = card.display
  const isOpen = card.status in openText
  const result = useRef<HTMLOutputElement>(null)
  const hasFocus = useRef(false)
  useEffect(() => {
    // The button that was pressed is gone, so its focus goes to what came of it.
    if (!isOpen && hasFocus.current) result.current?.focus()
    hasFocus.current = false
  }, [isOpen])
  const answers = [
    { text: "Yes", props: card.approveButtonProps },
    { text: "No", props: card.rejectButtonProps },
  ] as const
  return (
    <article className="ticket" data-status={card.status}>
      <AgentFlag agent={card.request.display.details?.["Agent"] ?? ""} />
      <h3 className="sticky-title" dir="auto">
        {title}
      </h3>
      {description ? <p dir="auto">{description}</p> : null}
      <FigureFirst display={card.display} classNames={{}} />
      {isOpen ? (
        <div
          onFocus={() => {
            hasFocus.current = true
          }}
          onBlur={() => {
            hasFocus.current = false
          }}
        >
          {answers.map(({ text, props: buttonProps }) => (
            <button
              key={text}
              {...buttonProps}
              aria-label={`${text}: ${title}`}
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
