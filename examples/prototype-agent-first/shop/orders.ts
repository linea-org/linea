// The shop's own code and data, as the developer already has them. Nothing here knows about Linea.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as wait } from "node:timers/promises"

export type Order = {
  customer: string
  items: string[]
  status: string
  total: number
  refunds: { id: string; amount: number }[]
}

const seed: Record<string, Order> = {
  "4821": {
    customer: "Maya Chen",
    items: ["Stoneware vase", "Linen lamp shade"],
    status: "Delivered 6 Dec, vase damaged",
    total: 184,
    refunds: [],
  },
  "4790": {
    customer: "Tom Reyes",
    items: ["Brass arc lamp", "Warm bulb, pack of 3"],
    status: "Delivered 3 Dec",
    total: 107,
    refunds: [],
  },
  "4835": {
    customer: "Ines Alvarez",
    items: ["Wool throw"],
    status: "Packed, not sent yet",
    total: 68,
    refunds: [],
  },
}

const directory = join(process.cwd(), "dist")
const file = join(directory, "orders.json")

export function readOrders(): Record<string, Order> {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Record<string, Order>
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT")
      return structuredClone(seed)
    throw cause
  }
}

function writeOrders(orders: Record<string, Order>): void {
  mkdirSync(directory, { recursive: true })
  writeFileSync(`${file}.new`, JSON.stringify(orders, null, 2))
  renameSync(`${file}.new`, file)
}

export function resetOrders(): void {
  writeOrders(seed)
}

function refundedOf(order: Order): number {
  const pence = order.refunds.reduce(
    (sum, { amount }) => sum + Math.round(amount * 100),
    0
  )
  return pence / 100
}

export function findOrder(number: string) {
  const order = readOrders()[number]
  if (!order) return { error: `There is no order ${number}.` }
  const { customer, items, status, total } = order
  return {
    order: number,
    customer,
    items: items.join(", "),
    status,
    total,
    refunded: refundedOf(order),
  }
}

export async function refundOrder(number: string, amount: number, id: string) {
  // As long as a payment provider might take.
  await wait(900)
  const orders = readOrders()
  const order = orders[number]
  if (!order) return { error: `There is no order ${number}.` }
  // Like a payment provider: the same id never pays twice.
  if (!order.refunds.some((refund) => refund.id === id)) {
    const left = Math.round((order.total - refundedOf(order)) * 100) / 100
    if (amount > left) {
      return { error: `Only £${left} of order ${number} is left to refund.` }
    }
    order.refunds.push({ id, amount })
    writeOrders(orders)
  }
  return { order: number, amount, refunded: refundedOf(order) }
}

export function cancelOrder(number: string) {
  const orders = readOrders()
  const order = orders[number]
  if (!order) throw new Error(`There is no order ${number}.`)
  if (order.status.startsWith("Delivered")) {
    throw new Error(`Order ${number} has already been delivered.`)
  }
  order.status = "Cancelled"
  writeOrders(orders)
  return { order: number, status: order.status }
}
