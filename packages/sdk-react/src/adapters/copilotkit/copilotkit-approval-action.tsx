"use client"

import { useRenderTool } from "@copilotkit/react-core/v2"
import { z } from "zod"
import {
  ApprovalRequestCard,
  useApprovalRequests,
  useDecision,
  type ApprovalDecision,
  type ApprovalRequest,
  type ApprovalRequestCardProps,
  type ApprovalRequestPresentation,
  type ApprovalRequestsOptions,
  type DecideApprovalRequest,
  type DecisionState,
} from "../../index.js"
import { useState, type ReactNode } from "react"

/**
 * Name of the CopilotKit action that `CopilotKitApprovalAction` registers,
 * `linea_approval_request`.
 */
export const LINEA_APPROVAL_ACTION_NAME = "linea_approval_request"

const approvalActionParameters = z.object({
  approvalRequestId: z.string(),
})

/**
 * An `ApprovalRequestPresentation` plus `approve()` and `reject()` that submit
 * the decision.
 */
export type CopilotKitApprovalPresentation = ApprovalRequestPresentation & {
  approve: (comment?: string) => Promise<ApprovalDecision>
  reject: (comment?: string) => Promise<ApprovalDecision>
}

/**
 * Props for `CopilotKitApprovalAction`: the `useApprovalRequests` options and
 * an optional `render` for the approval UI.
 */
export type CopilotKitApprovalActionProps = ApprovalRequestsOptions & {
  render?: (presentation: CopilotKitApprovalPresentation) => ReactNode
}

type CopilotKitApprovalRequestProps = Readonly<{
  request: ApprovalRequest
  connection: ApprovalRequestCardProps["connection"]
  connectionError: unknown
  decide: DecisionState["decide"]
  render: CopilotKitApprovalActionProps["render"]
}>

function CopilotKitApprovalRequest({
  request,
  connection,
  connectionError,
  decide,
  render,
}: CopilotKitApprovalRequestProps): ReactNode {
  const [decisionError, setDecisionError] = useState<unknown>()
  async function submit(
    outcome: DecideApprovalRequest["decision"],
    comment?: string
  ): Promise<ApprovalDecision> {
    setDecisionError(undefined)
    try {
      return await decide(request.id, { decision: outcome, comment })
    } catch (cause) {
      setDecisionError(cause)
      throw cause
    }
  }
  const approve = (comment?: string) => submit("approved", comment)
  const reject = (comment?: string) => submit("rejected", comment)
  return (
    <ApprovalRequestCard
      request={request}
      connection={connection}
      error={
        connectionError ??
        (request.status === "pending" ? decisionError : undefined)
      }
      onApprove={approve}
      onReject={reject}
      render={
        render
          ? (presentation) => render({ ...presentation, approve, reject })
          : undefined
      }
    />
  )
}

/**
 * Registers a CopilotKit action that shows a Linea Approval Request in the
 * chat and submits the user's decision. Render it once inside
 * `LineaUserProvider` and CopilotKit.
 */
export function CopilotKitApprovalAction({
  conversationId,
  render,
}: CopilotKitApprovalActionProps): null {
  const approvals = useApprovalRequests({ conversationId })
  const decision = useDecision()
  useRenderTool(
    {
      name: LINEA_APPROVAL_ACTION_NAME,
      parameters: approvalActionParameters,
      render: ({ parameters }) => {
        if (!parameters.approvalRequestId || approvals.connection === "loading")
          return null
        const request = approvals.requests.find(
          (candidate) => candidate.id === parameters.approvalRequestId
        )
        if (!request) return null
        return (
          <CopilotKitApprovalRequest
            request={request}
            connection={approvals.connection}
            connectionError={approvals.error}
            decide={decision.decide}
            render={render}
          />
        )
      },
    },
    [
      approvals.connection,
      approvals.error,
      approvals.requests,
      decision.decide,
      render,
    ]
  )
  return null
}
