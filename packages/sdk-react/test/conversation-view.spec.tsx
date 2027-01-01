import { fireEvent, screen, waitFor } from "@testing-library/react"
import type { Execution, Message } from "@linealabs/sdk/user"
import { http, HttpResponse } from "msw"
import { describe, expect, it, vi } from "vitest"
import { ConversationView, RunStatus } from "../src/ui.js"
import { authenticatedClient } from "./authenticated-client.js"
import { conversationId, execution, executionId, message } from "./fixtures.js"
import { apiBaseUrl, server } from "./server.js"
import { anotherRequest, renderWithLinea, serveApi } from "./ui-fixtures.js"

const messagesUrl = `${apiBaseUrl}/v1/user/conversations/${conversationId}/messages`
const question: Message = {
  ...message,
  role: "user",
  content: "Publish it",
  executionId,
}
const reply: Message = {
  ...message,
  id: "20000000-0000-4000-8000-00000000000a",
  sequence: 2,
  content: "It is live",
  executionId,
  respondsToMessageId: question.id,
}
const finished: Execution = {
  ...execution,
  status: "succeeded",
  completedAt: "2026-09-18T12:05:00.000Z",
}

const box = () =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Write a message" })

describe("ConversationView", () => {
  it("holds the approval on the message box, then leaves its outcome with the message and gives the box focus", async () => {
    const api = serveApi({ messages: [question], execution })
    renderWithLinea(
      await authenticatedClient(),
      <ConversationView conversationId={conversationId} />
    )
    const approve = await screen.findByRole("button", { name: "Approve" })
    await screen.findByText("Waiting for approval")
    api.state.execution = finished
    api.state.messages = [question, reply]
    approve.focus()
    fireEvent.click(approve)
    await screen.findByText("Approved by you")
    await waitFor(() => expect(document.activeElement).toBe(box()))
    // The reply is fetched when the run ends, and takes the run line's place.
    await screen.findByText("It is live", undefined, { timeout: 4_000 })
    expect(screen.queryByText("Waiting for approval")).toBeNull()
    expect(screen.getByRole("log").textContent).toContain("Publish release")
  })

  it("counts the approvals behind the first", async () => {
    const { add } = serveApi()
    renderWithLinea(
      await authenticatedClient(),
      <ConversationView conversationId={conversationId} />
    )
    await screen.findByText("1 waiting for you")
    add(anotherRequest("Email all", "30000000-0000-4000-8000-00000000000a"))
    await screen.findByText("2 waiting for you")
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1)
  })

  it("sends on Enter, but not on Shift+Enter or while a word is being composed", async () => {
    serveApi({ requests: [], execution })
    const sent: unknown[] = []
    server.use(
      http.post(messagesUrl, async ({ request }) => {
        sent.push(await request.json())
        return HttpResponse.json(question, { status: 201 })
      })
    )
    const onSend = vi.fn()
    renderWithLinea(
      await authenticatedClient(),
      <ConversationView conversationId={conversationId} onSend={onSend} />
    )
    await screen.findByRole("log")
    fireEvent.change(box(), { target: { value: " Publish it " } })
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true })
    fireEvent.keyDown(box(), { key: "Enter", isComposing: true })
    expect(box().value).toBe(" Publish it ")
    fireEvent.keyDown(box(), { key: "Enter" })
    expect(box().value).toBe("")
    await screen.findByText("Publish it")
    expect(sent).toEqual([{ content: "Publish it" }])
    await waitFor(() => expect(onSend).toHaveBeenCalledOnce())
  })

  it("gives the text back when a message is not sent", async () => {
    serveApi({ requests: [] })
    server.use(
      http.post(messagesUrl, () =>
        HttpResponse.json(
          { error: { code: "forbidden", message: "No" } },
          { status: 403 }
        )
      )
    )
    const onError = vi.fn()
    renderWithLinea(
      await authenticatedClient(),
      <ConversationView conversationId={conversationId} onError={onError} />
    )
    await screen.findByRole("log")
    fireEvent.change(box(), { target: { value: "Hello" } })
    fireEvent.click(screen.getByRole("button", { name: "Send" }))
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Your message was not sent"
    )
    await waitFor(() => expect(box().value).toBe("Hello"))
    await waitFor(() => expect(onError).toHaveBeenCalledOnce())
  })

  it("draws your own messages and your own start", async () => {
    const api = serveApi({ requests: [] })
    const view = (
      <ConversationView
        conversationId={conversationId}
        components={{
          Empty: () => <p>Ask away</p>,
          Message: ({ message: { content } }) => <em>{content}</em>,
        }}
      />
    )
    const first = renderWithLinea(await authenticatedClient(), view)
    await screen.findByText("Ask away")
    first.unmount()
    api.state.messages = [message]
    renderWithLinea(await authenticatedClient(), view)
    expect((await screen.findByText("Ready for approval")).tagName).toBe("EM")
  })

  it("loads again after a failure", async () => {
    const api = serveApi({ requests: [] })
    server.use(
      http.get(
        messagesUrl,
        () =>
          HttpResponse.json(
            { error: { code: "forbidden", message: "No" } },
            { status: 403 }
          ),
        { once: true }
      )
    )
    api.state.messages = [message]
    renderWithLinea(
      await authenticatedClient(),
      <ConversationView conversationId={conversationId} />
    )
    await screen.findByText("Messages could not be loaded")
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    await screen.findByText("Ready for approval")
    expect(screen.queryByText("Messages could not be loaded")).toBeNull()
  })
})

describe("RunStatus", () => {
  it("says why a run failed, how long it took, and reports it once", async () => {
    const failed: Execution = {
      ...execution,
      status: "failed",
      completedAt: "2026-09-18T12:01:06.000Z",
      error: { code: "action_failed", message: "The bank said no" },
    }
    serveApi({ requests: [], execution: failed })
    const onFinish = vi.fn()
    renderWithLinea(
      await authenticatedClient(),
      <RunStatus executionId={executionId} title="Refund" onFinish={onFinish} />
    )
    await screen.findByText("The bank said no")
    expect(screen.getByRole("status").textContent).toBe("Failed")
    expect(screen.getByRole("timer").textContent).toBe("1:05")
    await waitFor(() => expect(onFinish).toHaveBeenCalledOnce())
  })
})
