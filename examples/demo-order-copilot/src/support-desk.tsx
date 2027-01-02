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
import { money, usePerson, useSignInAgain } from "linea-demo-kit"
import { useEffect, useState } from "react"
import { Brand } from "./brand"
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

const approvalClasses = {
  root: "slip",
  header: "sticky-title",
  actions: "slip-actions",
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
  const person = usePerson()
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
  function refundOf(orderNumber: string): Refund | "asked" | undefined {
    const refund = refunds[orderNumber]
    if (!refund || refund === "asked") return refund
    return decisionOn(refund)?.outcome === "rejected" ? undefined : refund
  }

  return (
    <CopilotKit agents__unsafe_dev_only={agents} enableInspector={false}>
      <CopilotKitApprovalCard classNames={approvalClasses} onError={onError} />
      <div className="support">
        <header>
          <h1>
            <Brand />
          </h1>
          <p>{person.name}</p>
        </header>
        <aside aria-labelledby="orders-heading">
          <h2 id="orders-heading">Orders</h2>
          <ul>
            {orders.map((order) => {
              const refund = refunds[order.number]
              return (
                <li key={order.number}>
                  <b>{order.number}</b>
                  <span>{money(totalOf(order))}</span>
                  <span>{order.customer}</span>
                  {refund && refund !== "asked" ? (
                    <RefundStatus
                      key={refund.executionId}
                      refund={refund}
                      isDecided={Boolean(decisionOn(refund))}
                    />
                  ) : (
                    <OrderProgress order={order} />
                  )}
                </li>
              )
            })}
          </ul>
        </aside>
        <SupportChat
          refundOf={refundOf}
          onAskRefund={(orderNumber) =>
            setRefunds((current) => ({ ...current, [orderNumber]: "asked" }))
          }
        />
      </div>
    </CopilotKit>
  )
}

function totalOf(order: Order): number {
  return order.lines.reduce((sum, { pounds }) => sum + pounds, 0)
}

function OrderProgress({ order }: Readonly<{ order: Order }>) {
  const latest = order.progress.at(-1)
  if (!latest) return null
  return (
    <span data-tone={latest.isProblem ? "negative" : undefined}>
      {latest.label} {latest.at}
    </span>
  )
}

/** The page follows the same run as the chat, so an answer there shows here. */
function RefundStatus({
  refund,
  isDecided,
}: Readonly<{
  refund: Refund
  isDecided: boolean
}>) {
  const { execution } = useExecution(refund.executionId)
  const status = execution?.status
  if (status === "succeeded") {
    return <em data-tone="positive">{money(refund.pounds)} refunded</em>
  }
  if (status === "failed") return <em data-tone="negative">Not refunded</em>
  return <em>{isDecided ? "Working" : "Needs approval"}</em>
}

type SupportChatProps = {
  refundOf: (orderNumber: string) => Refund | "asked" | undefined
  onAskRefund: (orderNumber: string) => void
}

function SupportChat({ refundOf, onAskRefund }: Readonly<SupportChatProps>) {
  const { agent } = useAgent()
  const { copilotkit } = useCopilotKit()

  function askRefund(order: Order, pounds: number) {
    onAskRefund(order.number)
    agent.addMessage({
      id: crypto.randomUUID(),
      role: "user",
      content: `Refund ${money(pounds)} on order ${order.number}`,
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
          refund={refundOf(result.number)}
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
          welcomeMessageText: "Which order is it?",
          chatInputPlaceholder: "Type an order number",
        }}
      />
    </section>
  )
}
