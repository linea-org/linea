import {
  CopilotChat,
  CopilotChatAssistantMessage,
  CopilotKit,
  useAgent,
  useConfigureSuggestions,
  useCopilotKit,
} from "@copilotkit/react-core/v2"
import {
  useApprovalRequests,
  useExecution,
  useLineaUser,
} from "@linealabs/sdk-react"
import {
  CopilotKitApprovalCard,
  useRenderToolResult,
} from "@linealabs/sdk-react/copilotkit"
import { useSignInAgain } from "linea-demo-kit"
import { useEffect, useState } from "react"
import { orders, orderSchema, type Order, type Refund } from "./demo-data"
import { OrderAgent } from "./order-agent"
import { OrderCard, OrderLoading } from "./order-card"

// CopilotKit's markdown renderer does not redraw a paragraph that grows, so each new word gets a fresh one.
function StreamedMarkdown({ content }: Readonly<{ content: string }>) {
  return (
    <CopilotChatAssistantMessage.MarkdownRenderer
      key={content}
      content={content}
      mode="static"
    />
  )
}

const messageView = {
  assistantMessage: {
    markdownRenderer: StreamedMarkdown,
    toolbarVisible: false,
  },
}

type Refunds = Readonly<Record<string, Refund | "asked" | undefined>>

/**
 * CopilotKit does not know about your users and keeps its messages. A new `key` starts the chat, and what this page
 * remembers about it, again when the user signs out or someone else signs in.
 */
export function SupportDesk() {
  const client = useLineaUser()
  const [chat, setChat] = useState(0)
  useEffect(
    () => client.session.onUserChange(() => setChat((count) => count + 1)),
    [client]
  )
  return <Desk key={chat} />
}

function Desk() {
  const [refunds, setRefunds] = useState<Refunds>({})
  const onError = useSignInAgain()
  const { requests, error } = useApprovalRequests()
  useEffect(() => onError(error), [error, onError])
  // A stand-in for this demo only: in your app, point `runtimeUrl` at your Copilot runtime instead.
  const [agents] = useState(() => ({
    default: new OrderAgent((refund) =>
      setRefunds((current) => ({ ...current, [refund.orderNumber]: refund }))
    ),
  }))

  function decisionOn(refund: Refund) {
    return requests.find(({ id }) => id === refund.approvalRequestId)?.decision
  }
  function isRefunding(orderNumber: string): boolean {
    const refund = refunds[orderNumber]
    if (!refund || refund === "asked") return refund === "asked"
    return decisionOn(refund)?.outcome !== "rejected"
  }

  return (
    <CopilotKit agents__unsafe_dev_only={agents} enableInspector={false}>
      <CopilotKitApprovalCard onError={onError} />
      <div className="support">
        <nav aria-label="Orders">
          <h1>Orders</h1>
          <ul>
            {orders.map((order) => {
              const refund = refunds[order.number]
              return (
                <li key={order.number}>
                  <span>{order.customer}</span>
                  {refund && refund !== "asked" ? (
                    <RefundStatus
                      key={refund.executionId}
                      executionId={refund.executionId}
                      isDecided={Boolean(decisionOn(refund))}
                    />
                  ) : (
                    <span>{order.number}</span>
                  )}
                </li>
              )
            })}
          </ul>
        </nav>
        <SupportChat
          isRefunding={isRefunding}
          onAskRefund={(orderNumber) =>
            setRefunds((current) => ({ ...current, [orderNumber]: "asked" }))
          }
        />
      </div>
    </CopilotKit>
  )
}

/** The page follows the same run as the chat, so an answer there shows here. */
function RefundStatus({
  executionId,
  isDecided,
}: Readonly<{
  executionId: string
  isDecided: boolean
}>) {
  const { execution } = useExecution(executionId)
  const status = execution?.status
  if (status === "succeeded") return <b data-tone="positive">Refunded</b>
  if (status === "failed") return <b data-tone="negative">Not refunded</b>
  return <b>{isDecided ? "Working" : "Needs approval"}</b>
}

type SupportChatProps = {
  isRefunding: (orderNumber: string) => boolean
  onAskRefund: (orderNumber: string) => void
}

function SupportChat({ isRefunding, onAskRefund }: Readonly<SupportChatProps>) {
  const { agent } = useAgent()
  const { copilotkit } = useCopilotKit()

  function askRefund(order: Order, pounds: number) {
    onAskRefund(order.number)
    agent.addMessage({
      id: crypto.randomUUID(),
      role: "user",
      content: `Refund £${pounds} on order ${order.number}`,
    })
    void copilotkit.runAgent({ agent })
  }

  useRenderToolResult({
    name: "show_order",
    result: orderSchema,
    render: ({ status, result }) => {
      if (status === "loading") return <OrderLoading />
      if (status === "failed") {
        return <div className="order order-failed">No order to show</div>
      }
      return (
        <OrderCard
          order={result}
          isRefunding={isRefunding(result.number)}
          onRefund={(pounds) => askRefund(result, pounds)}
        />
      )
    },
  })
  useConfigureSuggestions({
    available: "before-first-message",
    suggestions: [
      { title: "Maya's order", message: "Show me Maya's order 4821" },
      { title: "Tom's order", message: "Show me Tom's order 4790" },
      { title: "An order we do not have", message: "Show me order 9999" },
    ],
  })
  return (
    <section className="support-chat" aria-label="Copilot">
      <CopilotChat
        messageView={messageView}
        input={{ showDisclaimer: false }}
        labels={{
          welcomeMessageText: "Which order?",
          chatInputPlaceholder: "Message",
        }}
      />
    </section>
  )
}
