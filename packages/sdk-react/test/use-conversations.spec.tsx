import { act, renderHook, waitFor } from "@testing-library/react"
import type { Conversation } from "@linealabs/sdk/user"
import { http, HttpResponse } from "msw"
import type { ReactNode } from "react"
import { describe, expect, it } from "vitest"
import { LineaUserProvider, useConversations } from "../src/index.js"
import { authenticatedClient } from "./authenticated-client.js"
import { conversation } from "./fixtures.js"
import { apiBaseUrl, server } from "./server.js"

const url = `${apiBaseUrl}/v1/user/conversations`
const older: Conversation = {
  ...conversation,
  id: "10000000-0000-4000-8000-00000000000a",
  title: "Older",
}

async function mount() {
  const client = await authenticatedClient()
  return renderHook(() => useConversations(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <LineaUserProvider client={client}>{children}</LineaUserProvider>
    ),
  })
}

describe("useConversations", () => {
  it("adds pages without repeating one that moved, and starts again on refresh", async () => {
    server.use(
      http.get(url, ({ request }) =>
        new URL(request.url).searchParams.get("cursor") === "next"
          ? HttpResponse.json({
              data: [conversation, older],
              nextCursor: null,
            })
          : HttpResponse.json({ data: [conversation], nextCursor: "next" })
      )
    )
    const { result } = await mount()
    await waitFor(() => expect(result.current.hasMore).toBe(true))
    await act(async () => {
      await Promise.all([result.current.loadMore(), result.current.loadMore()])
    })
    expect(result.current.conversations.map(({ id }) => id)).toEqual([
      conversation.id,
      older.id,
    ])
    expect(result.current.hasMore).toBe(false)
    await act(() => result.current.refresh())
    expect(result.current.conversations).toHaveLength(1)
    expect(result.current.hasMore).toBe(true)
  })

  it("keeps the list when a later load fails", async () => {
    server.use(
      http.get(url, () =>
        HttpResponse.json({ data: [conversation], nextCursor: null })
      )
    )
    const { result } = await mount()
    await waitFor(() => expect(result.current.conversations).toHaveLength(1))
    server.use(
      http.get(url, () =>
        HttpResponse.json(
          { error: { code: "forbidden", message: "No" } },
          { status: 403 }
        )
      )
    )
    await act(() => result.current.refresh())
    expect(result.current.error).toBeDefined()
    expect(result.current.isLoading).toBe(false)
    expect(result.current.conversations).toHaveLength(1)
  })
})
