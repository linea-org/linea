import { money } from "linea-demo-kit"
import { z } from "zod"
import { OrderItems } from "./order-items.tsx"

const orderSchema = z.object({
  order: z.string(),
  customer: z.string(),
  items: z.string(),
  status: z.string(),
  total: z.number(),
  refunded: z.number(),
})

/** What `findOrder` returned. A field this card does not know is listed at the end. */
export function OrderCard({ result }: Readonly<{ result: unknown }>) {
  const parsed = orderSchema.loose().safeParse(result)
  if (!parsed.success) return <pre>{JSON.stringify(result, null, 2)}</pre>
  const { order, customer, items, status, total, refunded, ...rest } =
    parsed.data
  return (
    <div className="order-card">
      <h3>
        Order {order} <span>{customer}</span>
      </h3>
      <p>{status}</p>
      <OrderItems items={items} />
      <dl>
        <div>
          <dt>Total</dt>
          <dd>{money(total)}</dd>
        </div>
        <div>
          <dt>Refunded</dt>
          <dd>{money(refunded)}</dd>
        </div>
        {Object.entries(rest).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{typeof value === "string" ? value : JSON.stringify(value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

const refundSchema = z.object({
  order: z.string(),
  amount: z.number(),
  refunded: z.number(),
})

/** What `refund` returned. */
export function RefundCard({ result }: Readonly<{ result: unknown }>) {
  const parsed = refundSchema.safeParse(result)
  if (!parsed.success) return <pre>{JSON.stringify(result, null, 2)}</pre>
  const { order, amount, refunded } = parsed.data
  return (
    <div className="order-card">
      <h3>{money(amount)} refunded</h3>
      <dl>
        <div>
          <dt>Order</dt>
          <dd>{order}</dd>
        </div>
        <div>
          <dt>Refunded in all</dt>
          <dd>{money(refunded)}</dd>
        </div>
      </dl>
    </div>
  )
}
