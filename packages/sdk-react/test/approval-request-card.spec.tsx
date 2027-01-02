import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { useState } from "react"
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

  it("tells apart two labels that read the same, and shows the codes in an error", () => {
    const request = approvalRequest("pending")
    render(
      <ApprovalRequestCard
        request={{
          ...request,
          display: {
            title: "Pay",
            details: { "To\u200B": "Eve", "To[U+200B]": "Ann" },
          },
        }}
        error={new Error("Not \u202Eecila")}
      />
    )
    expect(
      screen.getAllByRole("term").map(({ textContent }) => textContent)
    ).toEqual(["To[U+200B]", "To[U+200B] (2)"])
    expect(screen.getByRole("alert").textContent).toBe("Not [U+202E]ecila")
  })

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

  describe("after a failed decision", () => {
    it("says so, keeps the comment and lets the user try again", async () => {
      const approve = vi
        .fn<(comment: string | undefined) => Promise<void>>()
        .mockRejectedValueOnce(new Error("Service unavailable"))
        .mockResolvedValueOnce()
      render(
        <ApprovalRequestCard
          request={approvalRequest("pending")}
          onApprove={approve}
          onReject={vi.fn()}
        />
      )
      fireEvent.change(screen.getByLabelText("Comment"), {
        target: { value: "Reviewed" },
      })
      fireEvent.click(screen.getByRole("button", { name: "Approve" }))
      expect((await screen.findByRole("alert")).textContent).toBe(
        "Service unavailable"
      )
      expect(screen.getByText("Decision failed")).toBeTruthy()
      expect(screen.queryByText("Unable to load approval")).toBeNull()
      expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy()

      fireEvent.click(screen.getByRole("button", { name: "Approve" }))
      await waitFor(() => expect(approve).toHaveBeenCalledTimes(2))
      expect(approve).toHaveBeenLastCalledWith("Reviewed")
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
      expect(screen.queryByText("Decision failed")).toBeNull()
    })

    it("stays usable when the app also passes the decision error as error", async () => {
      function App() {
        const [error, setError] = useState<unknown>()
        return (
          <ApprovalRequestCard
            request={approvalRequest("pending")}
            error={error}
            onApprove={async () => {
              const cause = new Error("Service unavailable")
              setError(cause)
              throw cause
            }}
          />
        )
      }
      render(<App />)
      fireEvent.click(screen.getByRole("button", { name: "Approve" }))
      await screen.findByText("Decision failed")
      expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy()
    })

    it("keeps showing why while the feed reconnects, and drops it once decided", async () => {
      const onApprove = () => Promise.reject(new Error("Service unavailable"))
      const card = (
        request: ApprovalRequestCardProps["request"],
        connection: ApprovalRequestCardProps["connection"]
      ) => (
        <ApprovalRequestCard
          request={request}
          connection={connection}
          onApprove={onApprove}
        />
      )
      const { rerender } = render(card(approvalRequest("pending"), "ready"))
      fireEvent.click(screen.getByRole("button", { name: "Approve" }))
      await screen.findByRole("alert")
      rerender(card(approvalRequest("pending"), "reconnecting"))
      expect(screen.getByText("Reconnecting")).toBeTruthy()
      expect(screen.getByRole("alert")).toBeTruthy()
      rerender(card(approvalRequest("approved"), "ready"))
      expect(screen.getByText("Approved")).toBeTruthy()
      expect(screen.queryByRole("alert")).toBeNull()
    })
  })
})
