import { money, ProductArt } from "linea-demo-kit"
import { useState } from "react"
import type { Order } from "./demo-data"
import "./order-card.css"

export function OrderLoading() {
  return <output className="order order-loading">Looking up the order</output>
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
        {isRefunding ? "Refund requested" : `Refund ${money(pounds)}`}
      </button>
    </section>
  )
}
