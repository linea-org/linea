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
import type { LineaUser } from "@linealabs/sdk/user"
import {
  CopilotKitApprovalCard,
  useRenderToolResult,
} from "@linealabs/sdk-react/copilotkit"
import { money, usePerson, useSignInAgain } from "linea-demo-kit"
import { useCallback, useEffect, useState } from "react"
import { Brand } from "./brand"
import { orders, orderSchema, type Order } from "./demo-data"
import { OrderAgent } from "./order-agent"
import { OrderCard, OrderLoading } from "./order-card"
import {
  refundState,
  type Refund,
  type RefundDesk,
  type RefundState,
} from "./refunds"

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

type SupportDeskProps = {
  refundsFor: (client: LineaUser, personId: string) => RefundDesk
}

/**
 * CopilotKit does not know about your users and keeps its messages. A new `key` starts the chat, and what this page
 * remembers about it, again when the user signs out or someone else signs in.
 */
export function SupportDesk({ refundsFor }: Readonly<SupportDeskProps>) {
  const client = useLineaUser()
  const [chat, setChat] = useState(0)
  useEffect(
    () => client.session.onUserChange(() => setChat((count) => count + 1)),
    [client]
  )
  return <Desk key={chat} refundsFor={refundsFor} />
}

function Desk({ refundsFor }: Readonly<SupportDeskProps>) {
  const client = useLineaUser()
  const person = usePerson()
  const [desk] = useState(() => refundsFor(client, person.id))
  const [refunds, setRefunds] = useState<Refunds>(() =>
    Object.fromEntries(
      desk.earlier().map((refund) => [refund.orderNumber, refund])
    )
  )
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set())
  const onError = useSignInAgain()
  const { requests, error, connection } = useApprovalRequests()
  useEffect(() => onError(error), [error, onError])
  // A stand-in for this demo only: in your app, point `runtimeUrl` at your Copilot runtime instead.
  const [agents] = useState(() => ({
    default: new OrderAgent({
      refunds: desk,
      onRefund: (refund) =>
        setRefunds((current) => ({ ...current, [refund.orderNumber]: refund })),
      onFailure: (orderNumber, cause) => {
        setRefunds((current) => ({ ...current, [orderNumber]: undefined }))
        onError(cause)
      },
    }),
  }))

  function decisionOn(refund: Refund) {
    return requests.find(({ id }) => id === refund.approvalRequestId)?.decision
  }
  function refundOf(orderNumber: string): Refund | "asked" | undefined {
    const refund = refunds[orderNumber]
    if (!refund || refund === "asked") return refund
    return decisionOn(refund)?.outcome === "rejected" ||
      refused.has(refund.executionId)
      ? undefined
      : refund
  }

  const onRefused = useCallback(
    (executionId: string) =>
      setRefused((current) => new Set(current).add(executionId)),
    []
  )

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
          {connection === "reconnecting" || connection === "error" ? (
            <p role="alert">Linea does not answer. Trying again.</p>
          ) : null}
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
                      waitingLabel={desk.waitingLabel}
                      onRefused={onRefused}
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
  waitingLabel,
  onRefused,
}: Readonly<{
  refund: Refund
  isDecided: boolean
  waitingLabel: string
  onRefused: (executionId: string) => void
}>) {
  const { execution, error } = useExecution(refund.executionId)
  const state = refundState(execution, error, isDecided)
  useEffect(() => {
    if (state === "refused") onRefused(refund.executionId)
  }, [state, refund.executionId, onRefused])
  const label = {
    waiting: waitingLabel,
    working: "Working",
    refunded: `${money(refund.pounds)} refunded`,
    refused: "Not refunded",
    unavailable: "Status unavailable",
  }[state]
  return <em data-tone={tones[state]}>{label}</em>
}

const tones: Partial<Record<RefundState, string>> = {
  refunded: "positive",
  refused: "negative",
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
