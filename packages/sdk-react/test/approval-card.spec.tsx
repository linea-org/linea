import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import type { DecideApprovalRequest } from "@linealabs/sdk/user"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { renderToString } from "react-dom/server"
import {
  ApprovalCard,
  useApprovalCard,
  type ApprovalButtonProps,
  type ApprovalCardActionsProps,
  type ApprovalCardPartProps,
  type ApprovalCardProps,
  type ApprovalCardState,
} from "../src/ui.js"
import { approvalRequest } from "./fixtures.js"
import { anotherRequest, press } from "./ui-fixtures.js"

const waiting = approvalRequest("pending")
const second = anotherRequest(
  "Delete old contacts",
  "30000000-0000-4000-8000-00000000000a"
)

const misleading = {
  ...waiting,
  display: {
    title: "Pay \u202Eecila",
    description: "To\u200Bday",
    // The last label spells out the code of the first one's hidden character, and the one between has the next name to give it.
    details: {
      "T\u200Bo": "a\u200Bb",
      "T[U+200B]o (2)": "c",
      "T[U+200B]o": "d",
    },
  },
}
const readable = {
  title: "Pay [U+202E]ecila",
  description: "To[U+200B]day",
  details: [
    { key: "T\u200Bo", label: "T[U+200B]o", value: "a[U+200B]b" },
    { key: "T[U+200B]o (2)", label: "T[U+200B]o (2)", value: "c" },
    { key: "T[U+200B]o", label: "T[U+200B]o (3)", value: "d" },
  ],
}

// An answer that stays on its way until the test settles it.
function heldDecision() {
  let accept: () => void = () => undefined
  let refuse: (error: Error) => void = () => undefined
  const onDecide = vi.fn<(input: DecideApprovalRequest) => Promise<void>>(
    () =>
      new Promise((resolve, reject) => {
        accept = resolve
        refuse = reject
      })
  )
  return {
    onDecide,
    accept: () => act(async () => accept()),
    refuse: () => act(async () => refuse(new Error("Offline"))),
  }
}

function mountCard(props: Partial<ApprovalCardProps> = {}) {
  const card = (next: Partial<ApprovalCardProps> = {}) => (
    <ApprovalCard
      request={waiting}
      onDecide={() => Promise.resolve()}
      {...props}
      {...next}
    />
  )
  const view = render(card())
  return {
    ...view,
    update: (next: Partial<ApprovalCardProps>) => view.rerender(card(next)),
  }
}

const button = (name: string) => screen.getByRole("button", { name })

describe("ApprovalCard", () => {
  it("names itself after the question and shows its details", () => {
    mountCard()
    const card = screen.getByRole("article", { name: "Publish release" })
    expect(card.dataset["status"]).toBe("pending")
    expect(within(card).getByText("Production")).toBeTruthy()
    expect(
      within(card).getByRole("textbox", { name: "Add a comment" })
    ).toBeTruthy()
  })

  it("sends one answer with its comment, and keeps focus until the outcome takes it", async () => {
    const held = heldDecision()
    const { update } = mountCard({ onDecide: held.onDecide })
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "  Looks right " },
    })
    const approve = button("Approve")
    approve.focus()
    fireEvent.click(approve)
    fireEvent.click(approve)
    expect(held.onDecide).toHaveBeenCalledTimes(1)
    expect(held.onDecide).toHaveBeenCalledWith({
      decision: "approved",
      comment: "Looks right",
    })
    expect(button("Approving")).toBe(document.activeElement)
    expect(button("Reject").getAttribute("aria-disabled")).toBe("true")
    expect(screen.getByRole("status").textContent).toBe("Approving")

    await held.accept()
    update({ request: approvalRequest("approved") })
    expect(screen.queryByRole("button")).toBeNull()
    expect(screen.getByRole("status").textContent).toBe("Approved by you")
    expect(document.activeElement?.textContent).toContain("Approved by you")
  })

  it.each([
    {
      answer: "Approve",
      failure: "Your approval was not sent",
      other: "Reject",
    },
    {
      answer: "Reject",
      failure: "Your rejection was not sent",
      other: "Approve",
    },
  ])(
    "offers $answer again after it fails, and still offers $other",
    async ({ answer, failure, other }) => {
      const held = heldDecision()
      const onError = vi.fn()
      mountCard({ onDecide: held.onDecide, onError })
      fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "Keep this" },
      })
      button(answer).focus()
      fireEvent.click(button(answer))
      await held.refuse()
      expect(screen.getByRole("alert").textContent).toBe(failure)
      expect(onError).toHaveBeenCalledOnce()
      expect(button("Try again")).toBe(document.activeElement)
      await waitFor(
        () => expect(button(other).getAttribute("aria-disabled")).toBe("false"),
        { timeout: 3_000 }
      )
      expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe(
        "Keep this"
      )

      fireEvent.click(button("Try again"))
      expect(screen.queryByRole("alert")).toBeNull()
      expect(held.onDecide.mock.calls[1]).toEqual(held.onDecide.mock.calls[0])
      await held.accept()
      expect(screen.queryByRole("button")).toBeNull()
    }
  )

  it("says how a request ended", () => {
    const { update, container } = mountCard({
      request: approvalRequest("approved"),
    })
    const outcome = () =>
      container.querySelector(".linea-approval-outcome")?.firstChild
        ?.nextSibling?.textContent
    expect(outcome()).toBe("Approved")
    update({ request: approvalRequest("rejected") })
    expect(outcome()).toBe("Rejected")
    update({ request: approvalRequest("cancelled") })
    expect(outcome()).toBe("No longer needed")
    const late = approvalRequest("timeout")
    update({ request: late })
    expect(outcome()).toBe("Approved after time ran out")
    if (!late.decision) throw new Error("The fixture has no decision")
    update({
      request: { ...late, decision: { ...late.decision, outcome: "rejected" } },
    })
    expect(outcome()).toBe("Expired without an answer")
  })

  it("knows an answer the user gave on another device", () => {
    const answered = approvalRequest("approved")
    if (!answered.decision) throw new Error("The fixture has no decision")
    const decision = { ...answered.decision, decidedBy: "end_user" as const }
    mountCard({ request: { ...answered, decision } })
    expect(screen.getByText(/Approved by you/)).toBeTruthy()
  })

  it("says when time is up", () => {
    mountCard()
    expect(screen.getByText("Time is up")).toBeTruthy()
  })

  it("draws times in the browser only, which knows the reader's time zone", () => {
    const html = renderToString(
      <ApprovalCard request={waiting} onDecide={() => Promise.resolve()} />
    )
    expect(html).toContain("Publish release")
    expect(html).not.toMatch(/Asked|Time is up/)
    const page = document.createElement("div")
    document.body.append(page)
    page.innerHTML = html
    const warn = vi.spyOn(console, "error")
    render(
      <ApprovalCard request={waiting} onDecide={() => Promise.resolve()} />,
      { container: page, hydrate: true }
    )
    expect(page.textContent).toMatch(/Asked \d|Asked \w+ \d/)
    expect(page.textContent).toContain("Time is up")
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it("stops a comment at the bytes the API accepts", () => {
    mountCard()
    const field = screen.getByRole<HTMLInputElement>("textbox")
    fireEvent.change(field, { target: { value: "\u3042".repeat(700) } })
    expect(field.value).toBe("\u3042".repeat(682))
    fireEvent.change(field, { target: { value: `${"a".repeat(2_046)}😀` } })
    expect(field.value).toBe("a".repeat(2_046))
    fireEvent.change(field, { target: { value: "a".repeat(2_048) } })
    expect(field.value).toHaveLength(2_048)
  })

  it("remembers each request's comment and answer when one card shows several", async () => {
    const held = heldDecision()
    const { update } = mountCard({ onDecide: held.onDecide })
    fireEvent.click(button("Approve"))
    update({ request: second })
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Why" } })
    await held.accept()
    update({ request: waiting })
    expect(screen.queryByRole("button")).toBeNull()
    update({ request: second })
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("Why")
  })

  it("does not announce an outcome that was there from the start", () => {
    mountCard({ request: approvalRequest("approved") })
    expect(screen.getByRole("status").textContent).toBe("")
  })

  it("holds answers back while the feed reconnects", () => {
    const onDecide = vi.fn(() => Promise.resolve())
    mountCard({ onDecide, connection: "reconnecting" })
    expect(screen.getByText("Reconnecting")).toBeTruthy()
    fireEvent.click(button("Approve"))
    expect(onDecide).not.toHaveBeenCalled()
  })

  it("starts clean when another request takes its place", async () => {
    const held = heldDecision()
    const { update } = mountCard({ onDecide: held.onDecide })
    fireEvent.click(button("Approve"))
    await held.refuse()
    update({
      request: { ...waiting, id: "30000000-0000-4000-8000-00000000000a" },
    })
    expect(screen.queryByRole("alert")).toBeNull()
    expect(button("Approve")).toBeTruthy()
  })

  it("shows hidden characters as codes", () => {
    mountCard({
      request: {
        ...waiting,
        display: { title: "Pay \u202Eecila", details: { To: "a\u200Bb" } },
      },
    })
    const text = screen.getByRole("article").textContent
    expect(text).not.toMatch(/[\u202E\u200B]/)
    expect(text).toContain("202E")
    expect(text).toContain("200B")
  })

  it("gives your own parts readable text, and the request as it was sent", () => {
    const Own = ({ request, display }: ApprovalCardPartProps) => (
      <p data-testid="own">
        {JSON.stringify({ isSame: request === misleading, display })}
      </p>
    )
    mountCard({
      request: misleading,
      components: { Header: Own, Details: Own, Deadline: Own, Actions: Own },
    })
    const drawn = screen.getAllByTestId("own")
    expect(drawn).toHaveLength(4)
    for (const { textContent } of drawn) {
      expect(JSON.parse(textContent)).toEqual({
        isSame: true,
        display: readable,
      })
    }
  })

  it("adds your class names to its own, and takes your words", () => {
    const { container } = mountCard({
      classNames: { root: "mine", approve: "go" },
      labels: { approve: "Ja" },
    })
    expect(container.querySelector(".linea-approval.mine")).toBeTruthy()
    expect(button("Ja").className).toBe("linea-approval-approve go")
  })

  it("lets a part be replaced and still answers", async () => {
    const onDecide = vi.fn(() => Promise.resolve())
    mountCard({
      onDecide,
      components: {
        Header: ({ request }) => <h4>{request.display.title}!</h4>,
        Actions: ({ decide }) => (
          <button onClick={() => void decide("rejected")}>Nope</button>
        ),
      },
    })
    expect(
      screen.getByRole("heading", { name: "Publish release!" })
    ).toBeTruthy()
    expect(
      screen.getByRole("article", { name: "Publish release" })
    ).toBeTruthy()
    await act(async () => fireEvent.click(button("Nope")))
    expect(onDecide).toHaveBeenCalledWith({ decision: "rejected" })
    expect(screen.getAllByText("Rejected by you").length).toBeGreaterThan(0)
  })
})

// Where the answer area is on the screen.
let top = 0
function fixPlace() {
  beforeEach(() => {
    top = 500
    vi.useFakeTimers()
    // Two buttons side by side at the bottom.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        if (this.tagName !== "BUTTON") return new DOMRect(0, top, 300, 88)
        const isFirst = this.textContent.startsWith("Reject")
        return new DOMRect(isFirst ? 0 : 150, top + 44, 150, 44)
      }
    )
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.documentElement.scrollTop = 0
  })
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const isReady = () =>
  button("Approve").getAttribute("aria-disabled") === "false"

describe("a press on an ApprovalCard", () => {
  fixPlace()

  function mount() {
    const onDecide = vi.fn(() => Promise.resolve())
    return { onDecide, ...mountCard({ onDecide }) }
  }
  async function mountReady() {
    const card = mount()
    await wait(1_300)
    expect(isReady()).toBe(true)
    return card
  }

  it("does not count just after the card appeared, says so, and pressing on does not get through", async () => {
    const { onDecide } = mount()
    for (const ms of [0, 600, 600]) {
      await wait(ms)
      expect(isReady()).toBe(false)
      press(button("Approve"))
    }
    expect(onDecide).not.toHaveBeenCalled()
    await wait(1_300)
    expect(isReady()).toBe(true)
    await act(async () => press(button("Approve")))
    expect(onDecide).toHaveBeenCalledOnce()
  })

  it("does not count just after another request took the card", async () => {
    const { onDecide, update } = await mountReady()
    update({ request: second })
    expect(isReady()).toBe(false)
    press(button("Approve"))
    expect(onDecide).not.toHaveBeenCalled()
  })

  it("does not count just after the card moved without rendering", async () => {
    const { onDecide } = await mountReady()
    top = 300
    act(() => press(button("Approve")))
    expect(onDecide).not.toHaveBeenCalled()
    expect(isReady()).toBe(false)
  })

  it("counts when the card moved a while ago, also if it only renders now", async () => {
    const { onDecide, update } = await mountReady()
    top = 300
    await wait(300)
    expect(isReady()).toBe(false)
    await wait(1_300)
    update({})
    await act(async () => press(button("Approve")))
    expect(onDecide).toHaveBeenCalledOnce()
  })

  it("does not count while the card is still moving", async () => {
    await mountReady()
    for (let step = 0; step < 12; step += 1) {
      top -= 20
      await wait(200)
    }
    expect(isReady()).toBe(false)
  })

  it("is not put off by a few pixels, as when the card lifts under the pointer", async () => {
    const { onDecide } = await mountReady()
    top -= 4
    await act(async () => press(button("Approve")))
    expect(onDecide).toHaveBeenCalledOnce()
  })

  it.each([
    { who: "the user", by: () => fireEvent.wheel(document.body), sent: 1 },
    { who: "the page", by: () => undefined, sent: 0 },
  ])("counts $sent times just after $who scrolled", async ({ by, sent }) => {
    const { onDecide } = await mountReady()
    by()
    document.documentElement.scrollTop = 200
    top -= 200
    fireEvent.scroll(document)
    await act(async () => press(button("Approve")))
    expect(onDecide).toHaveBeenCalledTimes(sent)
  })

  it("does not count when something else moved the card while the user scrolled", async () => {
    const { onDecide } = await mountReady()
    fireEvent.wheel(document.body)
    document.documentElement.scrollTop = 200
    top -= 350
    act(() => press(button("Approve")))
    expect(onDecide).not.toHaveBeenCalled()
  })

  // Where the card is on the screen, as in `getBoundingClientRect` above.
  const onCard = { clientX: 150, clientY: 544, detail: 1 }

  it.each(["pointerDown", "click"] as const)(
    "does not count just after a %s on something that covered the card",
    async (type) => {
      const { onDecide } = await mountReady()
      fireEvent[type](document.body, onCard)
      act(() => press(button("Approve")))
      expect(onDecide).not.toHaveBeenCalled()
      expect(isReady()).toBe(false)
      await wait(1_300)
      await act(async () => press(button("Approve")))
      expect(onDecide).toHaveBeenCalledOnce()
    }
  )

  it("counts just after a press beside the card, and when the card itself was pressed", async () => {
    const { onDecide } = await mountReady()
    fireEvent.pointerDown(document.body, { ...onCard, clientY: 300 })
    fireEvent.click(document.body, { ...onCard, clientY: 300 })
    fireEvent.pointerDown(button("Approve"), onCard)
    await act(async () => {
      fireEvent.click(button("Approve"), { ...onCard, detail: 2 })
    })
    expect(onDecide).toHaveBeenCalledOnce()
  })

  it("counts at once from the keyboard, and again after a failure", async () => {
    const held = heldDecision()
    mountCard({ onDecide: held.onDecide })
    fireEvent.click(button("Approve"))
    expect(held.onDecide).toHaveBeenCalledOnce()
    await wait(1_300)
    top += 44
    await held.refuse()
    await act(async () => press(button("Try again")))
    expect(held.onDecide).toHaveBeenCalledTimes(2)
  })

  it("tells your own buttons", async () => {
    const Actions = ({ isReady: canPress }: ApprovalCardActionsProps) => (
      <p>{canPress ? "ready" : "not yet"}</p>
    )
    mountCard({ components: { Actions } })
    expect(screen.getByText("not yet")).toBeTruthy()
    await wait(1_300)
    expect(screen.getByText("ready")).toBeTruthy()
  })
})

describe("useApprovalCard", () => {
  it("keeps what the user types while an answer is sent", async () => {
    const held = heldDecision()
    let card: ApprovalCardState | undefined
    function Own() {
      card = useApprovalCard({ request: waiting, onDecide: held.onDecide })
      return <p>{card.comment}</p>
    }
    render(<Own />)
    act(() => card?.setComment("a"))
    act(() => void card?.decide("approved"))
    act(() => card?.setComment("a and b"))
    await held.refuse()
    expect(screen.getByText("a and b")).toBeTruthy()
  })

  it("returns the request as it was sent, and readable text that stays the same object", () => {
    const shown: ApprovalCardState[] = []
    function Own() {
      const card = useApprovalCard({
        request: misleading,
        onDecide: () => Promise.resolve(),
      })
      shown.push(card)
      return <button onClick={() => card.setComment("a")}>Comment</button>
    }
    render(<Own />)
    fireEvent.click(button("Comment"))
    expect(shown[0]?.request).toBe(misleading)
    expect(shown[0]?.display).toEqual(readable)
    expect(new Set(shown.map(({ display }) => display)).size).toBe(1)
  })
})

describe("a press on buttons of your own", () => {
  fixPlace()

  function mount() {
    const onDecide = vi.fn(() => Promise.resolve())
    function Own({ isOpen = true, request = waiting }) {
      const card = useApprovalCard({ request, onDecide })
      if (!isOpen) return null
      return (
        <>
          <button onClick={() => void card.decide("approved")}>Shortcut</button>
          <button {...card.approveButtonProps}>Approve</button>
        </>
      )
    }
    const view = render(<Own />)
    return {
      onDecide,
      update: (props: Parameters<typeof Own>[0]) =>
        view.rerender(<Own {...props} />),
    }
  }

  it("counts once they have been in the same place for a second", async () => {
    const { onDecide } = mount()
    act(() => press(button("Approve")))
    expect(isReady()).toBe(false)
    await wait(1_300)
    expect(isReady()).toBe(true)
    top = 300
    act(() => press(button("Approve")))
    expect(onDecide).not.toHaveBeenCalled()
    await wait(1_300)
    await act(async () => press(button("Approve")))
    expect(onDecide).toHaveBeenCalledOnce()
  })

  it("counts at once from the keyboard", async () => {
    const { onDecide } = mount()
    await act(async () => fireEvent.click(button("Approve")))
    expect(onDecide).toHaveBeenCalledOnce()
  })

  it.each([
    { what: "another request came", props: { request: second } },
    { what: "they were taken away and came back", props: { isOpen: false } },
  ])("does not count just after $what", async ({ props }) => {
    const { onDecide, update } = mount()
    await wait(1_300)
    expect(isReady()).toBe(true)
    update(props)
    if ("isOpen" in props) {
      await wait(1_300)
      update({})
    }
    expect(isReady()).toBe(false)
    act(() => press(button("Approve")))
    expect(onDecide).not.toHaveBeenCalled()
  })

  it.each(["pointerDown", "pointerUp", "touchEnd"] as const)(
    "does not count early when a component passes on %s",
    async (type) => {
      const onDecide = vi.fn(() => Promise.resolve())
      function Fast({ onClick, ...props }: ApprovalButtonProps) {
        const handlers: Record<string, unknown> = {
          [`on${type[0]?.toUpperCase()}${type.slice(1)}`]: onClick,
          onKeyDown: onClick,
        }
        return <button {...props} {...handlers} />
      }
      function Own() {
        return (
          <Fast
            {...useApprovalCard({ request: waiting, onDecide })
              .approveButtonProps}
          />
        )
      }
      render(<Own />)
      act(() => void fireEvent[type](screen.getByRole("button")))
      expect(onDecide).not.toHaveBeenCalled()
      await act(async () => fireEvent.keyDown(screen.getByRole("button")))
      expect(onDecide).toHaveBeenCalledOnce()
    }
  )

  it("does not count on a button without the ref that took the place of one with it", async () => {
    const onDecide = vi.fn(() => Promise.resolve())
    const problem = vi.spyOn(console, "error").mockReturnValue()
    function Own({ isBare = false }) {
      const { approveButtonProps } = useApprovalCard({
        request: waiting,
        onDecide,
      })
      const { onClick } = approveButtonProps
      return isBare ? (
        <a onClick={onClick}>Approve</a>
      ) : (
        <button {...approveButtonProps}>Approve</button>
      )
    }
    const view = render(<Own />)
    view.rerender(<Own isBare />)
    await wait(1_300)
    act(() => press(screen.getByText("Approve")))
    expect(onDecide).not.toHaveBeenCalled()
    expect(problem).toHaveBeenCalledOnce()
    problem.mockRestore()
  })

  it("counts at once when your own code calls decide, as before", async () => {
    const { onDecide } = mount()
    await act(async () => press(button("Shortcut")))
    expect(onDecide).toHaveBeenCalledOnce()
  })
})
