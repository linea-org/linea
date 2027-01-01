import { act, fireEvent, render, screen, within } from "@testing-library/react"
import type { DecideApprovalRequest } from "@linealabs/sdk/user"
import { describe, expect, it, vi } from "vitest"
import { ApprovalCard, type ApprovalCardProps } from "../src/ui.js"
import { approvalRequest } from "./fixtures.js"

const waiting = approvalRequest("pending")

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
    expect(card.dataset["status"]).toBe("waiting")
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
