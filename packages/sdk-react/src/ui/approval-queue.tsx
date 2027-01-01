"use client"

import type {
  ApprovalRequest,
  DecideApprovalRequest,
} from "@linealabs/sdk/user"
import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { showHiddenCharacters } from "../components/show-hidden-characters.js"
import { useUserScope } from "../hooks/use-user-scope.js"
import type { ApprovalRequestsConnection } from "../index.js"
import {
  ApprovalAnswer,
  ApprovalDetails,
  endedAt,
  outcomeLabel,
  OutcomeIcon,
  resolveLabels,
  TimeLeft,
  type ApprovalCardCustomization,
} from "./approval-card.js"
import { className } from "./class-name.js"
import { Icon } from "./icons.js"
import { formatTime } from "./time.js"
import { resolveStatus, useApprovalCard } from "./use-approval-card.js"
import { useApprovalFeed } from "./use-approval-feed.js"

/** The queue's own words. The words of each request are the card's `labels`. */
export type ApprovalQueueLabels = {
  waiting: string
  answered: string
  empty: string
  loading: string
  loadFailed: string
  tryAgain: string
}

const defaultLabels: ApprovalQueueLabels = {
  waiting: "Waiting for you",
  answered: "Answered",
  empty: "Nothing needs you right now",
  loading: "Loading requests",
  loadFailed: "Requests could not be loaded",
  tryAgain: "Try again",
}

/** Your class names for the parts of the queue, added to the built-in ones. */
export type ApprovalQueueClassNames = Partial<
  Record<"root" | "heading" | "list" | "item" | "row" | "answered", string>
>

/** Every waiting request, or those of one Conversation. `approval` changes the requests inside it, as on {@link ApprovalCard}. */
export type ApprovalQueueProps = {
  conversationId?: string
  onError?: (error: unknown) => void
  classNames?: ApprovalQueueClassNames
  labels?: Partial<ApprovalQueueLabels>
  approval?: ApprovalCardCustomization
}

type QueueItemProps = {
  request: ApprovalRequest
  connection: ApprovalRequestsConnection
  isOpen: boolean
  onToggle: () => void
  onDecide: (input: DecideApprovalRequest) => Promise<unknown>
  onError: ApprovalQueueProps["onError"]
  classNames: ApprovalQueueClassNames
  approval: ApprovalCardCustomization
}

// Mounted while closed too, so a closed request keeps its comment and a failed answer.
function QueueItem({
  request,
  connection,
  isOpen,
  onToggle,
  onDecide,
  onError,
  classNames,
  approval,
}: Readonly<QueueItemProps>): ReactNode {
  const card = useApprovalCard({ request, connection, onDecide, onError })
  const bodyId = useId()
  const part = {
    ...card,
    labels: resolveLabels(approval.labels),
    classNames: approval.classNames ?? {},
  }
  const outcome = outcomeLabel(card, part.labels)
  const failure =
    card.intent === "rejected"
      ? part.labels.rejectionFailed
      : part.labels.approvalFailed
  const { title, description } = request.display
  return (
    <li
      className={className("linea-queue-item", classNames.item)}
      data-open={isOpen}
      data-status={card.status}
    >
      <h3>
        <button
          type="button"
          className={className("linea-queue-row", classNames.row)}
          aria-expanded={isOpen}
          aria-controls={bodyId}
          onClick={onToggle}
        >
          <Icon name="chevron" />
          <span className="linea-queue-title" dir="auto">
            {showHiddenCharacters(title)}
          </span>{" "}
          <span className="linea-queue-state">
            {outcome ??
              (card.status === "failed" && !isOpen ? (
                failure
              ) : (
                <TimeLeft {...part} />
              ))}
          </span>
        </button>
      </h3>
      <div id={bodyId} className="linea-queue-body" hidden={!isOpen}>
        {isOpen ? (
          <>
            {description ? (
              <p
                className={className(
                  "linea-approval-description",
                  part.classNames.description
                )}
                dir="auto"
              >
                {showHiddenCharacters(description)}
              </p>
            ) : null}
            <ApprovalDetails {...part} components={approval.components} />
            <ApprovalAnswer {...part} components={approval.components} />
          </>
        ) : null}
      </div>
    </li>
  )
}

/**
 * A live list of the end user's Approval Requests. One opens at a time, so nothing is approved without its details in view.
 * The API lists only waiting requests, so `Answered` holds those answered while the queue is on the page.
 *
 * @example
 * import { ApprovalQueue } from "@linealabs/sdk-react/ui"
 *
 * export function Inbox() {
 *   return <ApprovalQueue />
 * }
 */
export function ApprovalQueue(props: Readonly<ApprovalQueueProps>): ReactNode {
  return <Queue key={useUserScope().key} {...props} />
}

function Queue({
  conversationId,
  onError,
  classNames = {},
  labels,
  approval = {},
}: Readonly<ApprovalQueueProps>): ReactNode {
  const { requests, pending, connection, refresh, decide } = useApprovalFeed(
    conversationId,
    onError
  )
  const text = { ...defaultLabels, ...labels }
  const cardText = resolveLabels(approval.labels)
  // Undefined until the user opens, closes or answers one; then `null` means all closed.
  const [chosenId, setChosenId] = useState<string | null>()
  const openId = chosenId === undefined ? pending[0]?.id : chosenId
  const [yours, setYours] = useState<ReadonlySet<string>>(new Set())
  const heading = useRef<HTMLHeadingElement>(null)
  const waitingList = useRef<HTMLUListElement>(null)
  const isInList = useRef(false)
  const answered = requests
    .filter((request) => request.status !== "pending")
    .sort((left, right) =>
      (endedAt(right) ?? "").localeCompare(endedAt(left) ?? "")
    )
  useEffect(() => {
    // An answered request left the list with the user's focus in it.
    if (
      !isInList.current ||
      waitingList.current?.contains(document.activeElement)
    )
      return
    isInList.current = false
    heading.current?.focus()
  }, [pending.length])

  async function answer(id: string, input: DecideApprovalRequest) {
    setChosenId(id)
    await decide(id, input)
    setYours((current) => new Set(current).add(id))
  }

  const latest = answered[0]
  const isLoading = connection === "loading"
  const hasFailed = connection === "error" && requests.length === 0
  return (
    <section
      className={className("linea linea-queue", classNames.root)}
      aria-label={text.waiting}
    >
      <h2
        ref={heading}
        tabIndex={-1}
        className={className("linea-queue-heading", classNames.heading)}
      >
        {text.waiting}{" "}
        {isLoading || hasFailed ? null : <span>{pending.length}</span>}
      </h2>
      {/* An answered request leaves the list, so its outcome is announced here. */}
      <span className="linea-visually-hidden" role="status">
        {latest ? (
          <AnsweredText
            request={latest}
            isYours={yours.has(latest.id)}
            labels={cardText}
          />
        ) : null}
      </span>
      {isLoading ? (
        <p className="linea-note" role="status">
          {text.loading}
        </p>
      ) : null}
      {hasFailed ? (
        <div className="linea-notice" role="alert">
          {text.loadFailed}
          <button type="button" onClick={() => void refresh()}>
            {text.tryAgain}
          </button>
        </div>
      ) : null}
      {!isLoading && !hasFailed && pending.length === 0 ? (
        <p className="linea-note">{text.empty}</p>
      ) : null}
      <ul
        ref={waitingList}
        className={className("linea-queue-list", classNames.list)}
        onFocus={() => {
          isInList.current = true
        }}
        onBlur={() => {
          isInList.current = false
        }}
      >
        {pending.map((request) => (
          <QueueItem
            key={request.id}
            request={request}
            connection={connection}
            isOpen={request.id === openId}
            onToggle={() =>
              setChosenId(request.id === openId ? null : request.id)
            }
            onDecide={(input) => answer(request.id, input)}
            onError={onError}
            classNames={classNames}
            approval={approval}
          />
        ))}
      </ul>
      {answered.length > 0 ? (
        <>
          <h2 className={className("linea-queue-heading", classNames.heading)}>
            {text.answered}
          </h2>
          <ul
            className={className("linea-queue-answered", classNames.answered)}
          >
            {answered.map((request) => (
              <AnsweredItem
                key={request.id}
                request={request}
                isYours={yours.has(request.id)}
                labels={cardText}
              />
            ))}
          </ul>
        </>
      ) : null}
    </section>
  )
}

type AnsweredProps = Readonly<{
  request: ApprovalRequest
  isYours: boolean
  labels: ReturnType<typeof resolveLabels>
}>

function outcomeText({ request, isYours, labels }: AnsweredProps) {
  const status = resolveStatus(request)
  const isDecidedByYou = isYours || request.decision?.decidedBy === "end_user"
  return { status, text: outcomeLabel({ status, isDecidedByYou }, labels) }
}

function AnsweredText(props: AnsweredProps): ReactNode {
  return `${showHiddenCharacters(props.request.display.title)}: ${outcomeText(props).text}`
}

function AnsweredItem(props: AnsweredProps): ReactNode {
  const { request } = props
  const { status, text } = outcomeText(props)
  const time = endedAt(request)
  return (
    <li data-status={status}>
      <OutcomeIcon status={status} />
      <span dir="auto">{showHiddenCharacters(request.display.title)}</span>{" "}
      <span>{text}</span>{" "}
      {time ? (
        <time dateTime={time} suppressHydrationWarning>
          {formatTime(time)}
        </time>
      ) : null}
    </li>
  )
}
