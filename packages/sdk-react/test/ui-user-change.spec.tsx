import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import type {
  ApprovalRequest,
  Execution,
  LineaUser,
  Message,
} from "@linealabs/sdk/user"
import { http, HttpResponse } from "msw"
import type { ReactElement, ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"
import {
  CopilotKitApprovalCard,
  LINEA_APPROVAL_ACTION_NAME,
  useRenderToolResult,
} from "../src/copilotkit.js"
import {
  LineaUserProvider,
  useConversations,
  type ConversationsState,
} from "../src/index.js"
import {
  ApprovalCard,
  ApprovalQueue,
  ConversationView,
  RunStatus,
  useApprovalCard,
} from "../src/ui.js"
import { authenticatedClient } from "./authenticated-client.js"
import {
  approvalRequest,
  approvalRequestId,
  conversation,
  conversationId,
  execution,
  executionId,
  message,
} from "./fixtures.js"
import { apiBaseUrl, externalSubjectId, server } from "./server.js"
import {
  deferred,
  isFirstUser,
  otherSubjectId,
  revokeUrl,
  signInAs,
} from "./sign-in-as.js"
import { anotherRequest, renderWithLinea, serveApi } from "./ui-fixtures.js"

type Tool = { name: string; render: (call: object) => ReactElement }

// CopilotKit keeps a tool's `render` after the component that registered it is gone.
const copilotKit = vi.hoisted(() => ({ tools: new Map<string, unknown>() }))
vi.mock("@copilotkit/react-core/v2", async () => {
  const { useEffect } = await import("react")
  const copilotkit = { agents: {}, subscribe: () => undefined }
  return {
    useCopilotKit: () => ({ copilotkit }),
    useRenderTool(tool: { name: string }, dependencies: unknown[]) {
      useEffect(() => {
        copilotKit.tools.set(tool.name, tool)
      }, [tool.name, ...dependencies])
    },
  }
})
beforeEach(() => copilotKit.tools.clear())

function drawTool(name: string, call: object): ReactElement {
  const tool = copilotKit.tools.get(name) as Tool | undefined
  if (!tool) throw new Error(`${name} is not registered`)
  return tool.render({ parameters: {}, status: "executing", ...call })
}

const quiet = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)))
const user = `${apiBaseUrl}/v1/user`
const second = anotherRequest("Second", "30000000-0000-4000-8000-00000000000a")
const typed = () => screen.getAllByRole<HTMLInputElement>("textbox")
const type = (value: string) =>
  fireEvent.change(typed()[0], { target: { value } })
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }))

/** The sign-out call stays unanswered, as on a slow API. */
async function startSignOut(client: LineaUser): Promise<void> {
  server.use(http.delete(revokeUrl, () => new Promise(() => {})))
  await act(async () => {
    void client.session.revoke().catch(() => undefined)
    await Promise.resolve()
  })
}
async function signInOther(client: LineaUser): Promise<void> {
  await act(() => signInAs(client, otherSubjectId))
}
async function expireThenReturn(client: LineaUser): Promise<void> {
  server.use(
    http.get(`${user}/executions/expired`, () =>
      HttpResponse.json(
        { error: { code: "session_expired", message: "Expired" } },
        { status: 401 }
      )
    )
  )
  await act(async () => {
    await client.executions.get("expired").catch(() => undefined)
  })
  expect(await client.session.get()).toBeUndefined()
  await act(() => signInAs(client, externalSubjectId))
}

const leaving = [
  { how: "signs out", leave: startSignOut },
  { how: "is replaced by someone else", leave: signInOther },
]

/** The next user has nothing: every read answers as for an account that never used the app. */
function hideFromOthers() {
  const empty = HttpResponse.json({ data: [], nextCursor: null })
  server.use(
    http.all(`${user}/*`, ({ request }) => {
      if (isFirstUser(request)) return undefined
      const { pathname } = new URL(request.url)
      if (pathname.endsWith("/events")) return new Promise<never>(() => {})
      return /(approval-requests|conversations)$/.test(pathname)
        ? empty.clone()
        : HttpResponse.json(
            { error: { code: "resource_not_found", message: "No" } },
            { status: 404 }
          )
    })
  )
}

describe.each(leaving)("when the user $how", ({ leave }) => {
  describe("useConversations", () => {
    let seen: ConversationsState[] = []
    function List() {
      const state = useConversations()
      seen.push(state)
      return state.conversations.map(({ id, title }) => <p key={id}>{title}</p>)
    }
    const latest = () => seen.at(-1) as ConversationsState
    beforeEach(() => {
      seen = []
      server.use(
        http.get(`${user}/conversations`, () =>
          HttpResponse.json({ data: [conversation], nextCursor: "next" })
        )
      )
    })

    it("drops the list and its next page at once", async () => {
      const client = await authenticatedClient()
      renderWithLinea(client, <List />)
      await waitFor(() => expect(latest().conversations).toHaveLength(1))
      hideFromOthers()
      await leave(client)
      expect(latest().conversations).toEqual([])
      expect(latest().hasMore).toBe(false)
    })

    it("ignores a page that arrives late, and can load more for the next user", async () => {
      const client = await authenticatedClient()
      renderWithLinea(client, <List />)
      await waitFor(() => expect(latest().hasMore).toBe(true))
      const late = deferred<Response>()
      const cursors: (string | null)[] = []
      server.use(
        http.get(`${user}/conversations`, ({ request }) => {
          if (isFirstUser(request)) return late.promise
          cursors.push(new URL(request.url).searchParams.get("cursor"))
          return HttpResponse.json({ data: [], nextCursor: "theirs" })
        })
      )
      const before = latest()
      act(() => void before.loadMore())
      await quiet()
      await leave(client)
      late.resolve(
        HttpResponse.json({
          data: [{ ...conversation, id: crypto.randomUUID() }],
          nextCursor: null,
        })
      )
      await quiet()
      expect(latest().conversations).toEqual([])
      if (leave !== signInOther) return
      await waitFor(() => expect(latest().hasMore).toBe(true))
      // The previous user's function has the previous user's cursor.
      await act(() => before.loadMore())
      await act(() => latest().loadMore())
      expect(cursors).toEqual([null, "theirs"])
    })
  })

  describe("ApprovalCard", () => {
    const request = approvalRequest("pending")

    it("drops a typed comment and shows no request from before", async () => {
      const client = await authenticatedClient()
      const page = (shown: ApprovalRequest) => (
        <LineaUserProvider client={client}>
          <ApprovalCard request={shown} />
        </LineaUserProvider>
      )
      const { container, rerender } = render(page(request))
      type("Secret")
      await leave(client)
      expect(container.innerHTML).toBe("")
      rerender(page({ ...request }))
      expect(typed()[0]?.value).toBe("")
    })

    it.each([
      { ended: "sent", onDecide: () => Promise.resolve(), text: "by you" },
      {
        ended: "failed",
        onDecide: () => Promise.reject(new Error("No")),
        text: "Try again",
      },
    ])("forgets an answer that was $ended", async ({ onDecide, text }) => {
      const client = await authenticatedClient()
      function Held() {
        const card = useApprovalCard({ request, onDecide })
        return (
          <button onClick={() => void card.decide("approved")}>
            {[
              card.status,
              card.isDecidedByYou,
              card.comment,
              card.intent,
            ].join()}
          </button>
        )
      }
      renderWithLinea(client, <Held />)
      const button = screen.getByRole("button")
      await act(async () => fireEvent.click(button))
      expect(button.textContent, text).not.toBe("pending,false,,")
      await leave(client)
      expect(button.textContent).toBe("pending,false,,")
    })

    it("ignores an answer that settles late", async () => {
      const client = await authenticatedClient()
      const late = deferred<never>()
      const onError = vi.fn()
      const onDecide = vi.fn(() =>
        late.promise.then(() => Promise.reject(new Error("Late")))
      )
      const card = (shown: ApprovalRequest) => (
        <LineaUserProvider client={client}>
          <ApprovalCard request={shown} onDecide={onDecide} onError={onError} />
        </LineaUserProvider>
      )
      const { rerender } = render(card(request))
      press("Approve")
      await leave(client)
      rerender(card({ ...request }))
      // The one before is still on its way, and must not block this one.
      press("Reject")
      expect(onDecide).toHaveBeenCalledTimes(2)
      await act(async () => late.resolve(undefined as never))
      expect(onError).toHaveBeenCalledTimes(1)
      expect(screen.getByRole("alert").textContent).toBe(
        "Your rejection was not sent"
      )
    })
  })

  describe("ApprovalQueue", () => {
    it("drops open and answered rows, comments and failures", async () => {
      const api = serveApi({ requests: [approvalRequest("pending"), second] })
      const client = await authenticatedClient()
      const { container } = renderWithLinea(client, <ApprovalQueue />)
      await screen.findByRole("button", { name: "Approve" })
      press("Approve")
      await screen.findAllByText("Approved by you")
      fireEvent.click(screen.getByRole("button", { name: /^Second/ }))
      type("Secret")
      api.failNextDecision()
      press("Approve")
      await screen.findByRole("alert")
      hideFromOthers()
      await leave(client)
      expect(container.textContent).not.toMatch(
        /Publish|Second|by you|not sent|Answered/
      )
      expect(screen.queryByRole("textbox")).toBeNull()
      await quiet()
      expect(container.textContent).not.toMatch(/Publish|Second|by you/)
    })
  })

  it("ApprovalQueue opens the first request for the next user, whatever was closed before", async () => {
    serveApi()
    const client = await authenticatedClient()
    renderWithLinea(client, <ApprovalQueue />)
    await screen.findByRole("textbox")
    fireEvent.click(screen.getByRole("button", { name: /^Publish/ }))
    expect(screen.queryByRole("textbox")).toBeNull()
    await leave(client)
    if (leave === signInOther) await screen.findByRole("textbox")
    else expect(screen.queryByRole("heading", { level: 3 })).toBeNull()
  })

  describe("ConversationView", () => {
    const question: Message = {
      ...message,
      role: "user",
      content: "Publish it",
      executionId,
    }

    it("drops the messages, the unsent message and the approval", async () => {
      serveApi({ messages: [question], execution })
      const client = await authenticatedClient()
      const { container } = renderWithLinea(
        client,
        <ConversationView conversationId={conversationId} />
      )
      await screen.findByRole("button", { name: "Approve" })
      await screen.findByText("Waiting for approval")
      for (const input of typed())
        fireEvent.change(input, { target: { value: "Secret" } })
      hideFromOthers()
      await leave(client)
      expect(container.textContent).not.toMatch(/Publish|Waiting|Approve/)
      expect(typed().map(({ value }) => value)).toEqual([""])
      await quiet()
      expect(container.textContent).not.toMatch(/Publish|Waiting|Approve/)
      expect(typed().map(({ value }) => value)).toEqual([""])
    })

    it.each(["sends", "fails"])(
      "ignores a message that %s late",
      async (ending) => {
        serveApi({ requests: [] })
        const late = deferred<Response>()
        server.use(
          http.post(
            `${user}/conversations/${conversationId}/messages`,
            () => late.promise
          )
        )
        const onSend = vi.fn()
        const onError = vi.fn()
        const client = await authenticatedClient()
        const { container } = renderWithLinea(
          client,
          <ConversationView
            conversationId={conversationId}
            onSend={onSend}
            onError={onError}
          />
        )
        await screen.findByRole("log")
        type("Secret")
        press("Send")
        await quiet()
        hideFromOthers()
        await leave(client)
        await quiet()
        onError.mockClear()
        late.resolve(
          ending === "sends"
            ? HttpResponse.json(
                { ...question, content: "Secret" },
                { status: 201 }
              )
            : HttpResponse.json(
                { error: { code: "forbidden", message: "No" } },
                { status: 403 }
              )
        )
        await quiet()
        expect(onSend).not.toHaveBeenCalled()
        expect(onError).not.toHaveBeenCalled()
        expect(typed()[0]?.value).toBe("")
        expect(container.textContent).not.toMatch(/Secret|not sent/)
      }
    )
  })

  describe("RunStatus", () => {
    it("drops the run, and reports its end to the next user too", async () => {
      const finished: Execution = {
        ...execution,
        status: "succeeded",
        completedAt: "2026-09-18T12:05:00.000Z",
      }
      serveApi({ execution: finished })
      const onFinish = vi.fn()
      const client = await authenticatedClient()
      renderWithLinea(
        client,
        <RunStatus executionId={executionId} onFinish={onFinish} />
      )
      await waitFor(() => expect(onFinish).toHaveBeenCalledTimes(1))
      await leave(client)
      expect(screen.queryByText("Finished")).toBeNull()
      if (leave !== signInOther) return
      await waitFor(() => expect(onFinish).toHaveBeenCalledTimes(2))
    })
  })

  describe("CopilotKitApprovalCard", () => {
    const card = () =>
      drawTool(LINEA_APPROVAL_ACTION_NAME, {
        parameters: { approvalRequestId },
      })

    it("drops the request, and a comment the next user would see", async () => {
      serveApi()
      const client = await authenticatedClient()
      renderWithLinea(client, <CopilotKitApprovalCard />)
      const chat = render(card())
      await chat.findByRole("textbox")
      type("Secret")
      await leave(client)
      expect(chat.container.innerHTML).toBe("")
      if (leave !== signInOther) return
      // Both users may answer this one.
      await chat.findByRole("textbox")
      expect(typed()[0]?.value).toBe("")
    })

    it("shows nothing from before when the app has unmounted it", async () => {
      serveApi()
      const client = await authenticatedClient()
      const page = renderWithLinea(client, <CopilotKitApprovalCard />)
      const chat = render(card())
      await chat.findByRole("textbox")
      page.unmount()
      await leave(client)
      expect(chat.container.innerHTML).toBe("")
      expect(render(card()).container.innerHTML).toBe("")
    })

    it("does not report an answer that fails late", async () => {
      serveApi()
      const late = deferred<Response>()
      server.use(
        http.post(
          `${user}/approval-requests/${approvalRequestId}/decisions`,
          () => late.promise
        )
      )
      const onError = vi.fn()
      const client = await authenticatedClient()
      renderWithLinea(client, <CopilotKitApprovalCard onError={onError} />)
      const chat = render(card())
      await chat.findByRole("textbox")
      press("Approve")
      await quiet()
      await leave(client)
      await quiet()
      onError.mockClear()
      late.resolve(
        HttpResponse.json(
          { error: { code: "forbidden", message: "No" } },
          { status: 403 }
        )
      )
      await quiet()
      expect(onError).not.toHaveBeenCalled()
    })
  })

  describe("useRenderToolResult", () => {
    function OrderTool() {
      useRenderToolResult({
        name: "show_order",
        result: z.object({ number: z.string() }),
        render: ({ result }) => <input defaultValue={result?.number} />,
      })
      return null
    }
    const draw = (toolCallId: string) =>
      drawTool("show_order", {
        toolCallId,
        status: "complete",
        result: '{"number":"4821"}',
      })

    it.each(["mounted", "unmounted"])(
      "draws no result from before, %s",
      async (state) => {
        const client = await authenticatedClient()
        const page = renderWithLinea(client, <OrderTool />)
        const chat = render(draw("first"))
        expect(typed()[0]?.value).toBe("4821")
        if (state === "unmounted") page.unmount()
        await leave(client)
        expect(chat.container.innerHTML).toBe("")
        // CopilotKit keeps the message, and draws it again when the chat opens again.
        chat.unmount()
        if (state === "unmounted") renderWithLinea(client, <OrderTool />)
        expect(render(draw("first")).container.innerHTML).toBe("")
        expect(render(draw("second")).container.innerHTML).toContain("input")
      }
    )
  })

  it("closes every stream of the first user", async () => {
    serveApi({
      messages: [{ ...message, role: "user", executionId }],
      execution,
    })
    const client = await authenticatedClient()
    const signals: (AbortSignal | undefined)[] = []
    const open = client.events.stream.bind(client.events)
    vi.spyOn(client.events, "stream").mockImplementation((options) => {
      signals.push(options?.signal)
      return open(options)
    })
    const everything: ReactNode = (
      <>
        <ApprovalQueue />
        <ConversationView conversationId={conversationId} />
        <CopilotKitApprovalCard />
      </>
    )
    renderWithLinea(client, everything)
    // The last opens only after the messages and the run have loaded.
    await waitFor(() => expect(signals).toHaveLength(4), { timeout: 4_000 })
    await leave(client)
    expect(signals.slice(0, 4).map((signal) => signal?.aborted)).toEqual([
      true,
      true,
      true,
      true,
    ])
  })
})

describe("when the same user returns after the session expired", () => {
  it("keeps what they typed, answered and were shown", async () => {
    serveApi({ requests: [approvalRequest("pending"), second] })
    server.use(
      http.get(`${user}/conversations`, () =>
        HttpResponse.json({ data: [conversation], nextCursor: null })
      )
    )
    function Titles() {
      return useConversations().conversations.map(({ id, title }) => (
        <h4 key={id}>{title}</h4>
      ))
    }
    function OrderTool() {
      useRenderToolResult({
        name: "show_order",
        result: z.object({ number: z.string() }),
        render: () => <input aria-label="Order" />,
      })
      return null
    }
    const client = await authenticatedClient()
    renderWithLinea(
      client,
      <>
        <ApprovalQueue />
        <ConversationView conversationId={conversationId} />
        <ApprovalCard request={second} labels={{ comment: "Held" }} />
        <CopilotKitApprovalCard labels={{ comment: "Chat" }} />
        <OrderTool />
        <Titles />
      </>
    )
    await screen.findByRole("log")
    await screen.findByRole("heading", { level: 4 })
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(3)
    )
    render(
      <>
        {drawTool(LINEA_APPROVAL_ACTION_NAME, {
          parameters: { approvalRequestId: second.id },
        })}
        {drawTool("show_order", { toolCallId: "first" })}
      </>
    )
    fireEvent.click(screen.getAllByRole("button", { name: "Approve" })[0])
    await screen.findByRole("heading", { name: "Answered" })
    fireEvent.click(screen.getByRole("button", { name: /^Second/ }))
    const before = typed()
    expect(before.length).toBeGreaterThanOrEqual(5)
    before.forEach((input, index) =>
      fireEvent.change(input, { target: { value: `Typed ${index}` } })
    )
    await expireThenReturn(client)
    await quiet()
    expect(typed()).toEqual(before)
    expect(typed().map(({ value }) => value)).toEqual(
      before.map((_, index) => `Typed ${index}`)
    )
    expect(screen.getAllByText("Approved by you").length).toBeGreaterThan(0)
    expect(screen.getByRole("heading", { level: 4 }).textContent).toBe(
      conversation.title
    )
  })
})
