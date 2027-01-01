import { useState } from "react"
import type { Order } from "./demo-data"
import "./order-card.css"

export function OrderLoading() {
  return (
    <div className="order order-loading" role="status">
      Looking up the order
    </div>
  )
}

type OrderCardProps = {
  order: Order
  isRefunding: boolean
  onRefund: (pounds: number) => void
}

/** The agent's answer, drawn as something the person can act on. */
export function OrderCard({
  order,
  isRefunding,
  onRefund,
}: Readonly<OrderCardProps>) {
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
        <h2>Order {order.number}</h2>
        <span>{order.customer}</span>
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
              <span>{line.name}</span>
              <span>£{line.pounds}.00</span>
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
        {isRefunding ? "Refund requested" : `Refund £${pounds}.00`}
      </button>
    </section>
  )
}
