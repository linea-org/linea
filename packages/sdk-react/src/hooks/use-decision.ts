"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type {
  ApprovalDecision,
  DecideApprovalRequest,
} from "@linealabs/sdk/user"
import { useLineaUser } from "../provider/linea-user-provider.js"
import { useSessionRefresh } from "./use-session-refresh.js"

/**
 * What {@link useDecision} returns: `decide`, the ids of requests with a call
 * in flight, the last `error` and `reset`.
 */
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

/**
 * Approves or rejects Approval Requests. A double click reuses the first
 * call's idempotency key, so it does not fail with
 * `approval_request_already_decided`. Unmounting aborts the calls in flight,
 * which then reject with an `AbortError`. The API may already have recorded
 * an aborted decision.
 *
 * @example
 * const { decide } = useDecision()
 * await decide(request.id, { decision: "approved", comment: "Looks right" })
 */
export function useDecision(): DecisionState {
  const client = useLineaUser()
  const pendingCounts = useRef(new Map<string, number>())
  // One key per approval and outcome while a call is in flight, so a double
  // click replays the first call instead of hitting approval_request_already_decided.
  const inFlightKeys = useRef(new Map<string, { key: string; calls: number }>())
  const latestDecision = useRef(0)
  const mounted = useRef(true)
  const aborts = useRef(new Set<AbortController>())
  const [pendingApprovalRequestIds, setPendingApprovalRequestIds] = useState<
    string[]
  >([])
  const [error, setError] = useState<unknown>()
  const watchSession = useSessionRefresh(client, setError)
  useEffect(() => {
    // Set again here because Strict Mode runs the cleanup and then the effect once more.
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
      pendingCounts.current.set(
        approvalRequestId,
        (pendingCounts.current.get(approvalRequestId) ?? 0) + 1
      )
      const showPending = () => {
        if (mounted.current) {
          setPendingApprovalRequestIds([...pendingCounts.current.keys()])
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
        inFlight = inFlightKeys.current.get(keyScope) ?? {
          key: client.newIdempotencyKey(),
          calls: 0,
        }
        inFlight.calls += 1
        inFlightKeys.current.set(keyScope, inFlight)
        return await client.approvalRequests.decide(approvalRequestId, input, {
          idempotencyKey: inFlight.key,
          signal: controller.signal,
        })
      } catch (cause) {
        const isLatest = latestDecision.current === decisionSequence
        if (mounted.current && !controller.signal.aborted && isLatest) {
          setError(cause)
        }
        throw cause
      } finally {
        aborts.current.delete(controller)
        if (inFlight) {
          inFlight.calls -= 1
          if (inFlight.calls === 0) inFlightKeys.current.delete(keyScope)
        }
        const remaining =
          (pendingCounts.current.get(approvalRequestId) ?? 1) - 1
        if (remaining === 0) pendingCounts.current.delete(approvalRequestId)
        else pendingCounts.current.set(approvalRequestId, remaining)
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
