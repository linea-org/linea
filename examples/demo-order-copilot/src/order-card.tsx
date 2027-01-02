import { money, ProductArt } from "linea-demo-kit"
import { useState } from "react"
import { useExecution } from "@linealabs/sdk-react"
import type { Order } from "./demo-data"
import type { Refund } from "./refunds"
import "./order-card.css"

export function OrderLoading() {
  return <output className="order order-loading">Looking up the order</output>
}

type OrderCardProps = {
  order: Order
  /** What was asked for this order, unless it was turned down. */
  refund: Refund | "asked" | undefined
  onRefund: (pounds: number) => void
}

/** The button follows the run, so it says what came of the request. */
function RefundText({ refund }: Readonly<{ refund: Refund }>) {
  const { execution } = useExecution(refund.executionId)
  return execution?.status === "succeeded"
    ? `${money(refund.pounds)} refunded`
    : "Refund requested"
}

/** The agent's answer, drawn as something the person can act on. */
export function OrderCard({
  order,
  refund,
  onRefund,
}: Readonly<OrderCardProps>) {
  const isRefunding = refund !== undefined
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set())
  const chosen = order.lines.filter(
    ({ id, isRefundable }) => isRefundable && !left.has(id)
  )
  const pounds = chosen.reduce((sum, line) => sum + line.pounds, 0)

  function toggle(id: string) {
    const next = new Set(left)
    if (!next.delete(id)) next.add(id)
    setLeft(next)
  }

  return (
    <section className="order" aria-label={`Order ${order.number}`}>
      <header>
        <h2>
          Order <b>{order.number}</b>
        </h2>
        <p>
          <b>{order.customer}</b>
          <span>{order.card}</span>
        </p>
      </header>
      <ol>
        {order.progress.map(({ label, at, isProblem }) => (
          <li key={label} data-problem={isProblem}>
            <b>{label}</b>
            <span>{at}</span>
          </li>
        ))}
      </ol>
      <ul>
        {order.lines.map((line) => (
          <li key={line.id}>
            <label>
              <input
                type="checkbox"
                disabled={!line.isRefundable || isRefunding}
                checked={chosen.includes(line)}
                onChange={() => toggle(line.id)}
              />
              <ProductArt name={line.art} />
              <span>
                {line.name}
                {line.isRefundable ? null : <small>Not refundable</small>}
              </span>
              <span>{money(line.pounds)}</span>
            </label>
          </li>
        ))}
      </ul>
      <button
        type="button"
        aria-disabled={pounds === 0 || isRefunding}
        onClick={() => {
          if (pounds > 0 && !isRefunding) onRefund(pounds)
        }}
      >
        {refund === undefined ? `Refund ${money(pounds)}` : null}
        {refund === "asked" ? "Refund requested" : null}
        {typeof refund === "object" ? <RefundText refund={refund} /> : null}
      </button>
    </section>
  )
}
