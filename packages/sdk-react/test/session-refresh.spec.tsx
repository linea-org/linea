import { renderHook, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import { LineaUser, type LineaUserSession } from "@linealabs/sdk/user"
import type { ReactNode } from "react"
import { describe, expect, it } from "vitest"
import {
  LineaUserProvider,
  useApprovalRequests,
  useDecision,
} from "../src/index.js"
import { authenticatedClient } from "./authenticated-client.js"
import { approvalRequestId } from "./fixtures.js"
import { memoryPlatform } from "./memory-platform.js"
import {
  apiBaseUrl,
  authorizationState,
  environmentId,
  server,
  sessionNonce,
} from "./server.js"

const refreshUrl = `${apiBaseUrl}/v1/user-sessions/current/refresh`
const farExpiry = "2099-01-01T00:00:00.000Z"
const refreshedNonce = "p".repeat(32)
const refreshedToken = `lnu_${"b".repeat(32)}`

function wrapperFor(client: LineaUser) {
  return function wrapper({ children }: { children: ReactNode }): ReactNode {
    return <LineaUserProvider client={client}>{children}</LineaUserProvider>
  }
}

// A client, not yet signed in, whose session will end `remainingMs` after it is created.
function signedOutClient(remainingMs: number): LineaUser {
  return new LineaUser({
    environmentId,
    baseUrl: apiBaseUrl,
    ...memoryPlatform(),
    fetch: (input, init) => {
      const url = input instanceof Request ? input.url : input.toString()
      if (url === `${apiBaseUrl}/v1/user-sessions`) {
        return Promise.resolve(
          HttpResponse.json(
            {
              accessToken: `lnu_${"a".repeat(32)}`,
              tokenType: "DPoP",
              dpopNonce: sessionNonce,
              expiresAt: new Date(Date.now() + remainingMs).toISOString(),
            },
            { status: 201, headers: { "DPoP-Nonce": sessionNonce } }
          )
        )
      }
      return fetch(input, { ...init, signal: undefined })
    },
  })
}

async function signIn(client: LineaUser): Promise<void> {
  await client.session.startAuthorization({
    redirectUri: "https://app.example/callback",
  })
  await client.session.completeAuthorization({
    code: "provider-authorization-code",
    state: authorizationState,
  })
}

async function clientExpiringIn(remainingMs: number): Promise<LineaUser> {
  const client = signedOutClient(remainingMs)
  await signIn(client)
  return client
}

function serveFeed(): void {
  server.use(
    http.get(`${apiBaseUrl}/v1/user/approval-requests`, () =>
      HttpResponse.json({ data: [], nextCursor: null })
    ),
    // Open and silent. A refresh waits for calls without an answer.
    http.get(
      `${apiBaseUrl}/v1/user/events`,
      () =>
        new HttpResponse(
          new ReadableStream<Uint8Array>({
            start: (body) =>
              body.enqueue(new TextEncoder().encode(": connected\n\n")),
          }),
          { headers: { "content-type": "text/event-stream" } }
        )
    )
  )
}

function serveRefresh(): { calls: () => number } {
  let calls = 0
  server.use(
    http.post(refreshUrl, () => {
      calls += 1
      return HttpResponse.json(
        {
          accessToken: refreshedToken,
          tokenType: "DPoP",
          dpopNonce: refreshedNonce,
          expiresAt: farExpiry,
        },
        { status: 200, headers: { "DPoP-Nonce": refreshedNonce } }
      )
    })
  )
  return { calls: () => calls }
}

const quiet = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds))

async function expiryOf(client: LineaUser): Promise<string | undefined> {
  const session: LineaUserSession | undefined = await client.session.get()
  return session?.expiresAt
}

describe("session refresh in the hooks", () => {
  it("refreshes the session once, shortly before it expires", async () => {
    serveFeed()
    const refresh = serveRefresh()
    const client = await clientExpiringIn(30_000)
    const { result } = renderHook(() => useApprovalRequests(), {
      wrapper: wrapperFor(client),
    })
    await waitFor(() => expect(refresh.calls()).toBe(1))
    await waitFor(async () => expect(await expiryOf(client)).toBe(farExpiry))
    await waitFor(() => expect(result.current.connection).toBe("ready"))
    await quiet(100)
    expect(refresh.calls()).toBe(1)
    expect(result.current.error).toBeUndefined()
  })

  it("waits until the last minute before refreshing", async () => {
    serveFeed()
    const refresh = serveRefresh()
    const client = await clientExpiringIn(61_000 + 1_000)
    renderHook(() => useApprovalRequests(), { wrapper: wrapperFor(client) })
    await quiet(300)
    expect(refresh.calls()).toBe(0)
    await waitFor(() => expect(refresh.calls()).toBe(1), { timeout: 4_000 })
  })

  it("does not refresh a session that is nowhere near expiry", async () => {
    serveFeed()
    const refresh = serveRefresh()
    const client = await authenticatedClient()
    renderHook(() => useApprovalRequests(), { wrapper: wrapperFor(client) })
    await quiet(200)
    expect(refresh.calls()).toBe(0)
  })

  it("does not refresh when nobody is signed in", async () => {
    serveFeed()
    const refresh = serveRefresh()
    const client = new LineaUser({
      environmentId,
      baseUrl: apiBaseUrl,
      ...memoryPlatform(),
    })
    const { result } = renderHook(() => useApprovalRequests(), {
      wrapper: wrapperFor(client),
    })
    await waitFor(() => expect(result.current.connection).toBe("error"))
    await quiet(100)
    expect(refresh.calls()).toBe(0)
  })

  it("starts refreshing a session that was signed in after the hook mounted", async () => {
    serveFeed()
    const refresh = serveRefresh()
    const client = signedOutClient(30_000)
    const { result } = renderHook(() => useApprovalRequests(), {
      wrapper: wrapperFor(client),
    })
    await waitFor(() => expect(result.current.connection).toBe("error"))
    await quiet(100)
    expect(refresh.calls()).toBe(0)
    await signIn(client)
    await result.current.refresh()
    await waitFor(() => expect(refresh.calls()).toBe(1))
  })

  it("starts refreshing for a decision hook once someone has signed in", async () => {
    server.use(
      http.post(
        `${apiBaseUrl}/v1/user/approval-requests/${approvalRequestId}/decisions`,
        () =>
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
    )
    const refresh = serveRefresh()
    const client = signedOutClient(30_000)
    const { result } = renderHook(() => useDecision(), {
      wrapper: wrapperFor(client),
    })
    await quiet(100)
    await signIn(client)
    await result.current.decide(approvalRequestId, { decision: "approved" })
    await waitFor(() => expect(refresh.calls()).toBe(1))
  })

  it("tries a session only once, even when asked to look again", async () => {
    serveFeed()
    let calls = 0
    server.use(
      http.post(refreshUrl, () => {
        calls += 1
        return HttpResponse.error()
      })
    )
    const client = await clientExpiringIn(30_000)
    const { result } = renderHook(() => useApprovalRequests(), {
      wrapper: wrapperFor(client),
    })
    await waitFor(() => expect(calls).toBe(1))
    await quiet(100)
    await result.current.refresh()
    await quiet(100)
    expect(calls).toBe(1)
  })

  it("stops waiting to refresh when the component unmounts", async () => {
    serveFeed()
    const refresh = serveRefresh()
    const client = await clientExpiringIn(61_000 + 600)
    const { unmount } = renderHook(() => useApprovalRequests(), {
      wrapper: wrapperFor(client),
    })
    await quiet(50)
    unmount()
    await quiet(1_200)
    expect(refresh.calls()).toBe(0)
  })

  it("falls back to signing in again when the refresh is refused", async () => {
    serveFeed()
    server.use(
      http.post(
        refreshUrl,
        () =>
          HttpResponse.json(
            {
              error: {
                code: "session_refresh_limit_reached",
                message: "The session cannot be refreshed again",
              },
            },
            { status: 401 }
          ),
        { once: true }
      )
    )
    const client = await clientExpiringIn(30_000)
    const { result } = renderHook(() => useApprovalRequests(), {
      wrapper: wrapperFor(client),
    })
    await waitFor(() => expect(result.current.connection).toBe("error"))
    expect(result.current.error).toMatchObject({
      name: "LineaUserSessionError",
      code: "session_expired",
    })
    await expect(client.session.get()).resolves.toBeUndefined()
  })

  it(
    "keeps saying the session expired when a slower read finishes after the refusal",
    { timeout: 10_000 },
    async () => {
      let answerList = () => {}
      const listed = new Promise<void>((resolve) => {
        answerList = resolve
      })
      server.use(
        http.get(`${apiBaseUrl}/v1/user/approval-requests`, async () => {
          await listed
          return HttpResponse.json({ data: [], nextCursor: null })
        }),
        http.post(refreshUrl, () =>
          HttpResponse.json(
            { error: { code: "session_rotated", message: "Already rotated" } },
            { status: 401 }
          )
        )
      )
      const client = await clientExpiringIn(30_000)
      const { result } = renderHook(() => useApprovalRequests(), {
        wrapper: wrapperFor(client),
      })
      // The refresh waits 5 seconds for the list before it goes ahead.
      await waitFor(() => expect(result.current.connection).toBe("error"), {
        timeout: 7_000,
      })
      answerList()
      await quiet(100)
      expect(result.current.connection).toBe("error")
      expect(result.current.error).toMatchObject({ code: "session_expired" })
    }
  )

  it("does not refresh again after a refresh that did not buy time", async () => {
    serveFeed()
    let calls = 0
    server.use(
      http.post(refreshUrl, () => {
        calls += 1
        return HttpResponse.json(
          {
            accessToken: refreshedToken,
            tokenType: "DPoP",
            dpopNonce: refreshedNonce,
            expiresAt: new Date(Date.now() + 20_000).toISOString(),
          },
          { status: 200 }
        )
      })
    )
    const client = await clientExpiringIn(30_000)
    renderHook(() => useApprovalRequests(), { wrapper: wrapperFor(client) })
    await waitFor(() => expect(calls).toBe(1))
    await quiet(300)
    expect(calls).toBe(1)
  })

  it("shares one refresh between hooks that mount together", async () => {
    serveFeed()
    const refresh = serveRefresh()
    const client = await clientExpiringIn(30_000)
    renderHook(
      () => {
        useApprovalRequests()
        return useDecision()
      },
      { wrapper: wrapperFor(client) }
    )
    await waitFor(async () => expect(await expiryOf(client)).toBe(farExpiry))
    await quiet(100)
    expect(refresh.calls()).toBe(1)
  })

  it("refreshes for a decision hook on its own", async () => {
    const refresh = serveRefresh()
    const client = await clientExpiringIn(30_000)
    renderHook(() => useDecision(), { wrapper: wrapperFor(client) })
    await waitFor(() => expect(refresh.calls()).toBe(1))
  })

  it("reports a refused refresh through the decision hook", async () => {
    server.use(
      http.post(refreshUrl, () =>
        HttpResponse.json(
          { error: { code: "session_rotated", message: "Already rotated" } },
          { status: 401 }
        )
      )
    )
    const client = await clientExpiringIn(30_000)
    const { result } = renderHook(() => useDecision(), {
      wrapper: wrapperFor(client),
    })
    await waitFor(() =>
      expect(result.current.error).toMatchObject({ code: "session_expired" })
    )
  })
})
