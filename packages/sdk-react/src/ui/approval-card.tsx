"use client"

import type {
  ApprovalRequest,
  DecideApprovalRequest,
} from "@linealabs/sdk/user"
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react"
import {
  toDisplay,
  type ApprovalDisplay,
} from "../components/show-hidden-characters.js"
import { useUserScope } from "../hooks/use-user-scope.js"
import { useDecision } from "../index.js"
import {
  defaultApprovalCardLabels,
  type ApprovalCardLabels,
} from "./approval-card-labels.js"
import { className } from "./class-name.js"
import { Icon } from "./icons.js"
import { RequestBar } from "./request-bar.js"
import { formatTime, useIsInBrowser, useNow } from "./time.js"
import {
  isOpenStatus,
  useApprovalAnswer,
  type ApprovalAnswerState,
  type ApprovalCardOptions,
  type ApprovalCardStatus,
} from "./use-approval-card.js"
import { useIsScrollable } from "./use-is-scrollable.js"
import { usePressGuard, type ApprovalButtonProps } from "./use-press-guard.js"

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

/** What each replaceable part receives: the request, its answer so far, how to answer, and the card's `labels` and `classNames`. */
export type ApprovalCardPartProps = {
  /** As the API sent it. Draw `display`, and use this for what you compare, look up or put in a link. */
  request: ApprovalRequest
  /** The text to draw, with hidden characters as codes such as `[U+202E]`. */
  display: ApprovalDisplay
  status: ApprovalCardStatus
  /** The answer being sent, sent or that failed to send. */
  intent: DecideApprovalRequest["decision"] | undefined
  isDecidedByYou: boolean
  /** False while an answer is sent, after it, and while the feed reconnects. */
  canDecide: boolean
  comment: string
  setComment: (comment: string) => void
  decide: (decision: DecideApprovalRequest["decision"]) => Promise<void>
  labels: ApprovalCardLabels
  classNames: ApprovalCardClassNames
}

/** Only what parts are promised, so the hook can change without breaking them. */
export function useCardParts(
  card: ApprovalAnswerState,
  { labels, classNames = {} }: ApprovalCardCustomization
): ApprovalCardPartProps {
  const { request } = card
  const display = useMemo(() => toDisplay(request), [request])
  return {
    request,
    display,
    status: card.status,
    intent: card.intent,
    isDecidedByYou: card.isDecidedByYou,
    canDecide: card.canDecide,
    comment: card.comment,
    setComment: card.setComment,
    decide: card.decide,
    labels: resolveLabels(labels),
    classNames,
  }
}

/** What your own `Actions` part receives: what every part does, and the props for the buttons. */
export type ApprovalCardActionsProps = ApprovalCardPartProps & {
  /** Spread it on your button. It answers, and looks disabled while a press does not count. */
  approveButtonProps: ApprovalButtonProps
  rejectButtonProps: ApprovalButtonProps
  /** False just after the card appeared or moved, while a mouse or touch press is ignored. Show it on your buttons with `aria-disabled`: `disabled` drops keyboard focus and blocks keyboard presses, which always count. */
  isReady: boolean
}

/** The parts of an approval card you can replace. Each gets {@link ApprovalCardPartProps}, and `Actions` also {@link ApprovalCardActionsProps}. */
export type ApprovalCardComponents = Partial<
  Record<
    "Header" | "Details" | "Deadline" | "Comment" | "Outcome",
    ComponentType<ApprovalCardPartProps>
  > & { Actions: ComponentType<ApprovalCardActionsProps> }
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

type Ended = Pick<ApprovalCardPartProps, "request" | "status">

export function outcomeLabel(
  {
    request,
    status,
    isDecidedByYou,
  }: Ended & Pick<ApprovalCardPartProps, "isDecidedByYou">,
  labels: ApprovalCardLabels
): string | undefined {
  switch (status) {
    case "approved":
      return isDecidedByYou ? labels.approvedByYou : labels.approved
    case "rejected":
      return isDecidedByYou ? labels.rejectedByYou : labels.rejected
    case "timeout-decided":
      return request.decision?.outcome === "approved"
        ? labels.timeoutApproved
        : labels.timeoutRejected
    case "cancelled":
      return labels.cancelled
    default:
      return undefined
  }
}

/** The `data-` attributes the stylesheet goes by. */
export function outcomeData({ request, status }: Ended) {
  return {
    "data-status": status,
    "data-outcome": request.decision?.outcome,
  }
}

export function OutcomeIcon({ request, status }: Readonly<Ended>): ReactNode {
  const isApproved =
    status === "approved" || request.decision?.outcome === "approved"
  if (isApproved && status !== "cancelled") return <Icon name="check" />
  return <Icon name={status === "rejected" ? "cross" : "dash"} />
}

/** A time of day, drawn in the browser because only that knows the reader's time zone. */
export function LocalTime({ iso }: Readonly<{ iso: string }>): ReactNode {
  return <time dateTime={iso}>{useIsInBrowser() ? formatTime(iso) : null}</time>
}

export function endedAt(request: ApprovalRequest): string | undefined {
  return request.decision?.decidedAt ?? request.cancelledAt ?? undefined
}

function Details({
  display,
  classNames,
}: Readonly<Pick<ApprovalCardPartProps, "display" | "classNames">>): ReactNode {
  if (display.details.length === 0) return null
  return (
    <dl className={className("linea-approval-details", classNames.details)}>
      {display.details.map(({ key, label, value }) => (
        <div key={key}>
          <dt dir="auto">{label}</dt>
          <dd dir="auto">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** How long is left to answer, kept up to date. */
export function TimeLeft({
  request,
  status,
  canDecide,
  labels,
}: Readonly<
  Pick<ApprovalCardPartProps, "request" | "status" | "canDecide" | "labels">
>): ReactNode {
  const now = useNow(15_000, request.expiresAt !== null)
  const isInBrowser = useIsInBrowser()
  if (!canDecide && status !== "sending") {
    return <span>{labels.reconnecting}</span>
  }
  if (!request.expiresAt || !isInBrowser) return null
  const minutes = Math.ceil((Date.parse(request.expiresAt) - now) / 60_000)
  return <span>{labels.timeLeft(minutes)}</span>
}

function Deadline(props: Readonly<ApprovalCardPartProps>): ReactNode {
  const { request, labels, classNames } = props
  const isInBrowser = useIsInBrowser()
  return (
    <p className={className("linea-approval-deadline", classNames.deadline)}>
      <span>
        {isInBrowser ? labels.askedAt(formatTime(request.requestedAt)) : null}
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
}: Readonly<ApprovalCardPartProps>): ReactNode {
  return (
    <input
      className={className("linea-approval-comment", classNames.comment)}
      aria-label={labels.comment}
      placeholder={labels.comment}
      autoComplete="off"
      readOnly={status === "sending"}
      value={comment}
      onChange={(event) => setComment(event.currentTarget.value)}
    />
  )
}

function Actions({
  display,
  status,
  intent,
  approveButtonProps,
  rejectButtonProps,
  labels,
  classNames,
}: Readonly<ApprovalCardActionsProps>): ReactNode {
  const titleId = `${useId()}-title`
  const buttons = [
    {
      decision: "rejected",
      props: rejectButtonProps,
      text: labels.reject,
      busy: labels.rejecting,
    },
    {
      decision: "approved",
      props: approveButtonProps,
      text: labels.approve,
      busy: labels.approving,
    },
  ] as const
  return (
    <div className={className("linea-approval-actions", classNames.actions)}>
      <span id={titleId} hidden>
        {display.title}
      </span>
      {buttons.map(({ decision, props, text, busy }) => {
        const isSending = status === "sending" && intent === decision
        const isRetry = status === "failed" && intent === decision
        const idleText = isRetry ? labels.tryAgain : text
        return (
          <button
            key={decision}
            // `aria-disabled` and not `disabled`, which would drop keyboard focus while the answer is sent.
            {...props}
            className={className(
              `linea-approval-${decision === "approved" ? "approve" : "reject"}`,
              decision === "approved" ? classNames.approve : classNames.reject
            )}
            aria-describedby={titleId}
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

function Outcome(props: Readonly<ApprovalCardPartProps>): ReactNode {
  const { request, labels, classNames } = props
  const time = endedAt(request)
  return (
    <p className={className("linea-approval-outcome", classNames.outcome)}>
      <OutcomeIcon {...props} />
      {outcomeLabel(props, labels)} {time ? <LocalTime iso={time} /> : null}
    </p>
  )
}

/** The bottom of the card: the comment and buttons, or what came of them. */
export function ApprovalAnswer({
  components = {},
  ...part
}: Readonly<
  ApprovalCardPartProps & { components?: ApprovalCardComponents }
>): ReactNode {
  const { request, status, intent, labels, classNames } = part
  const isSettled = outcomeLabel(part, labels) !== undefined
  const { areaProps, ...actions } = usePressGuard({
    requestId: request.id,
    status,
    isOpen: !isSettled,
    canDecide: part.canDecide,
    decide: part.decide,
  })
  // The answer area, while the user is on its buttons.
  const focused = useRef<HTMLElement>(null)
  const wasOpen = useRef(!isSettled)
  const CommentPart = components.Comment ?? Comment
  const ActionsPart = components.Actions ?? Actions
  const OutcomePart = components.Outcome ?? Outcome
  useEffect(() => {
    // The buttons the user was on are gone, so their place goes to the outcome.
    if (isSettled) focused.current?.focus()
    focused.current = null
  }, [isSettled])
  let announcement: string | undefined
  if (status === "sending") {
    announcement = intent === "rejected" ? labels.rejecting : labels.approving
  } else if (isSettled && wasOpen.current) {
    announcement = outcomeLabel(part, labels)
  }
  return (
    <div
      {...areaProps}
      className="linea-approval-answer"
      tabIndex={-1}
      onFocus={({ currentTarget }) => {
        focused.current = isSettled ? null : currentTarget
      }}
      onBlur={() => {
        focused.current = null
      }}
    >
      <output className="linea-visually-hidden">{announcement}</output>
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
          <ActionsPart {...part} {...actions} />
        </>
      )}
    </div>
  )
}

export function ApprovalDetails({
  components = {},
  ...part
}: Readonly<
  ApprovalCardPartProps & { components?: ApprovalCardComponents }
>): ReactNode {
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
  const card = useApprovalAnswer(options)
  const titleId = useId()
  const body = useRef<HTMLElement>(null)
  const note = useRef<HTMLParagraphElement>(null)
  const isScrollable = useIsScrollable(body, note)
  const isOpen = isOpenStatus(card.status)
  const part = useCardParts(card, { labels, classNames })
  const { title, description } = part.display
  const HeaderPart = components.Header
  const DeadlinePart = components.Deadline ?? Deadline
  const name = HeaderPart
    ? { "aria-label": title }
    : { "aria-labelledby": titleId }
  return (
    <article
      className={className("linea linea-approval", classNames.root)}
      {...outcomeData(card)}
      {...name}
      aria-busy={card.status === "sending"}
    >
      {/* A long request scrolls, and its buttons stay in view. The keyboard needs the focus to scroll it, which Safari gives to nothing by itself. */}
      <section
        ref={body}
        className="linea-approval-body"
        {...(isScrollable ? name : undefined)}
        tabIndex={isScrollable ? 0 : undefined}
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
              {title}
            </h3>
            {description ? (
              <p
                className={className(
                  "linea-approval-description",
                  classNames.description
                )}
                dir="auto"
              >
                {description}
              </p>
            ) : null}
          </header>
        )}
        <ApprovalDetails {...part} components={components} />
        {isOpen && isScrollable ? (
          <p ref={note} className="linea-approval-more" aria-hidden="true">
            {part.labels.scrollForMore}
          </p>
        ) : null}
      </section>
      {isOpen ? <DeadlinePart {...part} /> : null}
      <ApprovalAnswer {...part} components={components} />
      {isOpen ? (
        <RequestBar title={title} label={part.labels.scrollForMore} />
      ) : null}
    </article>
  )
}

function SelfDecidingCard(
  props: Readonly<Omit<ApprovalCardProps, "onDecide">>
): ReactNode {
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
 * A mouse or touch press counts once the buttons have been in the same place on the screen for a second. Until then they look disabled, as the press may be meant for what was there before.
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
