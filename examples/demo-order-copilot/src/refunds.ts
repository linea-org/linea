import {
  LineaUserApiError,
  type Execution,
  type LineaUser,
} from "@linealabs/sdk/user"
import { money, type LiveConfig } from "linea-demo-kit"
import { z } from "zod"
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
  /** Drops one whose run this Linea does not have. */
  forget: (refund: Refund) => void
}

export type RefundState =
  | "checking"
  | "waiting"
  | "working"
  | "refunded"
  | "refused"
  | "unavailable"
  | "missing"

/** A refund that the team refuses ends well too, as a run: its output says what they answered. */
export function refundState(
  execution: Execution | undefined,
  error: unknown
): RefundState {
  switch (execution?.status) {
    case "succeeded": {
      const { output } = execution
      const isRefused =
        typeof output === "object" &&
        output !== null &&
        "output" in output &&
        output.output === false
      return isRefused ? "refused" : "refunded"
    }
    case "failed":
    case "cancelled":
      return "refused"
  }
  if (error instanceof LineaUserApiError && error.status === 404) {
    return "missing"
  }
  if (error !== undefined) return "unavailable"
  if (!execution) return "checking"
  return execution.status === "paused" ? "waiting" : "working"
}

const savedRefunds = z.array(
  z.object({
    orderNumber: z.string(),
    pounds: z.number(),
    executionId: z.uuid(),
  })
)

/** What this browser remembers, and nothing when that cannot be read. */
function readRefunds(key: string): Refund[] {
  try {
    return savedRefunds.parse(JSON.parse(localStorage.getItem(key) ?? "[]"))
  } catch {
    return []
  }
}

/**
 * Starts a real Workflow run as the signed-in person. Linea lets them decide only an action in a connected account,
 * so this approval goes to the team, in the Linea dashboard.
 * The orders are made up. With real ones, the server behind the Workflow looks up the amount instead of trusting this page.
 */
export const liveRefunds =
  (config: LiveConfig) =>
  (client: LineaUser, personId: string): RefundDesk => {
    const workflowId = config.workflowIds.refund
    // The end-user API lists no runs, so the page remembers its own, for this person and this Workflow only.
    const key = `linea-demo-refunds/${workflowId}/${personId}`
    const earlier = () => readRefunds(key)
    const save = (refunds: Refund[]) =>
      localStorage.setItem(key, JSON.stringify(refunds))
    return {
      notice: "Your team has to approve this. I have asked them.",
      waitingLabel: "With your team",
      earlier,
      forget: ({ executionId }) =>
        save(earlier().filter((saved) => saved.executionId !== executionId)),
      async start(order, pounds) {
        const { id } = await client.executions.start({
          workflowId,
          input: {
            order: order.number,
            customer: order.customer,
            amount: money(pounds),
          },
        })
        const refund = { orderNumber: order.number, pounds, executionId: id }
        const others = earlier().filter(
          ({ orderNumber }) => orderNumber !== order.number
        )
        save([...others, refund])
        return refund
      },
    }
  }
