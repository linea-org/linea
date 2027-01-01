"use client"

import type { ApprovalRequest } from "@linealabs/sdk/user"
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react"
import { showHiddenCharacters } from "../components/show-hidden-characters.js"
import { useUserScope } from "../hooks/use-user-scope.js"
import { useDecision } from "../index.js"
import {
  defaultApprovalCardLabels,
  type ApprovalCardLabels,
} from "./approval-card-labels.js"
import { className } from "./class-name.js"
import { Icon } from "./icons.js"
import { formatTime, useNow } from "./time.js"
import {
  useApprovalCard,
  type ApprovalCardOptions,
  type ApprovalCardState,
} from "./use-approval-card.js"

/** Your class names for the parts of an approval card, added to the built-in ones. */
export type ApprovalCardClassNames = Partial<
  Record<
    | "root"
    | "header"
    | "title"
    | "description"
    | "details"
    | "deadline"
    | "failure"
    | "comment"
    | "actions"
    | "approve"
    | "reject"
    | "outcome",
    string
  >
>

/** What each replaceable part receives: the card's state, its `labels` and the class names it would have had. */
export type ApprovalCardPartProps = ApprovalCardState & {
  labels: ApprovalCardLabels
  classNames: ApprovalCardClassNames
}

/** The parts of an approval card you can replace. Each gets {@link ApprovalCardPartProps}. */
export type ApprovalCardComponents = Partial<
  Record<
    "Header" | "Details" | "Deadline" | "Comment" | "Actions" | "Outcome",
    ComponentType<ApprovalCardPartProps>
  >
>

/** The ways to change an approval card without writing your own. */
export type ApprovalCardCustomization = {
  classNames?: ApprovalCardClassNames
  components?: ApprovalCardComponents
  labels?: Partial<ApprovalCardLabels>
}

/** The `request` to show. Without `onDecide` the card sends the answer itself. */
export type ApprovalCardProps = ApprovalCardCustomization &
  Omit<ApprovalCardOptions, "onDecide"> &
  Partial<Pick<ApprovalCardOptions, "onDecide">>

export function outcomeLabel(
  {
    status,
    isDecidedByYou,
  }: Pick<ApprovalCardState, "status" | "isDecidedByYou">,
  labels: ApprovalCardLabels
): string | undefined {
  switch (status) {
    case "approved":
      return isDecidedByYou ? labels.approvedByYou : labels.approved
    case "rejected":
      return isDecidedByYou ? labels.rejectedByYou : labels.rejected
    case "expired":
      return labels.expired
    case "approved-after-timeout":
      return labels.approvedAfterTimeout
    case "cancelled":
      return labels.cancelled
    default:
      return undefined
  }
}

export function OutcomeIcon({
  status,
}: Readonly<Pick<ApprovalCardState, "status">>): ReactNode {
  if (status === "approved" || status === "approved-after-timeout") {
    return <Icon name="check" />
  }
  return <Icon name={status === "rejected" ? "cross" : "dash"} />
}

export function endedAt(request: ApprovalRequest): string | undefined {
  return request.decision?.decidedAt ?? request.cancelledAt ?? undefined
}

function Details({ request, classNames }: ApprovalCardPartProps): ReactNode {
  if (!request.display.details) return null
  return (
    <dl className={className("linea-approval-details", classNames.details)}>
      {Object.entries(request.display.details).map(([label, value]) => (
        <div key={label}>
          <dt dir="auto">{showHiddenCharacters(label)}</dt>
          <dd dir="auto">{showHiddenCharacters(value)}</dd>
        </div>
      ))}
    </dl>
  )
}

/** How long is left to answer, kept up to date. */
export function TimeLeft({
  request,
  isConnected,
  labels,
}: Readonly<
  Pick<ApprovalCardPartProps, "request" | "isConnected" | "labels">
>): ReactNode {
  const now = useNow(15_000, request.expiresAt !== null)
  if (!isConnected) return labels.reconnecting
  if (!request.expiresAt) return null
  const minutes = Math.ceil((Date.parse(request.expiresAt) - now) / 60_000)
  return <span suppressHydrationWarning>{labels.timeLeft(minutes)}</span>
}

function Deadline(props: ApprovalCardPartProps): ReactNode {
  const { request, labels, classNames } = props
  return (
    <p className={className("linea-approval-deadline", classNames.deadline)}>
      <span suppressHydrationWarning>
        {labels.askedAt(formatTime(request.requestedAt))}
      </span>{" "}
      <TimeLeft {...props} />
    </p>
  )
}

function Comment({
  comment,
  setComment,
  status,
  labels,
  classNames,
}: ApprovalCardPartProps): ReactNode {
  return (
    <input
      className={className("linea-approval-comment", classNames.comment)}
      aria-label={labels.comment}
      placeholder={labels.comment}
      autoComplete="off"
      maxLength={2048}
      readOnly={status === "sending"}
      value={comment}
      onChange={(event) => setComment(event.currentTarget.value)}
    />
  )
}

function Actions({
  request,
  status,
  intent,
  canDecide,
  decide,
  labels,
  classNames,
}: ApprovalCardPartProps): ReactNode {
  const titleId = `${useId()}-title`
  const buttons = [
    { decision: "rejected", text: labels.reject, busy: labels.rejecting },
    { decision: "approved", text: labels.approve, busy: labels.approving },
  ] as const
  return (
    <div className={className("linea-approval-actions", classNames.actions)}>
      <span id={titleId} hidden>
        {showHiddenCharacters(request.display.title)}
      </span>
      {buttons.map(({ decision, text, busy }) => {
        const isSending = status === "sending" && intent === decision
        const isRetry = status === "failed" && intent === decision
        const idleText = isRetry ? labels.tryAgain : text
        return (
          <button
            key={decision}
            type="button"
            className={className(
              `linea-approval-${decision === "approved" ? "approve" : "reject"}`,
              decision === "approved" ? classNames.approve : classNames.reject
            )}
            aria-describedby={titleId}
            // Not `disabled`, which would drop keyboard focus while the answer is sent.
            aria-disabled={!canDecide}
            onClick={() => void decide(decision)}
          >
            {isSending ? <Icon name="spinner" /> : null}
            {isRetry ? <Icon name="retry" /> : null}
            {isSending ? busy : idleText}
          </button>
        )
      })}
    </div>
  )
}

function Outcome(props: ApprovalCardPartProps): ReactNode {
  const { request, status, labels, classNames } = props
  const time = endedAt(request)
  return (
    <p className={className("linea-approval-outcome", classNames.outcome)}>
      <OutcomeIcon status={status} />
      {outcomeLabel(props, labels)}{" "}
      {time ? (
        <time dateTime={time} suppressHydrationWarning>
          {formatTime(time)}
        </time>
      ) : null}
    </p>
  )
}

/** The bottom of the card: the comment and buttons, or what came of them. */
export function ApprovalAnswer({
  components = {},
  ...part
}: ApprovalCardPartProps & {
  components?: ApprovalCardComponents
}): ReactNode {
  const { status, intent, labels, classNames } = part
  const answer = useRef<HTMLDivElement>(null)
  const isSettled = outcomeLabel(part, labels) !== undefined
  const keepsFocus = useRef(false)
  const wasOpen = useRef(!isSettled)
  const CommentPart = components.Comment ?? Comment
  const ActionsPart = components.Actions ?? Actions
  const OutcomePart = components.Outcome ?? Outcome
  useEffect(() => {
    // The buttons the user was on are gone, so their place goes to the outcome.
    if (isSettled && keepsFocus.current) answer.current?.focus()
    keepsFocus.current = false
  }, [isSettled])
  let announcement: string | undefined
  if (status === "sending") {
    announcement = intent === "rejected" ? labels.rejecting : labels.approving
  } else if (isSettled && wasOpen.current) {
    announcement = outcomeLabel(part, labels)
  }
  return (
    <div
      ref={answer}
      className="linea-approval-answer"
      tabIndex={-1}
      onFocus={() => {
        keepsFocus.current = !isSettled
      }}
      onBlur={() => {
        keepsFocus.current = false
      }}
    >
      <span className="linea-visually-hidden" role="status">
        {announcement}
      </span>
      {isSettled ? (
        <OutcomePart {...part} />
      ) : (
        <>
          {status === "failed" ? (
            <p
              className={className(
                "linea-approval-failure",
                classNames.failure
              )}
              role="alert"
            >
              {intent === "rejected"
                ? labels.rejectionFailed
                : labels.approvalFailed}
            </p>
          ) : null}
          <CommentPart {...part} />
          <ActionsPart {...part} />
        </>
      )}
    </div>
  )
}

export function ApprovalDetails({
  components = {},
  ...part
}: ApprovalCardPartProps & {
  components?: ApprovalCardComponents
}): ReactNode {
  const DetailsPart = components.Details ?? Details
  return <DetailsPart {...part} />
}

export function resolveLabels(
  labels: Partial<ApprovalCardLabels> | undefined
): ApprovalCardLabels {
  return { ...defaultApprovalCardLabels, ...labels }
}

function CardView({
  classNames = {},
  components = {},
  labels,
  ...options
}: Readonly<ApprovalCardCustomization & ApprovalCardOptions>): ReactNode {
  const card = useApprovalCard(options)
  const titleId = useId()
  const part = { ...card, labels: resolveLabels(labels), classNames }
  const { title, description } = card.request.display
  const HeaderPart = components.Header
  const DeadlinePart = components.Deadline ?? Deadline
  const isOpen = outcomeLabel(card, part.labels) === undefined
  return (
    <article
      className={className("linea linea-approval", classNames.root)}
      data-status={card.status}
      {...(HeaderPart
        ? { "aria-label": showHiddenCharacters(title) }
        : { "aria-labelledby": titleId })}
      aria-busy={card.status === "sending"}
    >
      {HeaderPart ? (
        <HeaderPart {...part} />
      ) : (
        <header
          className={className("linea-approval-header", classNames.header)}
        >
          <h3
            id={titleId}
            className={className("linea-approval-title", classNames.title)}
            dir="auto"
          >
            {showHiddenCharacters(title)}
          </h3>
          {description ? (
            <p
              className={className(
                "linea-approval-description",
                classNames.description
              )}
              dir="auto"
            >
              {showHiddenCharacters(description)}
            </p>
          ) : null}
        </header>
      )}
      <ApprovalDetails {...part} components={components} />
      {isOpen ? <DeadlinePart {...part} /> : null}
      <ApprovalAnswer {...part} components={components} />
    </article>
  )
}

function SelfDecidingCard(props: Omit<ApprovalCardProps, "onDecide">) {
  const { decide } = useDecision()
  return (
    <CardView
      {...props}
      onDecide={(input) => decide(props.request.id, input)}
    />
  )
}

/**
 * A designed card for one Approval Request: the question, its details, and the answer with its progress and outcome.
 * Import `@linealabs/sdk-react/styles.css` once. Hidden characters are shown as codes, as in {@link ApprovalRequestCard}.
 *
 * @example
 * import { useApprovalRequests } from "@linealabs/sdk-react"
 * import { ApprovalCard } from "@linealabs/sdk-react/ui"
 *
 * export function Approvals() {
 *   const { requests, connection } = useApprovalRequests()
 *   return requests.map((request) => (
 *     <ApprovalCard key={request.id} request={request} connection={connection} />
 *   ))
 * }
 */
export function ApprovalCard({
  onDecide,
  ...props
}: Readonly<ApprovalCardProps>): ReactNode {
  const { key } = useUserScope()
  const { request } = props
  const [shown, setShown] = useState({ key, request })
  if (shown.request !== request) setShown({ key, request })
  // The same object as before the user changed is the previous user's.
  else if (shown.key !== key) return null
  return onDecide ? (
    <CardView {...props} onDecide={onDecide} />
  ) : (
    <SelfDecidingCard {...props} />
  )
}
