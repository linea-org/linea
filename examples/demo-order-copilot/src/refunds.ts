import type { Execution, LineaUser } from "@linealabs/sdk/user"
import { money, type LiveConfig } from "linea-demo-kit"
import type { Order } from "./demo-data"

export type Refund = {
  orderNumber: string
  pounds: number
  executionId: string
  /** Only when the signed-in person decides it, in the chat. */
  approvalRequestId?: string
}

/** What starts a refund run, and who decides it: the demo API, or a real Linea. */
export type RefundDesk = {
  /** What the agent says before it starts one. */
  notice: string
  waitingLabel: string
  start: (order: Order, pounds: number) => Promise<Refund>
  /** The refunds this person asked for before a reload. */
  earlier: () => Refund[]
}

export type RefundState =
  "waiting" | "working" | "refunded" | "refused" | "unavailable"

/** A refund that the team refuses ends well too, as a run: its output says what they answered. */
export function refundState(
  execution: Execution | undefined,
  error: unknown,
  isDecided: boolean
): RefundState {
  if (execution?.status === "succeeded") {
    const { output } = execution
    const isRefused =
      typeof output === "object" &&
      output !== null &&
      "output" in output &&
      output.output === false
    return isRefused ? "refused" : "refunded"
  }
  if (execution?.status === "failed" || execution?.status === "cancelled") {
    return "refused"
  }
  if (error !== undefined) return "unavailable"
  return execution?.status === "running" || isDecided ? "working" : "waiting"
}

/**
 * Starts a real Workflow run as the signed-in person. Linea lets them decide only an action in a connected account,
 * so this approval goes to the team, in the Linea dashboard.
 * The orders are made up. With real ones, the server behind the Workflow looks up the amount instead of trusting this page.
 */
export const liveRefunds =
  (config: LiveConfig) =>
  (client: LineaUser, personId: string): RefundDesk => {
    // The end-user API lists no runs, so the page remembers its own, for this person only.
    const key = `linea-demo-refunds/${personId}`
    const earlier = () =>
      JSON.parse(localStorage.getItem(key) ?? "[]") as Refund[]
    return {
      notice: "Your team has to approve this. I have asked them.",
      waitingLabel: "With your team",
      earlier,
      async start(order, pounds) {
        const { id } = await client.executions.start({
          workflowId: config.workflowIds.refund,
          input: {
            order: order.number,
            customer: order.customer,
            amount: money(pounds),
          },
        })
        const refund = { orderNumber: order.number, pounds, executionId: id }
        localStorage.setItem(
          key,
          JSON.stringify([
            ...earlier().filter(
              ({ orderNumber }) => orderNumber !== order.number
            ),
            refund,
          ])
        )
        return refund
      },
    }
  }
