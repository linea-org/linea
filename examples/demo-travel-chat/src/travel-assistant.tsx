import { useConversations, useLineaUser } from "@linealabs/sdk-react"
import {
  ConversationView,
  type ConversationViewComponents,
} from "@linealabs/sdk-react/ui"
import { useSignInAgain } from "linea-demo-kit"
import { useEffect, useState } from "react"

const workflowId = "50000000-0000-4000-8000-000000000005"

const starters = [
  "Move my flight to Friday",
  "What can I bring as luggage?",
  "Book an airport transfer",
]

const components: ConversationViewComponents = {
  Empty: ({ sendMessage }) => (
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
  ),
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
    return <output className="blank">Loading trips</output>
  }
  return (
    <div className="blank">
      {hasFailed ? <p role="alert">Your trips could not be loaded</p> : null}
      <button
        className="button"
        type="button"
        onClick={hasFailed ? onRetry : onStart}
      >
        {hasFailed ? "Try again" : "Plan a trip"}
      </button>
    </div>
  )
}

export function TravelAssistant() {
  const client = useLineaUser()
  const { conversations, isLoading, error, refresh } = useConversations()
  const [chosenId, setChosenId] = useState<string>()
  const onError = useSignInAgain()
  useEffect(() => onError(error), [error, onError])
  const selected =
    conversations.find(({ id }) => id === chosenId) ?? conversations[0]

  async function startTrip() {
    try {
      const { id } = await client.conversations.create({ workflowId })
      setChosenId(id)
      await refresh()
    } catch (cause) {
      onError(cause)
    }
  }

  return (
    <div className="travel">
      <nav aria-label="Trips">
        <header>
          <h1>Fernway</h1>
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
          <button type="button" onClick={() => void startTrip()}>
            New trip
          </button>
        </header>
        <ul>
          {conversations.map(({ id, title, lastActivityAt }) => (
            <li key={id}>
              <button
                type="button"
                aria-current={id === selected?.id}
                onClick={() => setChosenId(id)}
              >
                <span>{title ?? "New trip"}</span>
                <time dateTime={lastActivityAt}>
                  {lastActive(lastActivityAt)}
                </time>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <main>
        {selected ? (
          <ConversationView
            conversationId={selected.id}
            components={components}
            onSend={() => void refresh()}
            onError={onError}
          />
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
