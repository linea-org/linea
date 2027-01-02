import { defineAgent, tool } from "#proposed/agent"
import { z } from "zod"
import { findOrder, refundOrder } from "../shop/orders.ts"

export default defineAgent({
  name: "support",
  model: "scripted",
  instructions: `
    You help the staff of Juniper, a homeware shop.
    Look up an order before you talk about it.
    End every reply with "Anything else?"
  `,
  tools: {
    findOrder: tool({
      description: "Look up an order by its number",
      input: z.object({ order: z.string() }),
      readOnly: true,
      run: ({ order }) => findOrder(order),
    }),
    refund: tool({
      description: "Send money back to the customer's card",
      input: z.object({
        order: z.string(),
        amount: z.number().positive().multipleOf(0.01),
      }),
      approver: "team",
      question: ({ order, amount }) =>
        `Refund £${amount.toFixed(2)} for order ${order}?`,
      run: ({ order, amount }, { callId }) =>
        refundOrder(order, amount, callId),
    }),
  },
})
