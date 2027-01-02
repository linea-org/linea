// The example Workflows that setup.mjs saves.
const node = (id, type, config = {}) => ({ id, type, config })
const edge = (from, to, condition) => ({
  from,
  to,
  ...(condition && { condition }),
})

/** Asks the team, then ends with their answer. A real one would pay the refund after it. */
const refund = {
  name: "Demo: refund an order",
  slug: "demo-refund",
  graph: {
    version: 1,
    trigger: { type: "api" },
    entryNodeId: "start",
    nodes: [
      node("start", "start"),
      node("ask", "approval", {
        message:
          "Refund {{input.amount}} to {{input.customer}} on order {{input.order}}",
        timeoutMinutes: "60",
        timeoutAction: "auto_reject",
      }),
      node("answer", "transform", { expression: "approved" }),
      node("end", "end"),
    ],
    edges: [edge("start", "ask"), edge("ask", "answer"), edge("answer", "end")],
  },
}

// What the travel assistant knows. The booking is the one demo-travel-chat shows for every live trip.
const travelFacts = `The traveller's booking: one traveller, a long weekend in Lisbon.
Out: Thursday 09:40 from London Heathrow, lands in Lisbon at 12:25. If an earlier answer says the flight was moved, it is Friday 11:15, landing at 14:00.
Stay: Casa do Terraço, breakfast included, from 07:30 to 10:30.
Back: Monday 18:30 from Lisbon, lands at London Heathrow at 21:15.
Luggage: one cabin bag up to 8 kg and one checked bag up to 23 kg. A second checked bag costs £45 each way.`
const travelRules =
  "You answer travellers of Fernway, a made-up travel company, in a software demo. Write at most three short sentences of plain text, with no Markdown."

/**
 * A flight change waits for the team; everything else is answered at once. With a model, it writes the answers from the
 * facts above and Linea saves them as messages. Without one, the run ends with a fixed answer, as only a model step can
 * write a message.
 */
function travel(model) {
  const answer = (id, { fixed, task, result = {} }) => {
    const end = node(`${id}-result`, "variables", {
      operation: "set",
      entries: model ? result : { ...result, reply: fixed },
    })
    const first = model
      ? node(id, "ai", {
          model,
          // In a Conversation the step answers the traveller's message, and this is not used.
          prompt: "Answer the traveller.",
          systemPrompt: `${travelRules}\n${task}`,
          maxTokens: 1000,
        })
      : end
    const finish = node(`${id}-end`, "end")
    return {
      first: first.id,
      nodes: [...(model ? [first, end] : [end]), finish],
      edges: [
        ...(model ? [edge(first.id, end.id)] : []),
        edge(end.id, finish.id),
      ],
    }
  }
  const moved = answer("moved", {
    fixed:
      "The travel team approved it. You now fly on Friday at 11:15 and land in Lisbon at 14:00.",
    task: "The travel team has just approved the flight change. Tell the traveller that they now fly on Friday at 11:15 and land in Lisbon at 14:00. Add nothing else.",
    result: { moved: true },
  })
  const kept = answer("kept", {
    fixed:
      "The travel team did not approve the change. Your booking stays as it was.",
    task: "The travel team did not approve the flight change, and gave no reason. Tell the traveller that their booking stays as it was. Name no day or time, and add nothing else.",
  })
  const other = answer("other", {
    fixed:
      "Your fare includes one cabin bag up to 8 kg and one checked bag up to 23 kg. To change your flight, send: Move my flight to Friday. I cannot book anything else.",
    task: `Answer only from these facts. When they do not hold the answer, say that you do not know. Never invent a price, a time, a booking or a place.
You cannot book, arrange, change or cancel anything, and you must not say that you did or will, or that someone else can. There is no transfer, upgrade or customer service to send the traveller to, so never mention one: say only that you cannot help with that here. To change the flight, the traveller sends exactly: Move my flight to Friday
${travelFacts}`,
  })
  return {
    name: "Demo: answer a traveller",
    slug: "demo-travel",
    graph: {
      version: 1,
      trigger: { type: "api" },
      entryNodeId: "start",
      nodes: [
        node("start", "start"),
        node("topic", "branch", {
          cases: { flight: { prompt: "Move my flight to Friday" } },
          defaultBranch: "other",
        }),
        node("ask", "approval", {
          message:
            "Move the outbound flight to Lisbon to Fri 11:15, for £42.00 more",
          timeoutMinutes: "60",
          timeoutAction: "auto_reject",
        }),
        node("answer", "transform", { expression: "approved" }),
        node("decision", "branch", {
          cases: { approved: { output: true } },
          defaultBranch: "refused",
        }),
        ...moved.nodes,
        ...kept.nodes,
        ...other.nodes,
      ],
      edges: [
        edge("start", "topic"),
        edge("topic", "ask", "flight"),
        edge("topic", other.first, "other"),
        edge("ask", "answer"),
        edge("answer", "decision"),
        edge("decision", moved.first, "approved"),
        edge("decision", kept.first, "refused"),
        ...moved.edges,
        ...kept.edges,
        ...other.edges,
      ],
    },
  }
}

/** Opens the issue once the reviewer approves it. Linea asks for that itself, as it writes to a connected account. */
const reportStock = {
  name: "Demo: report a stock discrepancy",
  slug: "demo-stock-report",
  graph: {
    version: 1,
    trigger: { type: "api" },
    entryNodeId: "start",
    nodes: [
      node("start", "start"),
      node("report", "connector", {
        operation: "github.issues.create",
        handleUnknownResult: true,
      }),
      node("done", "end"),
      node("unknown", "end"),
    ],
    edges: [
      edge("start", "report"),
      edge("report", "done", "done"),
      edge("report", "unknown", "unknown"),
    ],
  },
}

export const workflows = (model, stock) => ({
  refund,
  travel: travel(model),
  ...(stock && { stock: reportStock }),
})
