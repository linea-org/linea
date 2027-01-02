// A stand-in for a model: fixed rules, no AI. Like a model it only picks the next tool call or the reply.
import type { Step } from "../run.ts"

export type ModelTurn = {
  instructions: string
  /** Each tool with the names and types of its input, as a model would be told. */
  tools: { name: string; inputs: Record<string, string> }[]
  /** What the user has said so far, the newest last. */
  said: string[]
  steps: Step[]
}

export type ModelAnswer =
  { call: string; input: Record<string, unknown> } | { reply: string }

const moneyPattern = /£\s?(\d[\d,]*(?:\.\d+)?)/
const help =
  'I am a scripted stand-in, not a real model, so I only know how to look up, refund or cancel an order. Try "Where is order 4821?" or "Refund order 4821".'

const orderPattern = /\b\d{3,}\b/g

function withoutMoney(text: string): string {
  return text.replaceAll(new RegExp(moneyPattern, "g"), " ")
}

function orderNumbers(text: string): string[] {
  return [...new Set(withoutMoney(text).match(orderPattern))]
}

const amountWords =
  "half part some partial partially percent pound pounds quid pence gbp dollar dollars euro euros " +
  "two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen " +
  "eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred"
const amountWordPattern = new RegExp(
  String.raw`\b(${amountWords.replaceAll(" ", "|")})\b`,
  "i"
)

// "20 pounds", "twenty", "$20", "half" or two amounts: something was said about the amount that it cannot follow.
function isAmountUnclear(text: string): boolean {
  const rest = withoutMoney(text).replaceAll(orderPattern, " ")
  const amounts = text.match(new RegExp(moneyPattern, "g")) ?? []
  return (
    amounts.length > 1 ||
    /[\d%£$€]/.test(rest) ||
    (amounts.length === 0 && amountWordPattern.test(rest))
  )
}

// The only instructions it can follow: Start every reply with "..." and End every reply with "...".
function followInstructions(instructions: string, reply: string): string {
  const quoted = (verb: string) =>
    new RegExp(
      String.raw`\b${verb} every reply with ["“]([^"”]+)["”]`,
      "i"
    ).exec(instructions)?.[1]
  return [quoted("start"), reply, quoted("end")].filter(Boolean).join(" ")
}

function nameOf(toolName: string, order: string): string {
  if (toolName === "refund") return `the refund on order ${order}`
  if (/^cancel/i.test(toolName)) return `the cancellation of order ${order}`
  return `the lookup of order ${order}`
}

function describeEnd(step: Step, order: string): string {
  const result = step.result as Record<string, unknown> | undefined
  const what = nameOf(step.tool, order)
  const What = what.replace("the", "The")
  switch (step.status) {
    case "refused":
      return String(result?.error)
    case "rejected": {
      const { by, comment, hasTimedOut } = step.approval ?? {}
      if (hasTimedOut) return `Nobody answered in time, so ${what} did not run.`
      const who = by === "user" ? "You" : "The team"
      const why = comment ? ` The reason given: "${comment}".` : ""
      return `${who} rejected ${what}, so it did not run.${why}`
    }
    case "unknown":
      return `I do not know whether ${what} went through. Check the order before you try again. I will not repeat it.`
    case "failed":
      return `${What} did not work, and nothing was changed: ${String(result?.error)}`
    default:
      return step.tool === "findOrder"
        ? `Here is order ${order}.`
        : `${What} is done.`
  }
}

// Fills in what a tool asks for, whatever the developer called it. Anything else is left for the tool's schema to refuse.
function fill(
  inputs: Record<string, string>,
  order: string,
  amount?: number
): Record<string, unknown> {
  const filled: Record<string, unknown> = {}
  for (const [name, type] of Object.entries(inputs)) {
    if (/amount|total|pounds/i.test(name)) filled[name] = amount
    else if (/order|number|(?:id$)/i.test(name)) {
      filled[name] = type === "number" ? Number(order) : order
    }
  }
  return filled
}

type Intent = "find" | "refund" | "cancel"

function readIntent(text: string): Intent | undefined {
  const isRefund = /\b(refund|money back)\b/i.test(text)
  const isCancel = /\bcancel\b/i.test(text)
  const isNegated = /\b(don'?t|do not|never|stop)\b/i.test(text)
  if (isNegated || (isRefund && isCancel)) return undefined
  // "Why was my refund late?" asks about an order. It does not ask for another refund.
  const isQuestion =
    /^\W*(why|when|where|what|who|how|which|did|was|were|is|are|has|have)\b/i.test(
      text
    )
  if (isQuestion && (isRefund || isCancel)) return "find"
  if (isRefund) return "refund"
  if (isCancel) return "cancel"
  return /\border\b|#\d|^\s*\d{3,}\s*$/i.test(text) ? "find" : undefined
}

// "Refund it" means the order that was mentioned last.
function lastMentioned(said: string[]): string | undefined {
  return said.flatMap(orderNumbers).at(-1)
}

function startRefund(
  tools: ModelTurn["tools"],
  text: string,
  order: string,
  found: { total?: unknown; refunded?: unknown }
): ModelAnswer {
  const refund = tools.find(({ name }) => name === "refund")
  if (!refund) {
    return { reply: "I have no refund tool, so I cannot refund an order." }
  }
  const left = Number(found.total) - Number(found.refunded ?? 0)
  if (left <= 0) {
    return { reply: `Order ${order} has already been refunded in full.` }
  }
  const asked = moneyPattern.exec(text)?.[1]
  if (isAmountUnclear(text) || (!asked && Number.isNaN(left))) {
    return { reply: 'How much should I refund? Write it like "Refund £20".' }
  }
  const amount = asked
    ? Number(asked.replaceAll(",", ""))
    : Math.round(left * 100) / 100
  return { call: refund.name, input: fill(refund.inputs, order, amount) }
}

function startCancel(tools: ModelTurn["tools"], order: string): ModelAnswer {
  const cancel = tools.find(({ name }) => /^cancel/i.test(name))
  return cancel
    ? { call: cancel.name, input: fill(cancel.inputs, order) }
    : { reply: "I have no cancelOrder tool, so I cannot cancel an order." }
}

function startFind(tools: ModelTurn["tools"], order: string): ModelAnswer {
  const find = tools.find(({ name }) => name === "findOrder")
  return find
    ? { call: find.name, input: fill(find.inputs, order) }
    : { reply: "I have no findOrder tool, so I cannot look up an order." }
}

function next({ tools, said, steps }: ModelTurn): ModelAnswer {
  const text = said.at(-1) ?? ""
  const intent = readIntent(text)
  if (!intent) return { reply: help }
  if (orderNumbers(text).length > 1) {
    return { reply: "One order at a time, please." }
  }
  const order = lastMentioned(said)
  if (!order) return { reply: "Which order number is it?" }

  const last = steps.at(-1)
  if (!last) return startFind(tools, order)
  const isFound = last.tool === "findOrder" && last.status === "done"
  if (!isFound || intent === "find") return { reply: describeEnd(last, order) }
  return intent === "cancel"
    ? startCancel(tools, order)
    : startRefund(tools, text, order, last.result as object)
}

export function askScriptedModel(turn: ModelTurn): ModelAnswer {
  const answer = next(turn)
  return "reply" in answer
    ? { reply: followInstructions(turn.instructions, answer.reply) }
    : answer
}
