import { act, fireEvent, render, screen, within } from "@testing-library/react"
import type { DecideApprovalRequest } from "@linealabs/sdk/user"
import { afterEach, describe, expect, it, vi } from "vitest"
import { renderToString } from "react-dom/server"
import {
  ApprovalCard,
  useApprovalCard,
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
      expect(button(other).getAttribute("aria-disabled")).toBe("false")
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

describe("a press on an ApprovalCard", () => {
  afterEach(() => vi.useRealTimers())

  function mountAndWait() {
    vi.useFakeTimers({ toFake: ["performance"] })
    const onDecide = vi.fn(() => Promise.resolve())
    return { onDecide, ...mountCard({ onDecide }) }
  }

  it("does not count just after the card appeared, and pressing on does not get through", async () => {
    const { onDecide } = mountAndWait()
    for (const wait of [0, 600, 600]) {
      vi.advanceTimersByTime(wait)
      press(button("Approve"))
    }
    expect(onDecide).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1_000)
    await act(async () => press(button("Approve")))
    expect(onDecide).toHaveBeenCalledOnce()
  })

  it("does not count just after another request took the card", () => {
    const { onDecide, update } = mountAndWait()
    vi.advanceTimersByTime(5_000)
    update({ request: second })
    press(button("Approve"))
    expect(onDecide).not.toHaveBeenCalled()
  })

  it("does not count just after the card moved", () => {
    const { onDecide, update } = mountAndWait()
    vi.advanceTimersByTime(5_000)
    const top = vi.spyOn(HTMLElement.prototype, "offsetTop", "get")
    top.mockReturnValue(200)
    update({})
    press(button("Approve"))
    expect(onDecide).not.toHaveBeenCalled()
    top.mockRestore()
  })

  it("counts at once from the keyboard, and again after a failure", async () => {
    const held = heldDecision()
    vi.useFakeTimers({ toFake: ["performance"] })
    mountCard({ onDecide: held.onDecide })
    fireEvent.click(button("Approve"))
    expect(held.onDecide).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(1_000)
    await held.refuse()
    press(button("Try again"))
    expect(held.onDecide).toHaveBeenCalledTimes(2)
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
})
