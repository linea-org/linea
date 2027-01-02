import { money } from "linea-demo-kit"
import { useEffect, useState, type ReactNode } from "react"
import type { Order } from "../shop/orders.ts"
import { OrderItems } from "./order-items.tsx"
import "./theme.css"

const refreshMs = 1_500

/** The shop's orders, read again and again so that a refund shows. */
function useOrders() {
  const [orders, setOrders] = useState<[number: string, order: Order][]>([])
  useEffect(() => {
    const read = async () => {
      // The next read says more when this one fails.
      const response = await fetch("/demo/orders").catch(() => undefined)
      if (!response?.ok) return
      setOrders(
        Object.entries((await response.json()) as Record<string, Order>)
      )
    }
    void read()
    const timer = setInterval(() => void read(), refreshMs)
    return () => clearInterval(timer)
  }, [])
  return orders
}

function OrderRow({
  number,
  order,
}: Readonly<{ number: string; order: Order }>) {
  const refunded = order.refunds.reduce((sum, { amount }) => sum + amount, 0)
  return (
    <li>
      <h3>
        {number} <span>{order.customer}</span>
      </h3>
      <OrderItems items={order.items.join(", ")} />
      <p>{order.status}</p>
      <p>
        <b>{money(order.total)}</b>
        {refunded > 0 ? <em>{money(refunded)} refunded</em> : null}
      </p>
    </li>
  )
}

type ShopPageProps = { title: string; person: string; children: ReactNode }

/** Juniper's own page around what Linea draws: its header, and its orders at the side. */
export function ShopPage({ title, person, children }: Readonly<ShopPageProps>) {
  const orders = useOrders()
  return (
    <div className="shop">
      <header>
        <h1>
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M17 30C15 20 15 12 21 2M17 20C12 18 8 14 7 8M18 13c4 0 7-2 9-6" />
            <circle cx="8" cy="21" r="4.5" />
            <circle cx="24" cy="19" r="4.5" />
            <circle cx="11" cy="7" r="3.5" />
          </svg>
          Juniper
        </h1>
        <p>{title}</p>
        <p>{person}</p>
      </header>
      <main>{children}</main>
      <aside aria-labelledby="orders-heading">
        <h2 id="orders-heading">Orders</h2>
        <ul>
          {orders.map(([number, order]) => (
            <OrderRow key={number} number={number} order={order} />
          ))}
        </ul>
      </aside>
    </div>
  )
}
