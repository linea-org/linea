import { act, fireEvent, render, screen } from "@testing-library/react"
import type { ReactElement } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"
import {
  CopilotKitApprovalCard,
  LINEA_APPROVAL_ACTION_NAME,
  useRenderToolResult,
  type ToolResultPresentation,
} from "../src/copilotkit.js"
import { authenticatedClient } from "./authenticated-client.js"
import { approvalRequestId } from "./fixtures.js"
import {
  anotherRequest,
  press,
  renderWithLinea,
  serveApi,
} from "./ui-fixtures.js"

type ToolCall = {
  parameters: Record<string, unknown>
  status: "inProgress" | "executing" | "complete"
  result: string | undefined
}
type Tool = { name: string; render: (call: ToolCall) => ReactElement }

// CopilotKit registers a tool again when its dependencies change, and then mounts its cards again.
const copilotKit = vi.hoisted(() => ({
  tools: new Map<string, unknown>(),
  registrations: 0,
}))

vi.mock("@copilotkit/react-core/v2", async () => {
  const { useEffect } = await import("react")
  const copilotkit = { agents: {}, subscribe: () => undefined }
  return {
    useCopilotKit: () => ({ copilotkit }),
    useRenderTool(tool: { name: string }, dependencies: unknown[]) {
      useEffect(() => {
        copilotKit.tools.set(tool.name, tool)
        copilotKit.registrations += 1
      }, [tool.name, ...dependencies])
    },
  }
})

beforeEach(() => {
  copilotKit.tools.clear()
  copilotKit.registrations = 0
})

function callTool(name: string, call: Partial<ToolCall>): ReactElement {
  const tool = copilotKit.tools.get(name) as Tool | undefined
  if (!tool) throw new Error(`${name} is not registered`)
  return tool.render({
    parameters: {},
    status: "executing",
    result: undefined,
    ...call,
  })
}

describe("CopilotKitApprovalCard", () => {
  it("does not take a press meant for the request above it", async () => {
    const api = serveApi()
    renderWithLinea(await authenticatedClient(), <CopilotKitApprovalCard />)
    const next = "30000000-0000-4000-8000-00000000000a"
    const call = (id: string) =>
      callTool(LINEA_APPROVAL_ACTION_NAME, {
        parameters: { approvalRequestId: id },
      })
    const chat = render(<>{call(approvalRequestId)}</>)
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }))
    await screen.findAllByText("Approved by you")
    act(() => api.add(anotherRequest("Delete the database", next)))
    chat.rerender(
      <>
        {call(approvalRequestId)}
        {call(next)}
      </>
    )
    press(await screen.findByRole("button", { name: "Approve" }))
    expect(screen.queryByRole("button", { name: "Approving" })).toBeNull()
    expect(api.decidedIds).toEqual([approvalRequestId])
  })

  it("keeps what the user typed when the feed changes, and lets a failed answer be sent again", async () => {
    const api = serveApi()
    renderWithLinea(
      await authenticatedClient(),
      <CopilotKitApprovalCard labels={{ approve: "Yes" }} />
    )
    // CopilotKit draws the card in its own tree, outside the provider.
    render(
      callTool(LINEA_APPROVAL_ACTION_NAME, {
        parameters: { approvalRequestId },
      })
    )
    fireEvent.change(await screen.findByRole("textbox"), {
      target: { value: "Half typed" },
    })
    await act(async () => {
      api.add(anotherRequest("Else", "30000000-0000-4000-8000-00000000000a"))
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe(
      "Half typed"
    )
    expect(copilotKit.registrations).toBe(1)

    api.failNextDecision()
    fireEvent.click(screen.getByRole("button", { name: "Yes" }))
    await screen.findByRole("alert")
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    await vi.waitFor(() =>
      expect(screen.getAllByText("Approved by you").length).toBeGreaterThan(0)
    )
  })

  it("draws nothing for a request it does not have", async () => {
    serveApi({ requests: [] })
    renderWithLinea(await authenticatedClient(), <CopilotKitApprovalCard />)
    const { container } = render(
      callTool(LINEA_APPROVAL_ACTION_NAME, { parameters: {} })
    )
    expect(container.innerHTML).toBe("")
  })
})

describe("useRenderToolResult", () => {
  const order = z.object({ number: z.string(), pounds: z.number() })
  type Order = z.infer<typeof order>

  function Tool({
    draw,
  }: {
    draw: (
      presentation: ToolResultPresentation<Order, Record<string, unknown>>
    ) => string
  }) {
    useRenderToolResult({ name: "show_order", result: order, render: draw })
    return null
  }
  const draw = ({ status, result }: { status: string; result?: Order }) =>
    `${status} ${result?.number ?? "-"}`

  it.each([
    { text: undefined, drawn: "loading -" },
    { text: '{"number":"4821","pounds":184}', drawn: "complete 4821" },
    { text: '{"number":4821}', drawn: "failed -" },
    { text: "Tool crashed", drawn: "failed -" },
  ])("draws $text as $drawn", ({ text, drawn }) => {
    render(<Tool draw={draw} />)
    const { container } = render(
      callTool(
        "show_order",
        text === undefined ? {} : { status: "complete", result: text }
      )
    )
    expect(container.textContent).toBe(drawn)
  })

  it.each(["4821", "true", "null", "{}", "Order 4821"])(
    "keeps %s as text when text is what it asks for",
    (text) => {
      function TextTool() {
        useRenderToolResult({
          name: "show_text",
          result: z.string(),
          render: ({ status, result }) => `${status} ${result}`,
        })
        return null
      }
      render(<TextTool />)
      const { container } = render(
        callTool("show_text", { status: "complete", result: text })
      )
      expect(container.textContent).toBe(`complete ${text}`)
    }
  )

  it("follows the latest render without registering again", () => {
    const page = render(<Tool draw={() => "first"} />)
    const { container } = render(callTool("show_order", {}))
    page.rerender(<Tool draw={() => "second"} />)
    expect(container.textContent).toBe("second")
    expect(copilotKit.registrations).toBe(1)
  })
})
