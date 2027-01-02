import { useConversations, useLineaUser } from "@linealabs/sdk-react"
import {
  ConversationView,
  type ConversationViewComponents,
  type RunStatusLabels,
} from "@linealabs/sdk-react/ui"
import { usePerson, useSignInAgain } from "linea-demo-kit"
import { useEffect, useMemo, useRef, useState } from "react"
import { Brand } from "./brand"
import { FlightChange } from "./flight-change"
import { Poster } from "./posters"
import { TripPanel } from "./trip-panel"
import { tripOf } from "./trips"

/** What answers the traveller: the demo API, or a real Linea. */
export type TravelService = {
  workflowId: string
  /** What a trip is called before its first message. */
  newTripTitle?: string
  /** Messages to begin with. */
  starters: readonly string[]
  /** Draws a message, and what its run did. */
  Message: NonNullable<ConversationViewComponents["Message"]>
  runLabels: Partial<RunStatusLabels>
}

export const Bubble: TravelService["Message"] = ({ message }) => (
  <p className="bubble" dir="auto">
    {message.content}
  </p>
)

const emptyWith = (
  starters: readonly string[]
): ConversationViewComponents["Empty"] =>
  function Empty({ sendMessage }) {
    return (
      <div className="starters">
        <h2>Where shall we start?</h2>
        {starters.map((content) => (
          <button
            key={content}
            type="button"
            onClick={() => {
              // ConversationView offers it again when this fails.
              sendMessage({ content }).catch(() => undefined)
            }}
          >
            {content}
          </button>
        ))}
      </div>
    )
  }

const labels = { assistant: "Fernway", message: "Ask about your trip" }
// The traveller agrees to a change of their own trip. "Approve" is a word for staff.
const approval = {
  components: { Details: FlightChange },
  classNames: { root: "ticket", actions: "ticket-actions" },
  labels: {
    approve: "Confirm change",
    reject: "Keep as it is",
    approving: "Confirming",
    rejecting: "Keeping it",
    comment: "Add a note",
    approvalFailed: "Your confirmation was not sent",
    rejectionFailed: "Your answer was not sent",
    approvedByYou: "Confirmed by you",
    rejectedByYou: "Kept as it was",
    approved: "Confirmed",
    rejected: "Kept as it was",
    timeoutApproved: "Confirmed after time ran out",
    timeoutRejected: "Expired, nothing changed",
  },
}
function lastActive(at: string): string {
  const date = new Date(at)
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
}

type NoTripProps = {
  isLoading: boolean
  hasFailed: boolean
  onRetry: () => void
  onStart: () => void
}

function NoTrip({
  isLoading,
  hasFailed,
  onRetry,
  onStart,
}: Readonly<NoTripProps>) {
  if (isLoading && !hasFailed) {
    return (
      <div className="blank">
        <output>Loading trips</output>
      </div>
    )
  }
  return (
    <div className="blank">
      {hasFailed ? (
        <h2 role="alert">Your trips could not be loaded</h2>
      ) : (
        <>
          <Poster place="madeira" />
          <h2>Where to first?</h2>
        </>
      )}
      <button
        className="button button-primary"
        type="button"
        onClick={hasFailed ? onRetry : onStart}
      >
        {hasFailed ? "Try again" : "Plan a trip"}
      </button>
    </div>
  )
}

type TravelAssistantProps = { service: TravelService }

export function TravelAssistant({ service }: Readonly<TravelAssistantProps>) {
  const { workflowId, newTripTitle, starters, Message, runLabels } = service
  // A new component type on each render would draw every message again.
  const components = useMemo(
    () => ({ Message, Empty: emptyWith(starters) }),
    [Message, starters]
  )
  const client = useLineaUser()
  const person = usePerson()
  const { conversations: all, isLoading, error, refresh } = useConversations()
  // A real Environment can also hold this person's conversations with other Workflows.
  const conversations = all.filter((trip) => trip.workflowId === workflowId)
  const [chosenId, setChosenId] = useState<string>()
  const isStarting = useRef(false)
  const onError = useSignInAgain()
  useEffect(() => onError(error), [error, onError])
  const selected =
    conversations.find(({ id }) => id === chosenId) ?? conversations[0]

  async function startTrip() {
    // The second press of a double click is not another trip.
    if (isStarting.current) return
    isStarting.current = true
    try {
      const { id } = await client.conversations.create({
        workflowId,
        title: newTripTitle,
      })
      setChosenId(id)
      await refresh()
    } catch (cause) {
      onError(cause)
    } finally {
      isStarting.current = false
    }
  }

  return (
    <div className="travel">
      <nav aria-label="Trips">
        <header>
          <h1>
            <Brand />
          </h1>
          {selected ? (
            <select
              aria-label="Trip"
              value={selected.id}
              onChange={(event) => setChosenId(event.currentTarget.value)}
            >
              {conversations.map(({ id, title }) => (
                <option key={id} value={id}>
                  {title ?? "New trip"}
                </option>
              ))}
            </select>
          ) : null}
          <button
            className="button"
            type="button"
            onClick={() => void startTrip()}
          >
            New trip
          </button>
        </header>
        <ul>
          {conversations.map(({ id, title, lastActivityAt }) => {
            const place = tripOf(id)?.place
            return (
              <li key={id}>
                <button
                  type="button"
                  aria-current={id === selected?.id}
                  onClick={() => setChosenId(id)}
                >
                  {place ? (
                    <Poster place={place} />
                  ) : (
                    <span className="poster" />
                  )}
                  <span>{title ?? "New trip"}</span>
                  <time dateTime={lastActivityAt}>
                    {lastActive(lastActivityAt)}
                  </time>
                </button>
              </li>
            )
          })}
        </ul>
        <p>{person.name ? `Signed in as ${person.name}` : "Signed in"}</p>
      </nav>
      <main>
        {selected ? (
          <>
            <TripPanel key={selected.id} conversationId={selected.id} />
            <ConversationView
              conversationId={selected.id}
              components={components}
              labels={labels}
              approval={approval}
              run={{ labels: runLabels }}
              onSend={() => void refresh()}
              onError={onError}
            />
          </>
        ) : (
          <NoTrip
            isLoading={isLoading}
            hasFailed={error !== undefined}
            onRetry={() => void refresh()}
            onStart={() => void startTrip()}
          />
        )}
      </main>
    </div>
  )
}
