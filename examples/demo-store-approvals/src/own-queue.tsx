import {
  useApprovalRequests,
  useDecision,
  type ApprovalRequest,
  type ApprovalRequestsConnection,
  type DecideApprovalRequest,
} from "@linealabs/sdk-react"
import { useApprovalCard } from "@linealabs/sdk-react/ui"
import { useEffect } from "react"

/** Only the hooks: none of the SDK's markup or styles. */
export function OwnQueue({ onError }: { onError: (error: unknown) => void }) {
  const { requests, connection, error } = useApprovalRequests()
  const { decide } = useDecision()
  useEffect(() => onError(error), [error, onError])
  return (
    <section className="tickets" aria-label="Requests">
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

function Ticket(props: TicketProps) {
  const card = useApprovalCard(props)
  const { title, details } = card.request.display
  const isOpen = ["waiting", "sending", "failed"].includes(card.status)
  return (
    <article className="ticket" data-status={card.status}>
      <h2>{title}</h2>
      <p>{details?.["Agent"]}</p>
      {isOpen ? (
        <div>
          <button
            type="button"
            aria-label={`Approve: ${title}`}
            aria-disabled={!card.canDecide}
            onClick={() => void card.decide("approved")}
          >
            Yes
          </button>
          <button
            type="button"
            aria-label={`Reject: ${title}`}
            aria-disabled={!card.canDecide}
            onClick={() => void card.decide("rejected")}
          >
            No
          </button>
        </div>
      ) : null}
      <output>
        {card.status === "failed"
          ? "That was not sent. Choose again."
          : card.status === "sending"
            ? "Sending"
            : isOpen
              ? null
              : card.status.replaceAll("-", " ")}
      </output>
    </article>
  )
}
