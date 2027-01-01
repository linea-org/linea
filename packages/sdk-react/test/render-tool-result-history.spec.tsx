import {
  CopilotChatMessageView,
  CopilotKitProvider,
  EventType,
  HttpAgent,
  useAgent,
  type Message,
} from "@copilotkit/react-core/v2"
import { act, render, screen } from "@testing-library/react"
import type { LineaUser } from "@linealabs/sdk/user"
import { expect, it } from "vitest"
import { z } from "zod"
import { useRenderToolResult } from "../src/copilotkit.js"
import { LineaUserProvider } from "../src/index.js"
import { authenticatedClient } from "./authenticated-client.js"
import { otherSubjectId, signInAs } from "./sign-in-as.js"

// The real CopilotKit, as what it keeps is the point here. The test sends the events of a run.
function createAgent() {
  const encoder = new TextEncoder()
  // One for each run.
  const writers: WritableStreamDefaultWriter<Uint8Array>[] = []
  const agent = new HttpAgent({
    url: "https://agent.example",
    fetch: () => {
      const events = new TransformStream<Uint8Array, Uint8Array>()
      writers.push(events.writable.getWriter())
      return Promise.resolve(
        new Response(events.readable, {
          headers: { "content-type": "text/event-stream" },
        })
      )
    },
  })
  return {
    agent,
    send: (event: object, run = 0) =>
      void writers[run]?.write(
        encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
      ),
    close: () => void writers[0]?.close(),
  }
}

const settle = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 40)))

function toolCall(id: string, number: string): Message[] {
  return [
    {
      id: `message-${id}`,
      role: "assistant",
      toolCalls: [
        {
          id,
          type: "function",
          function: { name: "show_order", arguments: "{}" },
        },
      ],
    },
    {
      id: `result-${id}`,
      role: "tool",
      toolCallId: id,
      content: JSON.stringify({ number }),
    },
  ]
}

function OrderTool() {
  useRenderToolResult({
    name: "show_order",
    result: z.object({ number: z.string() }),
    render: ({ result }) => <p>{`Order ${result?.number}`}</p>,
  })
  return null
}

function Chat({ hidden }: Readonly<{ hidden: number }>) {
  const { agent } = useAgent()
  return <CopilotChatMessageView messages={agent.messages.slice(hidden)} />
}

/** A chat that draws its messages from the `hidden`th, as a long or closed one does. */
function open(client: LineaUser, agent: HttpAgent) {
  const agents = { default: agent }
  const page = (hidden: number | undefined, hasTool = true) => (
    <CopilotKitProvider agents__unsafe_dev_only={agents}>
      <LineaUserProvider client={client}>
        {hasTool ? <OrderTool /> : null}
        {hidden === undefined ? null : <Chat hidden={hidden} />}
      </LineaUserProvider>
    </CopilotKitProvider>
  )
  const { rerender } = render(page(undefined))
  return async (hidden: number | undefined, hasTool?: boolean) => {
    await act(async () => rerender(page(hidden, hasTool)))
  }
}

it.each([
  { how: "the chat was closed", before: undefined },
  { how: "the row was not drawn yet", before: 2 },
])("hides an earlier result when $how", async ({ before }) => {
  const client = await authenticatedClient()
  const { agent } = createAgent()
  const show = open(client, agent)
  agent.setMessages([...toolCall("a", "4821"), ...toolCall("b", "4790")])
  await show(before)
  expect(screen.queryByText("Order 4821")).toBeNull()
  await act(() => signInAs(client, otherSubjectId))
  await show(0)
  expect(screen.queryByText(/^Order/)).toBeNull()

  agent.addMessages(toolCall("c", "5000"))
  await show(0)
  expect(screen.getByText("Order 5000")).toBeTruthy()
  expect(screen.queryByText(/^Order 4/)).toBeNull()
})

it("hides an earlier result when the app removed the tool before the change", async () => {
  const client = await authenticatedClient()
  const { agent } = createAgent()
  const show = open(client, agent)
  agent.setMessages(toolCall("a", "4821"))
  await show(undefined, false)
  await act(() => signInAs(client, otherSubjectId))
  await show(0)
  expect(screen.queryByText(/^Order/)).toBeNull()
})

it("hides what the previous user's run still adds after the change", async () => {
  const client = await authenticatedClient()
  const { agent, send, close } = createAgent()
  const show = open(client, agent)
  void agent.runAgent()
  await settle()
  send({ type: EventType.RUN_STARTED, threadId: "thread", runId: "run" })
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
  expect(agent.isRunning).toBe(true)
  await act(() => signInAs(client, otherSubjectId))
  await act(async () => {
    send({
      type: EventType.TOOL_CALL_START,
      toolCallId: "late",
      toolCallName: "show_order",
    })
    send({ type: EventType.TOOL_CALL_ARGS, toolCallId: "late", delta: "{}" })
    send({ type: EventType.TOOL_CALL_END, toolCallId: "late" })
    send({
      type: EventType.TOOL_CALL_RESULT,
      toolCallId: "late",
      messageId: "late-result",
      role: "tool",
      content: '{"number":"4821"}',
    })
    send({
      type: EventType.RUN_FINISHED,
      threadId: "thread",
      runId: "run",
    })
    close()
    await new Promise((resolve) => setTimeout(resolve, 50))
  })
  expect(JSON.stringify(agent.messages)).toContain("4821")
  await show(0)
  expect(screen.queryByText(/^Order/)).toBeNull()
  agent.addMessages(toolCall("c", "5000"))
  await show(0)
  expect(screen.getByText("Order 5000")).toBeTruthy()
})

it("hides what an earlier user's run adds while the next user has a run too", async () => {
  const client = await authenticatedClient()
  const { agent, send } = createAgent()
  const show = open(client, agent)
  const start = async (run: number) => {
    void agent.runAgent()
    await settle()
    send({ type: EventType.RUN_STARTED, threadId: "t", runId: `${run}` }, run)
    await settle()
  }
  await start(0)
  await act(() => signInAs(client, otherSubjectId))
  await start(1)
  const result = (id: string, number: string, run: number) => {
    send(
      {
        type: EventType.TOOL_CALL_START,
        toolCallId: id,
        toolCallName: "show_order",
      },
      run
    )
    send({ type: EventType.TOOL_CALL_END, toolCallId: id }, run)
    send(
      {
        type: EventType.TOOL_CALL_RESULT,
        toolCallId: id,
        messageId: `${id}-result`,
        role: "tool",
        content: JSON.stringify({ number }),
      },
      run
    )
  }
  result("theirs", "4821", 0)
  await settle()
  expect(JSON.stringify(agent.messages)).toContain("4821")
  await show(0)
  expect(screen.queryByText("Order 4821")).toBeNull()
  result("mine", "5000", 1)
  await settle()
  await show(0)
  expect(screen.queryByText("Order 4821")).toBeNull()
  expect(screen.getByText("Order 5000")).toBeTruthy()
})

it("keeps an earlier result when nobody else signed in", async () => {
  const client = await authenticatedClient()
  const { agent } = createAgent()
  const show = open(client, agent)
  agent.setMessages(toolCall("a", "4821"))
  await show(0)
  expect(screen.getByText("Order 4821")).toBeTruthy()
})
