"use client"

import type {
  ApprovalRequest,
  DecideApprovalRequest,
} from "@linealabs/sdk/user"
import { useCallback, useMemo, useRef, useState } from "react"
import { showHiddenCharactersIn } from "../components/show-hidden-characters.js"
import { isUnmountAbort } from "../hooks/use-decision.js"
import { useUserScope } from "../hooks/use-user-scope.js"
import type { ApprovalRequestsConnection } from "../index.js"
import { limitComment } from "./limit-comment.js"
import { usePressGuard, type PressGuardProps } from "./use-press-guard.js"

/** Where an approval card is, from `pending` to its outcome. What a `timeout-decided` request came to is in its `decision.outcome`. */
export type ApprovalCardStatus =
  | "pending"
  | "sending"
  | "failed"
  | "approved"
  | "rejected"
  | "timeout-decided"
  | "cancelled"

/** The `request` to answer, `onDecide` to send the answer, and the feed's `connection`. */
export type ApprovalCardOptions = {
  request: ApprovalRequest
  onDecide: (input: DecideApprovalRequest) => Promise<unknown>
  connection?: ApprovalRequestsConnection
  onError?: (error: unknown) => void
}

/** What an approval card draws. `intent` is the answer being sent, sent or that failed to send. */
export type ApprovalCardState = {
  /** The request with the hidden characters in its `display` written as codes such as `[U+202E]`, so draw this one and not the one you passed. */
  request: ApprovalRequest
  status: ApprovalCardStatus
  intent: DecideApprovalRequest["decision"] | undefined
  error: unknown
  isConnected: boolean
  canDecide: boolean
  isDecidedByYou: boolean
  comment: string
  setComment: (comment: string) => void
  decide: (decision: DecideApprovalRequest["decision"]) => Promise<void>
  /** False until the element with `pressGuardProps` has been in the same place for a second. Show it on your buttons with `aria-disabled`, not `disabled`. */
  isReady: boolean
  /** Spread it on the HTML element around your buttons, or a mouse or touch press meant for what was there before can answer. A press on them then counts only when `isReady`, and a keyboard press always. */
  pressGuardProps: PressGuardProps
}

type Answer = {
  comment: string
  phase: "none" | "sending" | "sent" | "failed"
  intent?: DecideApprovalRequest["decision"]
  error?: unknown
}

type Answers = Readonly<Record<string, Answer>>

const blank: Answer = { comment: "", phase: "none" }

export function resolveStatus(
  request: ApprovalRequest,
  answer?: Pick<Answer, "phase" | "intent">
): ApprovalCardStatus {
  if (request.status === "cancelled") return "cancelled"
  if (request.decision) {
    const { outcome, reason } = request.decision
    return reason === "timeout" ? "timeout-decided" : outcome
  }
  // The API has the answer, and the request that says so is on its way.
  if (answer?.phase === "sent" && answer.intent) return answer.intent
  if (answer?.phase === "sending" || answer?.phase === "failed") {
    return answer.phase
  }
  return "pending"
}

/**
 * The state behind {@link ApprovalCard}, for a card with your own markup. It keeps the comment and remembers a failed answer, so the user can try again.
 * It keeps these for each request, so one card can show one request after another. A comment stops at the 2048 bytes the API accepts.
 * Draw the `request` it returns, whose text cannot hide or reverse anything, and put `pressGuardProps` around your buttons, so that a press meant for something else does not answer.
 *
 * @example
 * import { useDecision, type ApprovalRequest } from "@linealabs/sdk-react"
 * import { useApprovalCard } from "@linealabs/sdk-react/ui"
 *
 * export function Ticket({ request }: { request: ApprovalRequest }) {
 *   const { decide } = useDecision()
 *   const card = useApprovalCard({
 *     request,
 *     onDecide: (input) => decide(request.id, input),
 *   })
 *   return (
 *     <div {...card.pressGuardProps}>
 *       <p>{card.request.display.title}</p>
 *       <button
 *         aria-disabled={!card.canDecide || !card.isReady}
 *         onClick={() => void card.decide("approved")}
 *       >
 *         {card.status === "failed" ? "Try again" : "Approve"}
 *       </button>
 *     </div>
 *   )
 * }
 */
export function useApprovalCard({
  request,
  onDecide,
  connection = "ready",
  onError,
}: ApprovalCardOptions): ApprovalCardState {
  const scope = useUserScope()
  const [stored, setStored] = useState<{
    user: typeof scope.key
    answers: Answers
  }>({
    user: scope.key,
    answers: {},
  })
  // Another user starts without the last one's comments and answers.
  if (stored.user !== scope.key) setStored({ user: scope.key, answers: {} })
  const { id } = request
  const answers = stored.user === scope.key ? stored.answers : {}
  const answer = answers[id] ?? blank
  const sendingIds = useRef(new Set<string>())
  const status = resolveStatus(request, answer)
  const { isReady, pressGuardProps } = usePressGuard(
    id,
    status,
    status === "pending" || status === "sending" || status === "failed"
  )
  const isConnected = connection === "ready"
  const canDecide = isConnected && (status === "pending" || status === "failed")
  const change = useCallback(
    (changes: Partial<Answer>) =>
      setStored((current) => {
        if (current.user !== scope.key) return current
        const next = { ...(current.answers[id] ?? blank), ...changes }
        return { ...current, answers: { ...current.answers, [id]: next } }
      }),
    [id, scope.key]
  )
  const setComment = useCallback(
    (next: string) => change({ comment: limitComment(next) }),
    [change]
  )
  async function decide(
    decision: DecideApprovalRequest["decision"]
  ): Promise<void> {
    const sendingId = `${scope.key}/${id}`
    // A second click can come before the next render.
    if (!canDecide || sendingIds.current.has(sendingId)) return
    sendingIds.current.add(sendingId)
    change({ phase: "sending", intent: decision, error: undefined })
    try {
      const comment = answer.comment.trim() || undefined
      await onDecide({ decision, comment })
      change({ phase: "sent" })
    } catch (error) {
      change({ phase: "failed", error })
      // Leaving the page is not a failure to report.
      if (scope.isCurrent() && !isUnmountAbort(error)) onError?.(error)
    } finally {
      sendingIds.current.delete(sendingId)
    }
  }
  return {
    request: useMemo(() => showHiddenCharactersIn(request), [request]),
    status,
    intent: answer.intent,
    error: answer.error,
    isConnected,
    canDecide,
    isDecidedByYou:
      request.decision?.decidedBy === "end_user" || answer.phase === "sent",
    comment: answer.comment,
    setComment,
    decide,
    isReady,
    pressGuardProps,
  }
}
