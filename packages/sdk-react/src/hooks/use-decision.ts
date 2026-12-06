"use client"

import { useCallback, useRef, useState } from "react"
import type {
  ApprovalDecision,
  DecideApprovalRequest,
} from "@linealabs/sdk/user"
import { useLineaUserClient } from "../provider/linea-user-provider.js"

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

function newIdempotencyKey(): string {
  const crypto = globalThis.crypto
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID()
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("")
}

export function useDecision(): DecisionState {
  const client = useLineaUserClient()
  const pendingCounts = useRef(new Map<string, number>())
  // One key per approval and outcome while a call is in flight, so a double
  // click replays the first call instead of hitting approval_request_already_decided.
  const inFlightKeys = useRef(new Map<string, { key: string; calls: number }>())
  const latestDecision = useRef(0)
  const [pendingApprovalRequestIds, setPendingApprovalRequestIds] = useState<
    string[]
  >([])
  const [error, setError] = useState<unknown>()
  const decide = useCallback(
    async (approvalRequestId: string, input: DecideApprovalRequest) => {
      const decisionSequence = ++latestDecision.current
      pendingCounts.current.set(
        approvalRequestId,
        (pendingCounts.current.get(approvalRequestId) ?? 0) + 1
      )
      setPendingApprovalRequestIds([...pendingCounts.current.keys()])
      setError(undefined)
      const keyScope = `${approvalRequestId}:${input.decision}`
      const inFlight = inFlightKeys.current.get(keyScope) ?? {
        key: newIdempotencyKey(),
        calls: 0,
      }
      inFlight.calls += 1
      inFlightKeys.current.set(keyScope, inFlight)
      try {
        return await client.decide(approvalRequestId, input, {
          idempotencyKey: inFlight.key,
        })
      } catch (cause) {
        if (latestDecision.current === decisionSequence) setError(cause)
        throw cause
      } finally {
        inFlight.calls -= 1
        if (inFlight.calls === 0) inFlightKeys.current.delete(keyScope)
        const remaining =
          (pendingCounts.current.get(approvalRequestId) ?? 1) - 1
        if (remaining === 0) pendingCounts.current.delete(approvalRequestId)
        else pendingCounts.current.set(approvalRequestId, remaining)
        setPendingApprovalRequestIds([...pendingCounts.current.keys()])
      }
    },
    [client]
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
