import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import {
  ApprovalRequestCard,
  type ApprovalRequestCardProps,
  type ApprovalRequestPresentationState,
} from "../src/index.js"
import { approvalRequest } from "./fixtures.js"

describe("ApprovalRequestCard", () => {
  const states: [
    ApprovalRequestPresentationState,
    ReturnType<typeof approvalRequest>,
    ApprovalRequestCardProps["connection"],
    Error | undefined,
  ][] = [
    ["pending", approvalRequest("pending"), "ready", undefined],
    ["approved", approvalRequest("approved"), "ready", undefined],
    ["rejected", approvalRequest("rejected"), "ready", undefined],
    ["timeout-decided", approvalRequest("timeout"), "ready", undefined],
    ["cancelled", approvalRequest("cancelled"), "ready", undefined],
    ["reconnecting", approvalRequest("pending"), "reconnecting", undefined],
    ["error", approvalRequest("pending"), "error", new Error("Offline")],
  ]
  it.each(states)(
    "supports custom rendering for %s",
    (expected, request, connection, error) => {
      let renderedState: ApprovalRequestPresentationState | undefined
      render(
        <ApprovalRequestCard
          request={request}
          connection={connection}
          error={error}
          render={(presentation) => {
            renderedState = presentation.state
            return <p>{presentation.label}</p>
          }}
        />
      )
      expect(renderedState).toBe(expected)
    }
  )

  it("shows hidden characters as codes and leaves ordinary text as written", () => {
    const request = approvalRequest("pending")
    const persian = "\u0645\u06cc\u200c\u0631\u0648\u0645"
    const family = "\u{1f468}\u200d\u{1f469}\u200d\u{1f467}"
    const description = [persian, family, '<b> & "quoted"'].join(" ")
    const { container } = render(
      <ApprovalRequestCard
        request={{
          ...request,
          display: {
            title: "Pay \u202e now",
            description,
            details: { "To\u200b": "\u2067eve" },
          },
        }}
      />
    )
    expect(container.querySelector("h2")?.textContent).toBe("Pay [U+202E] now")
    expect(container.querySelector("p")?.textContent).toBe(description)
    expect(container.querySelector("b")).toBeNull()
    expect(container.querySelector("dt")?.textContent).toBe("To[U+200B]")
    expect(container.querySelector("dd")?.textContent).toBe("[U+2067]eve")
  })

  it("renders schema details and passes an optional comment to an action", async () => {
    const approve = vi.fn()
    render(
      <ApprovalRequestCard
        request={approvalRequest("pending")}
        onApprove={approve}
      />
    )
    expect(screen.getByText("Environment")).toBeTruthy()
    fireEvent.change(screen.getByLabelText("Comment"), {
      target: { value: "Reviewed" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Approve" }))
    expect(approve).toHaveBeenCalledWith("Reviewed")
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull()
  })
})
