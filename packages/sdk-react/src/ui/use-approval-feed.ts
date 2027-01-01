"use client"

import {
  LineaUserApiError,
  type ApprovalDecision,
  type DecideApprovalRequest,
} from "@linealabs/sdk/user"
import { useCallback, useEffect, useRef } from "react"
import { countUserChanges } from "../hooks/use-user-changes.js"
import { useUserScope } from "../hooks/use-user-scope.js"
import {
  useApprovalRequests,
  useDecision,
  type ApprovalRequestsState,
} from "../index.js"

/** The live requests and one `decide` for all of them, kept above the cards so that a card can go while its answer is sent. */
export function useApprovalFeed(
  conversationId: string | undefined,
  onError: ((error: unknown) => void) | undefined
): ApprovalRequestsState & {
  decide: (
    approvalRequestId: string,
    input: DecideApprovalRequest
  ) => Promise<ApprovalDecision>
} {
  const approvals = useApprovalRequests({ conversationId })
  const decision = useDecision()
  const { client, user } = useUserScope()
  const { error, refresh } = approvals
  const { decide: send } = decision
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
