"use client"

import {
  LineaUserApiError,
  type DecideApprovalRequest,
} from "@linealabs/sdk/user"
import { useCallback, useEffect, useRef } from "react"
import { countUserChanges } from "../hooks/use-user-changes.js"
import { useUserScope } from "../hooks/use-user-scope.js"
import {
  useApprovalRequests,
  type ApprovalRequestsState,
  type DecisionState,
} from "../index.js"

/** The live requests, and a `decide` that reloads them when someone else was first. `send` is from a `useDecision` above the cards, so that a card can go while its answer is sent. */
export function useApprovalFeed(
  conversationId: string | undefined,
  onError: ((error: unknown) => void) | undefined,
  send: DecisionState["decide"]
): ApprovalRequestsState & Pick<DecisionState, "decide"> {
  const approvals = useApprovalRequests({ conversationId })
  const { client, user } = useUserScope()
  const { error, refresh } = approvals
  const report = useRef(onError)
  useEffect(() => {
    report.current = onError
  })
  useEffect(() => {
    if (error !== undefined) report.current?.(error)
  }, [error])
  const decide = useCallback(
    async (approvalRequestId: string, input: DecideApprovalRequest) => {
      try {
        return await send(approvalRequestId, input)
      } catch (cause) {
        // Someone else answered or cancelled first, so show that instead of a retry that cannot work.
        const isTooLate =
          cause instanceof LineaUserApiError && cause.status === 409
        if (isTooLate && countUserChanges(client) === user) void refresh()
        throw cause
      }
    },
    [client, refresh, send, user]
  )
  return { ...approvals, decide }
}
