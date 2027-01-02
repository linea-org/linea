import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import type { Execution, Message } from "@linealabs/sdk/user"
import { http, HttpResponse } from "msw"
import { useState, type ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import { LineaUserProvider } from "../src/index.js"
import { ConversationView, RunStatus } from "../src/ui.js"
import { authenticatedClient } from "./authenticated-client.js"
import {
  approvalRequest,
  conversation,
  conversationId,
  execution,
  executionId,
  message,
} from "./fixtures.js"
import { apiBaseUrl, server } from "./server.js"
import { deferred, otherSubjectId, signInAs } from "./sign-in-as.js"
import {
  anotherRequest,
  endedElsewhere,
  press,
  renderWithLinea,
  serveApi,
} from "./ui-fixtures.js"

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

const second = anotherRequest(
  "Delete the database",
  "30000000-0000-4000-8000-00000000000a"
)
const refused = () =>
  HttpResponse.json(
    { error: { code: "forbidden", message: "No" } },
    { status: 403 }
  )
const quiet = (ms = 60) =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))
const button = (name: string) => screen.getByRole("button", { name })
const card = (name: string) => screen.queryByRole("article", { name })

const box = () =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Write a message" })

function Switcher({
  view,
  first,
  second: other,
}: Readonly<{
  view: (id: string) => ReactNode
  first: string
  second: string
}>) {
  const [id, setId] = useState(first)
  return (
    <>
      <button onClick={() => setId(other)}>Other conversation</button>
      {view(id)}
    </>
  )
}

describe("ConversationView", () => {
  it("shows hidden characters in its name as codes, and a message as it was written", async () => {
    serveApi({ messages: [{ ...message, content: "a\u200Fb" }] })
    server.use(
      http.get(`${apiBaseUrl}/v1/user/conversations/${conversationId}`, () =>
        HttpResponse.json({ ...conversation, title: "Pay \u202Eecila" })
      )
    )
    renderWithLinea(
      await authenticatedClient(),
      <ConversationView conversationId={conversationId} />
    )
    expect(await screen.findByText("a\u200Fb")).toBeTruthy()
    for (const element of document.querySelectorAll("[aria-label]")) {
      expect(element.getAttribute("aria-label")).not.toContain("\u202E")
    }
    expect(
      screen.getByRole("region", { name: "Pay [U+202E]ecila" })
    ).toBeTruthy()
  })

  it("shows hidden characters as codes in what came of a request", async () => {
    const request = approvalRequest("pending")
    const display = { ...request.display, title: "Pay \u202Eecila" }
    serveApi({ messages: [question], requests: [{ ...request, display }] })
    renderWithLinea(
      await authenticatedClient(),
      <ConversationView conversationId={conversationId} />
    )
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }))
    await within(await screen.findByRole("log")).findByText(
      "Pay [U+202E]ecila",
      undefined,
      { timeout: 5_000 }
    )
    expect(document.body.textContent).not.toContain("\u202E")
  }, 12_000)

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
    await within(screen.getByRole("article")).findByText(/Approved by you/, {
      selector: "p",
    })
    await waitFor(() => expect(document.activeElement).toBe(box()), {
      timeout: 5_000,
    })
    expect(screen.queryByRole("article")).toBeNull()
    // The reply is fetched when the run ends, and takes the run line's place.
    await screen.findByText("It is live", undefined, { timeout: 4_000 })
    expect(screen.queryByText("Waiting for approval")).toBeNull()
    expect(screen.getByRole("log").textContent).toContain("Publish release")
  }, 12_000)

  it.each([{ how: "answered", ended: undefined }, ...endedElsewhere()])(
    "does not put the next request in place of one that is $how",
    async ({ ended }) => {
      const api = serveApi({ requests: [approvalRequest("pending"), second] })
      renderWithLinea(
        await authenticatedClient(),
        <ConversationView conversationId={conversationId} />
      )
      await screen.findByText("2 waiting for you")
      button("Approve").focus()
      if (ended) act(() => api.settle(ended))
      else fireEvent.click(button("Approve"))
      const next = await screen.findByRole("button", { name: "Show next" })
      expect(screen.queryByRole("button", { name: "Approve" })).toBeNull()
      expect(card("Publish release")).toBeTruthy()
      expect(card("Delete the database")).toBeNull()
      // It waits for the user, and not only as long as an outcome does by itself.
      if (!ended) await quiet(3_200)
      expect(card("Delete the database")).toBeNull()

      next.focus()
      fireEvent.click(next)
      expect(card("Delete the database")).toBeTruthy()
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { name: "1 waiting for you" })
      )
      press(button("Approve"))
      await quiet()
      expect(api.decidedIds).not.toContain(second.id)
      expect(screen.getByRole("log").textContent).toContain("Publish release")
    },
    10_000
  )

  it("keeps an outcome in place for a request that follows at once", async () => {
    const api = serveApi()
    renderWithLinea(
      await authenticatedClient(),
      <ConversationView conversationId={conversationId} />
    )
    await screen.findByRole("button", { name: "Approve" })
    act(() => api.settle(approvalRequest("cancelled")))
    await screen.findAllByText(/No longer needed/)
    act(() => api.add(second))
    await screen.findByRole("button", { name: "Show next" })
    expect(card("Delete the database")).toBeNull()
  })

  it("holds the request the user is on when an older one arrives", async () => {
    const api = serveApi()
    renderWithLinea(
      await authenticatedClient(),
      <ConversationView conversationId={conversationId} />
    )
    await screen.findByRole("button", { name: "Approve" })
    act(() => api.add({ ...second, requestedAt: "2026-09-18T12:00:00.000Z" }))
    await screen.findByText("2 waiting for you")
    expect(card("Publish release")).toBeTruthy()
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
    // Safari, for the Enter that picks a word.
    fireEvent.keyDown(box(), { key: "Enter", keyCode: 229 })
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

  it("keeps a message that was not sent next to a newer one, to send again or discard", async () => {
    serveApi({ requests: [], execution })
    const first = deferred<Response>()
    server.use(http.post(messagesUrl, () => first.promise))
    renderWithLinea(
      await authenticatedClient(),
      <ConversationView conversationId={conversationId} />
    )
    await screen.findByRole("log")
    fireEvent.change(box(), { target: { value: "Publish it" } })
    fireEvent.keyDown(box(), { key: "Enter" })
    fireEvent.change(box(), { target: { value: "And then" } })
    await act(async () => first.resolve(refused()))
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Your message was not sent"
    )
    expect(box().value).toBe("And then")
    expect(screen.getByText("Publish it")).toBeTruthy()

    server.use(http.post(messagesUrl, refused))
    fireEvent.click(button("Try again"))
    expect(screen.queryByRole("alert")).toBeNull()
    await screen.findByRole("alert")
    expect(screen.getAllByText("Publish it")).toHaveLength(1)

    server.use(
      http.post(messagesUrl, () => HttpResponse.json(question, { status: 201 }))
    )
    button("Try again").focus()
    fireEvent.click(button("Try again"))
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Discard" })).toBeNull()
    )
    expect(screen.getByRole("log").textContent).toContain("Publish it")
    expect(box().value).toBe("And then")
    await waitFor(() => expect(document.activeElement).toBe(box()))
  })

  describe("a message that was not sent", () => {
    const otherId = "10000000-0000-4000-8000-00000000000f"
    const onError = vi.fn()

    // Answers each post in turn, and notes what it was sent.
    function servePosts(...answers: (() => Response | Promise<Response>)[]) {
      const api = serveApi({ requests: [], execution })
      const posts: { key: string | null; content: unknown }[] = []
      const other = `${apiBaseUrl}/v1/user/conversations/${otherId}`
      server.use(
        http.post(messagesUrl, async ({ request }) => {
          const key = request.headers.get("idempotency-key")
          posts.push({ key, content: await request.json() })
          return (answers.shift() ?? refused)()
        }),
        http.get(other, () =>
          HttpResponse.json({ ...conversation, id: otherId })
        ),
        http.get(`${other}/messages`, () =>
          HttpResponse.json({ data: [], nextCursor: null })
        )
      )
      return { ...api, posts }
    }
    async function openChat() {
      onError.mockClear()
      const client = await authenticatedClient()
      const page = (id: string | undefined) => (
        <LineaUserProvider client={client}>
          {id ? (
            <ConversationView conversationId={id} onError={onError} />
          ) : null}
        </LineaUserProvider>
      )
      const { rerender } = render(page(conversationId))
      await screen.findByRole("log")
      const show = async (id: string | undefined) => {
        rerender(page(id))
        if (id) await screen.findByRole("log")
      }
      return { client, show }
    }
    const type = (value: string) =>
      fireEvent.change(box(), { target: { value } })
    const enter = () => fireEvent.keyDown(box(), { key: "Enter" })
    async function failToSend(content: string) {
      type(content)
      enter()
      await screen.findByText("Your message was not sent")
      await waitFor(() => expect(box().value).toBe(content))
    }
    const keys = (posts: { key: string | null }[]) =>
      posts.map(({ key }) => key)

    it("shows when it is sent after the user left and came back", async () => {
      const late = deferred<Response>()
      const { posts } = servePosts(() => late.promise)
      const { show } = await openChat()
      type("Publish it")
      enter()
      await waitFor(() => expect(posts).toHaveLength(1))
      await show(otherId)
      await show(conversationId)
      expect(screen.queryByText("Publish it")).toBeNull()
      await act(async () =>
        late.resolve(HttpResponse.json(question, { status: 201 }))
      )
      expect(await screen.findByText("Publish it")).toBeTruthy()
    })

    it("stays out of another conversation, and away from the next user", async () => {
      const late = [deferred<Response>(), deferred<Response>()]
      const { posts } = servePosts(
        ...late.map(
          ({ promise }) =>
            () =>
              promise
        )
      )
      const { client, show } = await openChat()
      const sendLate = async (count: number) => {
        type("Publish it")
        enter()
        await waitFor(() => expect(posts).toHaveLength(count))
      }
      const settle = (index: number) =>
        act(async () => {
          late[index]?.resolve(HttpResponse.json(question, { status: 201 }))
          await new Promise((resolve) => setTimeout(resolve, 100))
        })
      await sendLate(1)
      await show(otherId)
      await settle(0)
      expect(screen.queryByText("Publish it")).toBeNull()

      await show(conversationId)
      await sendLate(2)
      await show(otherId)
      await act(() => signInAs(client, otherSubjectId))
      await show(conversationId)
      await settle(1)
      expect(screen.queryByText("Publish it")).toBeNull()
    })

    it.each([
      { where: "another conversation", id: otherId },
      { where: "another page", id: undefined },
    ])(
      "waits in its conversation when the user went to $where",
      async ({ id }) => {
        const late = deferred<Response>()
        const { posts } = servePosts(
          () => late.promise,
          () => HttpResponse.json(question, { status: 201 })
        )
        const { show } = await openChat()
        type("Publish it")
        enter()
        await waitFor(() => expect(posts).toHaveLength(1))
        await show(id)
        await act(async () => late.resolve(refused()))
        await waitFor(() => expect(onError).toHaveBeenCalledOnce())
        expect(screen.queryByText("Publish it")).toBeNull()

        await show(conversationId)
        expect(screen.getByText("Publish it")).toBeTruthy()
        expect(screen.getByText("Your message was not sent")).toBeTruthy()
        fireEvent.click(button("Try again"))
        await waitFor(() =>
          expect(screen.queryByRole("button", { name: "Discard" })).toBeNull()
        )
        expect(screen.getByRole("log").textContent).toContain("Publish it")
        expect(new Set(keys(posts)).size).toBe(1)
      }
    )

    it("waits in its conversation when it was back in the message box", async () => {
      servePosts()
      const { show } = await openChat()
      await failToSend("Publish it")
      await show(otherId)
      expect(screen.queryByText("Publish it")).toBeNull()
      expect(box().value).toBe("")
      await show(conversationId)
      expect(screen.getByText("Publish it")).toBeTruthy()
    })

    it.each(["before", "after"])(
      "is gone when someone else signs in %s it fails",
      async (order) => {
        const late = deferred<Response>()
        const { posts } = servePosts(() => late.promise)
        const { client, show } = await openChat()
        type("Secret")
        enter()
        await waitFor(() => expect(posts).toHaveLength(1))
        await show(otherId)
        const fail = async () => {
          await act(async () => late.resolve(refused()))
          await quiet()
        }
        if (order === "after") await fail()
        await act(() => signInAs(client, otherSubjectId))
        if (order === "before") await fail()
        await show(conversationId)
        expect(document.body.textContent).not.toContain("Secret")
      }
    )

    it("is in view when older ones fill their list", async () => {
      servePosts()
      await openChat()
      await failToSend("Publish it")
      const height = vi
        .spyOn(HTMLElement.prototype, "scrollHeight", "get")
        .mockReturnValue(400)
      // One that fails next to a newer text goes to the list.
      enter()
      type("And then")
      const list = (await screen.findByText("Publish it")).closest(
        ".linea-conversation-unsent-list"
      )
      expect(list?.scrollTop).toBe(400)
      height.mockRestore()
    })

    it("keeps its key when it is sent again, in case the API has it already", async () => {
      const { posts } = servePosts()
      await openChat()
      await failToSend("Publish it")
      enter()
      await waitFor(() => expect(posts).toHaveLength(2))
      await waitFor(() => expect(box().value).toBe("Publish it"))
      expect(keys(posts)[0]).toBeTruthy()
      expect(new Set(keys(posts)).size).toBe(1)
    })

    it.each([
      { change: "edited", steps: ["Publish it now"] },
      { change: "cleared and typed again", steps: ["", "Publish it"] },
    ])("gets a new key when it is $change", async ({ steps }) => {
      const { posts } = servePosts()
      await openChat()
      await failToSend("Publish it")
      steps.forEach(type)
      enter()
      await waitFor(() => expect(posts).toHaveLength(2))
      await waitFor(() => expect(box().value).toBe(steps.at(-1)))
      expect(new Set(keys(posts)).size).toBe(2)
    })

    it("gets a new key after it was discarded", async () => {
      const first = deferred<Response>()
      const { posts } = servePosts(() => first.promise)
      await openChat()
      type("Publish it")
      enter()
      type("x")
      await act(async () => first.resolve(refused()))
      fireEvent.click(await screen.findByRole("button", { name: "Discard" }))
      type("Publish it")
      enter()
      await waitFor(() => expect(posts).toHaveLength(2))
      await waitFor(() => expect(box().value).toBe("Publish it"))
      expect(new Set(keys(posts)).size).toBe(2)
    })
  })

  it("shows a start that was not sent, and sends one that is pressed twice once", async () => {
    serveApi({ requests: [], execution })
    server.use(http.post(messagesUrl, refused))
    renderWithLinea(
      await authenticatedClient(),
      <ConversationView
        conversationId={conversationId}
        components={{
          Empty: ({ sendMessage }) => (
            <button
              onClick={() => {
                sendMessage({ content: "Publish it" }).catch(() => undefined)
              }}
            >
              Starter
            </button>
          ),
        }}
      />
    )
    const starter = await screen.findByRole("button", { name: "Starter" })
    fireEvent.click(starter)
    fireEvent.click(starter)
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Your message was not sent"
    )
    expect(screen.queryByText("Messages could not be loaded")).toBeNull()
    fireEvent.click(button("Discard"))
    expect(screen.queryByText("Publish it")).toBeNull()

    let sent = 0
    server.use(
      http.post(messagesUrl, () => {
        sent += 1
        return HttpResponse.json(question, { status: 201 })
      })
    )
    fireEvent.click(starter)
    fireEvent.click(starter)
    await screen.findByText("Publish it")
    await quiet()
    expect(sent).toBe(1)
  })

  it.each(["before", "after"])(
    "shows a message once when its call ends %s a refresh that overlaps it",
    async (order) => {
      const api = serveApi({ requests: [], messages: [question], execution })
      renderWithLinea(
        await authenticatedClient(),
        <ConversationView conversationId={conversationId} />
      )
      await screen.findByText("Waiting for approval")
      const next: Message = {
        ...question,
        id: "20000000-0000-4000-8000-00000000000b",
        sequence: 3,
        content: "And then",
        executionId: null,
      }
      const sent = deferred<Response>()
      const listed = deferred<Response>()
      let isListing = false
      server.use(
        http.post(messagesUrl, () => sent.promise),
        http.get(messagesUrl, () => {
          isListing = true
          return listed.promise
        })
      )
      fireEvent.change(box(), { target: { value: "And then" } })
      fireEvent.keyDown(box(), { key: "Enter" })
      api.state.execution = finished
      await waitFor(() => expect(isListing).toBe(true), { timeout: 4_000 })
      const finishSending = async () => {
        sent.resolve(HttpResponse.json(next, { status: 201 }))
        await quiet()
      }
      if (order === "before") await finishSending()
      // The list is older than the message in one order, and has it in the other.
      const data = [question, reply, ...(order === "after" ? [next] : [])]
      listed.resolve(HttpResponse.json({ data, nextCursor: null }))
      await screen.findByText("It is live")
      if (order === "after") await finishSending()
      expect(screen.getAllByText("And then")).toHaveLength(1)
    },
    10_000
  )

  it.each([
    { status: "failed" as const, reads: 1 },
    { status: "succeeded" as const, reads: 2 },
  ])(
    "reads the messages $reads time(s) for old runs that $status",
    async ({ status, reads }) => {
      const messages = [1, 2, 3, 4].map((sequence) => ({
        ...question,
        id: `20000000-0000-4000-8000-00000000000${sequence}`,
        sequence,
        content: `Question ${sequence}`,
      }))
      serveApi({ requests: [], messages, execution: { ...finished, status } })
      let count = 0
      const counter = ({ request }: { request: Request }) => {
        if (request.url.startsWith(messagesUrl)) count += 1
      }
      server.events.on("request:start", counter)
      renderWithLinea(
        await authenticatedClient(),
        <ConversationView conversationId={conversationId} />
      )
      const label = status === "failed" ? "Failed" : "Finished"
      await waitFor(() => expect(screen.getAllByText(label)).toHaveLength(4))
      await quiet(150)
      server.events.removeListener("request:start", counter)
      expect(count).toBe(reads)
    }
  )

  it("still sends an answer when the user goes to another conversation, and starts that one with an empty box", async () => {
    serveApi()
    const otherId = "10000000-0000-4000-8000-00000000000a"
    const other = `${apiBaseUrl}/v1/user/conversations/${otherId}`
    server.use(
      http.get(other, () =>
        HttpResponse.json({ ...conversation, id: otherId })
      ),
      http.get(`${other}/messages`, () =>
        HttpResponse.json({ data: [], nextCursor: null })
      ),
      http.post(
        `${apiBaseUrl}/v1/user/approval-requests/:id/decisions`,
        () => new Promise<never>(() => undefined)
      )
    )
    const client = await authenticatedClient()
    const decide = vi.spyOn(client.approvalRequests, "decide")
    const isStopped = () => decide.mock.calls[0]?.[2]?.signal?.aborted
    const onError = vi.fn()
    const view = (id: string) => (
      <ConversationView conversationId={id} onError={onError} />
    )
    const { rerender } = renderWithLinea(
      client,
      <Switcher view={view} first={conversationId} second={otherId} />
    )
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }))
    fireEvent.change(box(), { target: { value: "For the first one" } })
    await waitFor(() => expect(decide).toHaveBeenCalledOnce())
    fireEvent.click(button("Other conversation"))
    expect(box().value).toBe("")
    await quiet()
    expect(isStopped()).toBe(false)
    expect(onError).not.toHaveBeenCalled()
    // Leaving the page does stop it, which is not an error to report.
    rerender(<p>Gone</p>)
    await quiet()
    expect(isStopped()).toBe(true)
    expect(onError).not.toHaveBeenCalled()
  })

  it("follows the newest message, unless the user has scrolled up", async () => {
    const api = serveApi({ requests: [], messages: [reply], execution })
    server.use(
      http.post(messagesUrl, () => HttpResponse.json(question, { status: 201 }))
    )
    let height = 500
    const scrollHeight = vi
      .spyOn(HTMLElement.prototype, "scrollHeight", "get")
      .mockImplementation(() => height)
    renderWithLinea(
      await authenticatedClient(),
      <ConversationView conversationId={conversationId} />
    )
    const log = await screen.findByRole("log")
    await waitFor(() => expect(log.scrollTop).toBe(500))
    height = 900
    fireEvent.change(box(), { target: { value: "Publish it" } })
    fireEvent.keyDown(box(), { key: "Enter" })
    await screen.findByText("Publish it")
    expect(log.scrollTop).toBe(900)
    log.scrollTop = 100
    fireEvent.scroll(log)
    height = 1_200
    act(() => api.add(second))
    await screen.findByText("1 waiting for you")
    expect(log.scrollTop).toBe(100)
    scrollHeight.mockRestore()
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

  it("starts again for another run", async () => {
    serveApi({ requests: [], execution: finished })
    server.use(http.get(`${apiBaseUrl}/v1/user/executions/other`, refused))
    renderWithLinea(
      await authenticatedClient(),
      <Switcher
        view={(id) => <RunStatus executionId={id} />}
        first={executionId}
        second="other"
      />
    )
    await screen.findByText("Finished")
    fireEvent.click(button("Other conversation"))
    expect(screen.getByText("Checking")).toBeTruthy()
    await screen.findByText("Progress is unavailable")
    expect(screen.queryByText("Finished")).toBeNull()
  })
})
