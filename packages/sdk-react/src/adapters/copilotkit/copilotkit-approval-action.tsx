"use client"

import { useRenderTool } from "@copilotkit/react-core/v2"
import { z } from "zod"
import type { LineaUser } from "@linealabs/sdk/user"
import { useUserChanges } from "../../hooks/use-user-changes.js"
import {
  ApprovalRequestCard,
  useApprovalRequests,
  useDecision,
  useLineaUser,
  type ApprovalDecision,
  type ApprovalRequest,
  type ApprovalRequestCardProps,
  type ApprovalRequestPresentation,
  type ApprovalRequestsOptions,
  type DecideApprovalRequest,
  type DecisionState,
} from "../../index.js"
import { useState, type ReactNode } from "react"

/** CopilotKit action name that {@link CopilotKitApprovalAction} registers. */
export const LINEA_APPROVAL_ACTION_NAME = "linea_approval_request"

const approvalActionParameters = z.object({
  approvalRequestId: z.string(),
})

/** An {@link ApprovalRequestPresentation} plus `approve` and `reject`, which submit the decision. */
export type CopilotKitApprovalPresentation = ApprovalRequestPresentation & {
  approve: (comment?: string) => Promise<ApprovalDecision>
  reject: (comment?: string) => Promise<ApprovalDecision>
}

/** The {@link ApprovalRequestsOptions} and an optional `render` for the approval UI. `render` gets the request unchanged, so draw its text with `showHiddenCharacters`. */
export type CopilotKitApprovalActionProps = ApprovalRequestsOptions & {
  render?: (presentation: CopilotKitApprovalPresentation) => ReactNode
}

type CopilotKitApprovalRequestProps = Readonly<{
  client: LineaUser
  user: number
  request: ApprovalRequest
  connection: ApprovalRequestCardProps["connection"]
  connectionError: unknown
  decide: DecisionState["decide"]
  render: CopilotKitApprovalActionProps["render"]
}>

function CopilotKitApprovalRequest({
  client,
  user,
  request,
  connection,
  connectionError,
  decide,
  render,
}: CopilotKitApprovalRequestProps): ReactNode {
  // CopilotKit keeps this card when CopilotKitApprovalAction is unmounted, so it follows the user itself.
  const isCurrent = useUserChanges(client) === user
  const [decisionError, setDecisionError] = useState<unknown>()
  if (!isCurrent) return null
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
  // The default card shows a failed decision itself; a custom render calls `approve` and `reject` directly, so tell it here.
  function withDecision(
    presentation: ApprovalRequestPresentation
  ): CopilotKitApprovalPresentation {
    const actions = { ...presentation, approve, reject }
    if (decisionError === undefined || request.status !== "pending") {
      return actions
    }
    const error = presentation.error ?? decisionError
    if (presentation.state !== "pending") return { ...actions, error }
    return { ...actions, error, label: "Decision failed", tone: "negative" }
  }
  return (
    <ApprovalRequestCard
      request={request}
      connection={connection}
      error={connectionError}
      onApprove={approve}
      onReject={reject}
      render={
        render
          ? (presentation) => render(withDecision(presentation))
          : undefined
      }
    />
  )
}

/**
 * Shows a Linea Approval Request in a CopilotKit chat and submits the decision. Mount it inside {@link LineaUserProvider} and CopilotKit.
 *
 * @example
 * <CopilotKit runtimeUrl="/api/copilotkit">
 *   <LineaUserProvider client={client}>
 *     <CopilotKitApprovalAction />
 *   </LineaUserProvider>
 * </CopilotKit>
 */
export function CopilotKitApprovalAction({
  conversationId,
  render,
}: CopilotKitApprovalActionProps): null {
  const client = useLineaUser()
  const user = useUserChanges(client)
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
            client={client}
            user={user}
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
      client,
      decision.decide,
      render,
      user,
    ]
  )
  return null
}
