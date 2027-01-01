"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type {
  ApprovalDecision,
  DecideApprovalRequest,
} from "@linealabs/sdk/user"
import { useLineaUser } from "../provider/linea-user-provider.js"
import { useSessionRefresh } from "./use-session-refresh.js"
import { useUserChanges } from "./use-user-changes.js"

/** What {@link useDecision} returns, including the requests with a call in flight. */
export type DecisionState = {
  decide: (
    approvalRequestId: string,
    input: DecideApprovalRequest
  ) => Promise<ApprovalDecision>
  pendingApprovalRequestIds: readonly string[]
  pendingApprovalRequestId: string | undefined
  error: unknown
  reset: () => void
}

// The errors of calls that unmounting stopped, which the designed components do not report.
const unmountAborts = new WeakSet<object>()

export function isUnmountAbort(cause: unknown): boolean {
  return typeof cause === "object" && cause !== null && unmountAborts.has(cause)
}

// The calls one user has in flight.
function newCalls() {
  return {
    pendingCounts: new Map<string, number>(),
    // One key per approval and outcome in flight, so a double click replays the call instead of hitting approval_request_already_decided.
    inFlightKeys: new Map<string, { key: string; calls: number }>(),
  }
}

/**
 * Approves or rejects Approval Requests; a double click reuses the first call's idempotency key.
 * Unmounting aborts calls with an `AbortError`, though the API may already have recorded the decision.
 *
 * @example
 * const { decide } = useDecision()
 * await decide(request.id, { decision: "approved", comment: "Looks right" })
 */
export function useDecision(): DecisionState {
  const client = useLineaUser()
  const user = useUserChanges(client)
  const current = useRef({ user, ...newCalls() })
  const latestDecision = useRef(0)
  const mounted = useRef(true)
  const aborts = useRef(new Set<AbortController>())
  const [pendingApprovalRequestIds, setPendingApprovalRequestIds] = useState<
    string[]
  >([])
  const [error, setError] = useState<unknown>()
  // Reset while rendering, so the previous user's data is never shown to the next one.
  const [shownUser, setShownUser] = useState(user)
  if (shownUser !== user) {
    setShownUser(user)
    setPendingApprovalRequestIds([])
    setError(undefined)
  }
  // A call the previous user left in flight still settles for its caller, but not in this state.
  if (current.current.user !== user) current.current = { user, ...newCalls() }
  const watchSession = useSessionRefresh(client, user, setError)
  useEffect(() => {
    // Strict Mode runs the cleanup and then the effect once more.
    mounted.current = true
    const inFlight = aborts.current
    return () => {
      mounted.current = false
      for (const controller of inFlight) controller.abort()
    }
  }, [])
  const decide = useCallback(
    async (approvalRequestId: string, input: DecideApprovalRequest) => {
      watchSession()
      const decisionSequence = ++latestDecision.current
      const calls = current.current
      const { pendingCounts, inFlightKeys } = calls
      pendingCounts.set(
        approvalRequestId,
        (pendingCounts.get(approvalRequestId) ?? 0) + 1
      )
      const showPending = () => {
        if (mounted.current && current.current === calls) {
          setPendingApprovalRequestIds([...pendingCounts.keys()])
        }
      }
      showPending()
      if (mounted.current) setError(undefined)
      const controller = new AbortController()
      aborts.current.add(controller)
      const keyScope = `${approvalRequestId}:${input.decision}`
      let inFlight: { key: string; calls: number } | undefined
      try {
        // The client owns key generation so an injected Web Crypto is honored.
        inFlight = inFlightKeys.get(keyScope) ?? {
          key: client.newIdempotencyKey(),
          calls: 0,
        }
        inFlight.calls += 1
        inFlightKeys.set(keyScope, inFlight)
        return await client.approvalRequests.decide(approvalRequestId, input, {
          idempotencyKey: inFlight.key,
          signal: controller.signal,
        })
      } catch (cause) {
        if (
          controller.signal.aborted &&
          typeof cause === "object" &&
          cause !== null
        ) {
          unmountAborts.add(cause)
        }
        const isLatest = latestDecision.current === decisionSequence
        const isShown = mounted.current && current.current === calls
        if (isShown && !controller.signal.aborted && isLatest) {
          setError(cause)
        }
        throw cause
      } finally {
        aborts.current.delete(controller)
        if (inFlight) {
          inFlight.calls -= 1
          if (inFlight.calls === 0) inFlightKeys.delete(keyScope)
        }
        const remaining = (pendingCounts.get(approvalRequestId) ?? 1) - 1
        if (remaining === 0) pendingCounts.delete(approvalRequestId)
        else pendingCounts.set(approvalRequestId, remaining)
        showPending()
      }
    },
    [client, watchSession]
  )
  const reset = useCallback(() => setError(undefined), [])
  return {
    decide,
    pendingApprovalRequestIds,
    pendingApprovalRequestId: pendingApprovalRequestIds.at(-1),
    error,
    reset,
  }
}
