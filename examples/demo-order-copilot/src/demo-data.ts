import { DemoApi, money, wait } from "linea-demo-kit"
import { z } from "zod"
import type { Refund, RefundDesk } from "./refunds"

const art = z.enum(["vase", "shade", "gift", "lamp", "bulb"])

/** What the agent's `show_order` tool answers with. */
export const orderSchema = z.object({
  number: z.string(),
  customer: z.string(),
  card: z.string(),
  progress: z.array(
    z.object({ label: z.string(), at: z.string(), isProblem: z.boolean() })
  ),
  lines: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      art,
      pounds: z.number(),
      isRefundable: z.boolean(),
    })
  ),
})
export type Order = z.infer<typeof orderSchema>

const step = (label: string, at: string, isProblem = false) => ({
  label,
  at,
  isProblem,
})
const line = (
  id: z.infer<typeof art>,
  name: string,
  pounds: number,
  isRefundable = true
) => ({ id, art: id, name, pounds, isRefundable })

export const orders: Order[] = [
  {
    number: "4821",
    customer: "Maya Chen",
    card: "Visa ending 4242",
    progress: [
      step("Ordered", "2 Dec"),
      step("Shipped", "4 Dec"),
      step("Delivered", "6 Dec"),
      step("Damaged", "7 Dec", true),
    ],
    lines: [
      line("vase", "Stoneware vase", 124),
      line("shade", "Linen lamp shade", 60),
      line("gift", "Gift wrap", 4, false),
    ],
  },
  {
    number: "4790",
    customer: "Tom Reyes",
    card: "Mastercard ending 0921",
    progress: [
      step("Ordered", "28 Nov"),
      step("Shipped", "30 Nov"),
      step("Delivered", "3 Dec"),
    ],
    lines: [
      line("lamp", "Brass arc lamp", 95),
      line("bulb", "Warm bulb, pack of 3", 12),
    ],
  },
]

export const api = new DemoApi()

/** Starts the refund run, which asks for approval before money moves. */
function startRefund(order: Order, pounds: number): Refund {
  const executionId = api.startRun(null)
  const { id, settled } = api.requestApproval(
    executionId,
    {
      title: `Refund ${money(pounds)} to ${order.customer}`,
      details: { Order: order.number, Card: order.card },
    },
    { expiresInMinutes: 15 }
  )
  void settled.then(async (request) => {
    await wait(3_000)
    if (request.decision?.outcome === "approved") api.succeed(executionId)
    else {
      api.fail(executionId, {
        code: "approval_rejected",
        message: "An approval was rejected and the run stopped",
      })
    }
  })
  return {
    orderNumber: order.number,
    pounds,
    executionId,
    approvalRequestId: id,
  }
}

/** Refunds on the demo API, decided in the chat. */
export const demoRefunds: RefundDesk = {
  notice: "This needs your approval before the money moves.",
  waitingLabel: "Needs approval",
  earlier: () => [],
  forget: () => undefined,
  start: (order, pounds) => Promise.resolve(startRefund(order, pounds)),
}
