import { act, renderHook, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import type { LineaUser } from "@linealabs/sdk/user"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import { LineaUserProvider, useDecision } from "../src/index.js"
import { authenticatedClient } from "./authenticated-client.js"
import { approvalRequestId } from "./fixtures.js"
import { apiBaseUrl, server } from "./server.js"

const decisionUrl = `${apiBaseUrl}/v1/user/approval-requests/${approvalRequestId}/decisions`

function providerFor(client: LineaUser) {
  return function wrapper({ children }: { children: ReactNode }): ReactNode {
    return <LineaUserProvider client={client}>{children}</LineaUserProvider>
  }
}

describe("useDecision and unmounting", () => {
  it("aborts the call in flight", async () => {
    let received = false
    server.use(
      http.post(decisionUrl, () => {
        received = true
        return new Promise<Response>(() => {})
      })
    )
    const client = await authenticatedClient()
    const decide = vi.spyOn(client.approvalRequests, "decide")
    const { result, unmount } = renderHook(() => useDecision(), {
      wrapper: providerFor(client),
    })
    const outcome = result.current
      .decide(approvalRequestId, { decision: "approved" })
      .catch((error: unknown) => error)
    await waitFor(() => expect(received).toBe(true))

    unmount()

    expect(await outcome).toMatchObject({ name: "AbortError" })
    expect(decide.mock.calls[0]?.[2]?.signal?.aborted).toBe(true)
  })

  it("still tracks and completes a call under Strict Mode", async () => {
    let respond: ((response: Response) => void) | undefined
    server.use(
      http.post(
        decisionUrl,
        () =>
          new Promise<Response>((resolve) => {
            respond = resolve
          })
      )
    )
    const client = await authenticatedClient()
    const { result } = renderHook(() => useDecision(), {
      wrapper: providerFor(client),
      reactStrictMode: true,
    })
    let outcome: Promise<unknown> | undefined
    act(() => {
      outcome = result.current.decide(approvalRequestId, {
        decision: "approved",
      })
    })
    expect(result.current.pendingApprovalRequestIds).toEqual([
      approvalRequestId,
    ])
    await waitFor(() => expect(respond).toBeDefined())
    respond?.(
      HttpResponse.json(
        {
          id: "60000000-0000-4000-8000-000000000006",
          outcome: "approved",
          reason: "human",
          comment: null,
          decidedAt: "2026-09-18T12:02:00.000Z",
        },
        { status: 201 }
      )
    )
    await act(async () => {
      await outcome
    })
    expect(result.current.pendingApprovalRequestIds).toEqual([])
    expect(result.current.error).toBeUndefined()
  })
})
