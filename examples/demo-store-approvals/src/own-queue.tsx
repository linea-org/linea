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
import { useEffect } from "react"

/** Only the hooks: none of the SDK's markup or styles. */
export function OwnQueue({
  onError,
}: Readonly<{ onError: (error: unknown) => void }>) {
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

// The other statuses are outcomes, and read well as they are.
const openText: Partial<Record<ApprovalCardStatus, string>> = {
  waiting: "",
  sending: "Sending",
  failed: "That was not sent. Choose again.",
}

function Ticket(props: Readonly<TicketProps>) {
  const card = useApprovalCard(props)
  const { title, details } = card.request.display
  const isOpen = card.status in openText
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
        {openText[card.status] ?? card.status.replaceAll("-", " ")}
      </output>
    </article>
  )
}
