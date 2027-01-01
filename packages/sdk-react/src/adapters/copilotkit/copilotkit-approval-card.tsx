"use client"

import { useRenderTool } from "@copilotkit/react-core/v2"
import type { ReactNode } from "react"
import { z } from "zod"
import type { LineaUser } from "@linealabs/sdk/user"
import { useUserChanges } from "../../hooks/use-user-changes.js"
import {
  LineaUserProvider,
  useDecision,
  useLineaUser,
  type ApprovalRequestsOptions,
} from "../../index.js"
import {
  ApprovalCard,
  type ApprovalCardCustomization,
} from "../../ui/approval-card.js"
import { useApprovalFeed } from "../../ui/use-approval-feed.js"
import { LINEA_APPROVAL_ACTION_NAME } from "./copilotkit-approval-action.js"
import {
  useLatestStore,
  useStoreValue,
  type LatestStore,
} from "./use-latest-store.js"

const parameters = z.object({ approvalRequestId: z.string() })

/** The {@link ApprovalRequestsOptions}, and the same ways to change the card as `ApprovalCard` has. */
export type CopilotKitApprovalCardProps = ApprovalRequestsOptions &
  ApprovalCardCustomization & { onError?: (error: unknown) => void }

type ChatApprovals = Pick<
  ReturnType<typeof useApprovalFeed>,
  "requests" | "connection" | "decide"
> &
  ApprovalCardCustomization & {
    client: LineaUser
    user: number
    onError?: (error: unknown) => void
  }

function CardInChat({
  approvalRequestId,
  store,
}: Readonly<{
  approvalRequestId: string | undefined
  store: LatestStore<ChatApprovals>
}>): ReactNode {
  const {
    client,
    user,
    requests,
    connection,
    decide,
    onError,
    classNames,
    components,
    labels,
  } = useStoreValue(store)
  // CopilotKit keeps this card when CopilotKitApprovalCard is unmounted, so it follows the user itself.
  const isCurrent = useUserChanges(client) === user
  const request = requests.find(({ id }) => id === approvalRequestId)
  if (!request || !isCurrent) return null
  return (
    // The chat may be outside the app's own provider.
    <LineaUserProvider client={client}>
      <ApprovalCard
        request={request}
        connection={connection}
        onDecide={(decision) => decide(request.id, decision)}
        onError={onError}
        classNames={classNames}
        components={components}
        labels={labels}
      />
    </LineaUserProvider>
  )
}

/**
 * Shows a Linea Approval Request in a CopilotKit chat as the designed `ApprovalCard`. Import `@linealabs/sdk-react/styles.css` once.
 * Mount it inside {@link LineaUserProvider} and CopilotKit. It answers the same action as {@link CopilotKitApprovalAction}, so mount one of the two.
 *
 * @example
 * import { CopilotKitApprovalCard } from "@linealabs/sdk-react/copilotkit"
 *
 * export function ChatApprovals() {
 *   return <CopilotKitApprovalCard labels={{ approve: "Refund" }} />
 * }
 */
export function CopilotKitApprovalCard({
  conversationId,
  onError,
  classNames,
  components,
  labels,
}: Readonly<CopilotKitApprovalCardProps>): null {
  const client = useLineaUser()
  const user = useUserChanges(client)
  const { requests, connection, decide } = useApprovalFeed(
    conversationId,
    onError,
    useDecision().decide
  )
  const store = useLatestStore<ChatApprovals>({
    client,
    user,
    requests,
    connection,
    decide,
    onError,
    classNames,
    components,
    labels,
  })
  useRenderTool(
    {
      name: LINEA_APPROVAL_ACTION_NAME,
      parameters,
      render: ({ parameters: { approvalRequestId } }) => (
        <CardInChat approvalRequestId={approvalRequestId} store={store} />
      ),
    },
    [store]
  )
  return null
}
