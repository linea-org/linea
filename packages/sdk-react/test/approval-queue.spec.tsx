import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"
import { ApprovalQueue } from "../src/ui.js"
import { authenticatedClient } from "./authenticated-client.js"
import { approvalRequest } from "./fixtures.js"
import { apiBaseUrl, server } from "./server.js"
import {
  anotherRequest,
  endedElsewhere,
  renderWithLinea,
  serveApi,
} from "./ui-fixtures.js"

const second = anotherRequest(
  "Delete old contacts",
  "30000000-0000-4000-8000-00000000000a"
)

const row = (name: RegExp) => screen.getByRole("button", { name })

describe("ApprovalQueue", () => {
  it("opens the first request, one at a time", async () => {
    serveApi({ requests: [approvalRequest("pending"), second] })
    renderWithLinea(await authenticatedClient(), <ApprovalQueue />)
    await waitFor(() =>
      expect(row(/Publish release/).getAttribute("aria-expanded")).toBe("true")
    )
    expect(
      screen.getByRole("heading", { name: "Waiting for you 2" })
    ).toBeTruthy()
    fireEvent.click(row(/Delete old contacts/))
    expect(row(/Publish release/).getAttribute("aria-expanded")).toBe("false")
    expect(row(/Delete old contacts/).getAttribute("aria-expanded")).toBe(
      "true"
    )
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1)
  })

  it("shows hidden characters as codes in a row, closed, open or answered", async () => {
    const display = {
      title: "Pay \u202Eecila",
      description: "To\u200Bday",
      details: { To: "a\u2067b" },
    }
    serveApi({ requests: [{ ...approvalRequest("pending"), display }] })
    renderWithLinea(await authenticatedClient(), <ApprovalQueue />)
    const open = await screen.findByRole("button", {
      name: /Pay \[U\+202E\]ecila/,
    })
    expect(screen.getByText("To[U+200B]day")).toBeTruthy()
    expect(screen.getByText("a[U+2067]b")).toBeTruthy()
    fireEvent.click(open)
    expect(screen.queryByText("To[U+200B]day")).toBeNull()
    fireEvent.click(open)
    fireEvent.click(screen.getByRole("button", { name: "Approve" }))
    await screen.findByRole("heading", { name: "Answered" })
    await screen.findByText("Pay [U+202E]ecila: Approved by you")
    expect(document.body.textContent).not.toMatch(/[\u202E\u200B\u2067]/)
  })

  it("keeps a comment and a failed answer while closed, then moves the answered request and the focus", async () => {
    const api = serveApi({ requests: [approvalRequest("pending"), second] })
    renderWithLinea(await authenticatedClient(), <ApprovalQueue />)
    fireEvent.change(await screen.findByRole("textbox"), {
      target: { value: "Checked" },
    })
    api.failNextDecision()
    fireEvent.click(screen.getByRole("button", { name: "Approve" }))
    await screen.findByRole("alert")
    fireEvent.click(row(/Publish release/))
    expect(row(/Publish release/).textContent).toContain(
      "Your approval was not sent"
    )
    fireEvent.click(row(/Publish release/))
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("Checked")

    const retry = screen.getByRole("button", { name: "Try again" })
    retry.focus()
    fireEvent.click(retry)
    const answered = await screen.findByRole("heading", { name: "Answered" })
    const list = answered.nextElementSibling as HTMLElement
    expect(within(list).getByText("Approved by you")).toBeTruthy()
    expect(api.decisions).toEqual([
      { decision: "approved", comment: "Checked" },
      { decision: "approved", comment: "Checked" },
    ])
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { name: "Waiting for you 1" })
      )
    )
    expect(
      screen
        .getAllByRole("status")
        .some(
          ({ textContent }) =>
            textContent === "Publish release: Approved by you"
        )
    ).toBe(true)
  })

  it("keeps the open request open when another arrives", async () => {
    const api = serveApi()
    renderWithLinea(await authenticatedClient(), <ApprovalQueue />)
    fireEvent.change(await screen.findByRole("textbox"), {
      target: { value: "Half typed" },
    })
    act(() => api.add(second))
    await screen.findByText("Delete old contacts")
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe(
      "Half typed"
    )
  })

  it.each(endedElsewhere())(
    "opens nothing in place of a request that is $how",
    async ({ ended }) => {
      const api = serveApi({ requests: [approvalRequest("pending"), second] })
      renderWithLinea(await authenticatedClient(), <ApprovalQueue />)
      fireEvent.change(await screen.findByRole("textbox"), {
        target: { value: "Half typed" },
      })
      act(() => api.settle(ended))
      await screen.findByRole("heading", { name: "Answered" })
      expect(row(/Delete old contacts/).getAttribute("aria-expanded")).toBe(
        "false"
      )
      expect(screen.queryByRole("button", { name: "Approve" })).toBeNull()
      fireEvent.click(row(/Delete old contacts/))
      expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy()
    }
  )

  it("shows the answer someone else gave first", async () => {
    const api = serveApi()
    renderWithLinea(await authenticatedClient(), <ApprovalQueue />)
    const approve = await screen.findByRole("button", { name: "Approve" })
    // The feed reads the list again once its stream is open, which would show it too.
    await waitFor(() => expect(api.streamCount()).toBe(1))
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)))
    api.settleUnseen(approvalRequest("rejected"))
    server.use(
      http.post(`${apiBaseUrl}/v1/user/approval-requests/:id/decisions`, () =>
        HttpResponse.json(
          {
            error: {
              code: "approval_request_already_decided",
              message: "Too late",
            },
          },
          { status: 409 }
        )
      )
    )
    fireEvent.click(approve)
    await screen.findByText("Rejected")
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
  })

  it("holds answers back while the feed reconnects, and reports why", async () => {
    const api = serveApi()
    const onError = vi.fn()
    renderWithLinea(
      await authenticatedClient(),
      <ApprovalQueue onError={onError} />
    )
    const approve = await screen.findByRole("button", { name: "Approve" })
    await waitFor(() => expect(api.streamCount()).toBe(1))
    server.use(
      http.get(`${apiBaseUrl}/v1/user/events`, () =>
        HttpResponse.json(
          { error: { code: "forbidden", message: "No" } },
          { status: 403 }
        )
      )
    )
    act(() => api.dropStreams())
    await screen.findByText("Reconnecting", {}, { timeout: 4_000 })
    expect(approve.getAttribute("aria-disabled")).toBe("true")
    fireEvent.click(approve)
    expect(api.decisions).toEqual([])
    await waitFor(() => expect(onError).toHaveBeenCalledOnce(), {
      timeout: 4_000,
    })
  })

  it("does not claim an answer someone else gave", async () => {
    const api = serveApi()
    renderWithLinea(await authenticatedClient(), <ApprovalQueue />)
    await screen.findByRole("textbox")
    act(() => api.settle(approvalRequest("approved")))
    await screen.findByRole("heading", { name: "Answered" })
    expect(screen.getByText("Approved")).toBeTruthy()
    expect(screen.getByText("Nothing needs you right now")).toBeTruthy()
  })

  it("loads again after a failure", async () => {
    serveApi()
    server.use(
      http.get(`${apiBaseUrl}/v1/user/approval-requests`, () =>
        HttpResponse.json(
          { error: { code: "forbidden", message: "No" } },
          { status: 403 }
        )
      )
    )
    const client = await authenticatedClient()
    renderWithLinea(client, <ApprovalQueue />)
    const retry = await screen.findByRole("button", { name: "Try again" })
    serveApi()
    fireEvent.click(retry)
    await screen.findByRole("button", { name: "Approve" })
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
  })

  it("says that it could not load, not that nothing waits, while the API is down", async () => {
    server.use(
      http.get(`${apiBaseUrl}/v1/user/approval-requests`, () =>
        HttpResponse.error()
      ),
      http.get(`${apiBaseUrl}/v1/user/events`, () => HttpResponse.error())
    )
    const client = await authenticatedClient()
    const shown: string[] = []
    const watch = new MutationObserver(() =>
      shown.push(document.body.textContent)
    )
    watch.observe(document.body, { childList: true, subtree: true })
    renderWithLinea(client, <ApprovalQueue />)
    expect(screen.getByText("Loading requests")).toBeTruthy()
    await screen.findByText(/could not be loaded/, {}, { timeout: 4_000 })
    // Longer than the feed waits before it tries its stream again.
    await act(() => new Promise((resolve) => setTimeout(resolve, 1_200)))
    expect(screen.getByText(/could not be loaded/)).toBeTruthy()
    serveApi({ requests: [] })
    await screen.findByText(
      "Nothing needs you right now",
      {},
      { timeout: 4_000 }
    )
    watch.disconnect()
    expect(
      shown.filter((text) => text.includes("Nothing needs you"))
    ).toHaveLength(1)
  })
})
