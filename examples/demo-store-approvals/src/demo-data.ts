import type { ApprovalRequest } from "@linealabs/sdk-react"
import { DemoApi, minutesAgo, people, wait } from "linea-demo-kit"

type Display = ApprovalRequest["display"]

const waiting: {
  display: Display
  minutes: number
  expiresInMinutes: number
}[] = [
  {
    minutes: 64,
    expiresInMinutes: 25,
    display: {
      title: "Refund £186.00 to Amara Okafor",
      description:
        "The walnut side table arrived with a split leg. Photos match the damage described, and the courier has accepted the claim.",
      details: {
        Agent: "Customer care",
        Order: "HG-20418",
        Amount: "£186.00",
        "Refund to": "Visa ending 0921",
        "Customer since": "2023, 7 orders",
      },
    },
  },
  {
    minutes: 41,
    expiresInMinutes: 190,
    display: {
      title: "Reorder 120 linen cushion covers",
      description:
        "Stock runs out in about 9 days at the current rate, and this supplier needs 7 days to deliver.",
      details: {
        Agent: "Stock",
        Supplier: "Oakline Textiles",
        Quantity: "120",
        "Unit price": "£8.40",
        Total: "£1,008.00",
      },
    },
  },
  {
    minutes: 27,
    expiresInMinutes: 400,
    display: {
      title: "Cut the Brass Arc lamp to £79",
      description:
        "Two competitors dropped to £82 this week. At £79 the lamp keeps a 31% margin.",
      details: {
        Agent: "Pricing",
        Product: "Brass Arc floor lamp",
        "Current price": "£95.00",
        "New price": "£79.00",
      },
    },
  },
  {
    minutes: 12,
    expiresInMinutes: 75,
    display: {
      title: "Email 2,340 customers about the spring sale",
      description:
        "Goes to everyone who bought in the last 12 months and still accepts marketing email.",
      details: {
        Agent: "Marketing",
        Subject: "Spring sale: 20% off until Sunday",
        Recipients: "2,340",
        "Send at": "Today, 18:00",
      },
    },
  },
]

const arriving: Display[] = [
  {
    title: "Raise the daily ad budget to £60",
    description:
      "Cushion ads return £5.10 for each £1 spent and have hit their limit by noon three days in a row.",
    details: {
      Agent: "Marketing",
      Campaign: "Cushions, search",
      "Current budget": "£40.00 a day",
      "New budget": "£60.00 a day",
    },
  },
  {
    title: "Send Theo Brandt a replacement vase",
    description: "The parcel has not moved for 11 days.",
    details: {
      Agent: "Customer care",
      Order: "HG-20377",
      Item: "Ribbed stoneware vase",
      Cost: "£34.00",
    },
  },
]

export const api = new DemoApi()

async function ask(
  display: Display,
  options?: { requestedAt: string; expiresInMinutes: number },
  personId?: string
): Promise<void> {
  const executionId = api.startRun(null, options?.requestedAt, personId)
  const request = await api.requestApproval(executionId, display, options)
    .settled
  await wait(2_500)
  if (request.decision?.outcome === "approved") api.succeed(executionId)
  else {
    api.fail(
      executionId,
      request.decision?.reason === "timeout"
        ? {
            code: "approval_timed_out",
            message: "Nobody decided an approval in time and the run stopped",
          }
        : {
            code: "approval_rejected",
            message: "An approval was rejected and the run stopped",
          }
    )
  }
}

const waitingForSam: Display = {
  title: "Pay Oakline Textiles £1,008.00",
  description: "The invoice matches the order and the delivery note.",
  details: {
    Agent: "Accounts",
    Invoice: "OT-5512",
    Amount: "£1,008.00",
    Due: "In 3 days",
  },
}

let arrivals = 0

/** Another agent asks for something while the page is open. */
export function addRequest(): void {
  const display = arriving[arrivals % arriving.length]
  arrivals += 1
  if (display) void ask(display)
}

/** Ends the request that has waited longest, as the API or an agent would. */
export function endFirst(how: "expire" | "approve" | "cancel"): void {
  const id = api.firstWaiting()
  if (!id) return
  if (how === "cancel") api.cancel(id)
  else api.timeOut(id, how === "approve" ? "approved" : "rejected")
}

function seed(): void {
  for (const { display, minutes, expiresInMinutes } of waiting) {
    void ask(display, { requestedAt: minutesAgo(minutes), expiresInMinutes })
  }
  void ask(
    waitingForSam,
    { requestedAt: minutesAgo(18), expiresInMinutes: 240 },
    people[1].id
  )
  setTimeout(addRequest, 8_000)
}

seed()
