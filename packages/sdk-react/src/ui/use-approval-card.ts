"use client"

import type {
  ApprovalRequest,
  DecideApprovalRequest,
} from "@linealabs/sdk/user"
import { useCallback, useRef, useState } from "react"
import { useUserScope } from "../hooks/use-user-scope.js"
import type { ApprovalRequestsConnection } from "../index.js"

/** Where an approval card is, from waiting for an answer to its outcome. */
export type ApprovalCardStatus =
  | "waiting"
  | "sending"
  | "failed"
  | "approved"
  | "rejected"
  | "expired"
  | "approved-after-timeout"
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
}

type Answer = {
  cardId: string
  comment: string
  phase: "none" | "sending" | "sent" | "failed"
  intent?: DecideApprovalRequest["decision"]
  error?: unknown
}

export function resolveStatus(
  request: ApprovalRequest,
  { phase, intent }: Pick<Answer, "phase" | "intent"> = { phase: "none" }
): ApprovalCardStatus {
  if (request.status === "cancelled") return "cancelled"
  if (request.decision) {
    const { outcome, reason } = request.decision
    if (reason !== "timeout") return outcome
    return outcome === "approved" ? "approved-after-timeout" : "expired"
  }
  // The API has the answer, and the request that says so is on its way.
  if (phase === "sent" && intent) return intent
  if (phase === "sending" || phase === "failed") return phase
  return "waiting"
}

/**
 * The state behind {@link ApprovalCard}, for a card with your own markup. It keeps the comment and remembers a failed answer, so the user can try again.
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
 *     <button disabled={!card.canDecide} onClick={() => card.decide("approved")}>
 *       {card.status === "failed" ? "Try again" : "Approve"}
 *     </button>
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
  // Another request or user in the same place starts without the last one's comment or error.
  const cardId = `${scope.key}/${request.id}`
  const blank: Answer = { cardId, comment: "", phase: "none" }
  const [stored, setStored] = useState(blank)
  const answer = stored.cardId === cardId ? stored : blank
  const sendingId = useRef<string>(undefined)
  const status = resolveStatus(request, answer)
  const isConnected = connection === "ready"
  const canDecide = isConnected && (status === "waiting" || status === "failed")
  const { comment } = answer
  const setComment = useCallback(
    (next: string) =>
      setStored((current) =>
        current.cardId === cardId
          ? { ...current, comment: next }
          : { cardId, comment: next, phase: "none" }
      ),
    [cardId]
  )
  async function decide(
    decision: DecideApprovalRequest["decision"]
  ): Promise<void> {
    // A second click can come before the next render.
    if (!canDecide || sendingId.current === cardId) return
    sendingId.current = cardId
    const sent = { cardId, comment, intent: decision }
    const settle = (next: Answer) =>
      setStored((current) => (current.cardId === cardId ? next : current))
    setStored({ ...sent, phase: "sending" })
    try {
      await onDecide({ decision, comment: comment.trim() || undefined })
      settle({ ...sent, phase: "sent" })
    } catch (error) {
      settle({ ...sent, phase: "failed", error })
      if (scope.isCurrent()) onError?.(error)
    } finally {
      if (sendingId.current === cardId) sendingId.current = undefined
    }
  }
  return {
    request,
    status,
    intent: answer.intent,
    error: answer.error,
    isConnected,
    canDecide,
    isDecidedByYou:
      request.decision?.decidedBy === "end_user" || answer.phase === "sent",
    comment,
    setComment,
    decide,
  }
}
