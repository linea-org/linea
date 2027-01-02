import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  LineaUser,
  LineaUserNetworkError,
  type LineaUserProofKeyStore,
  type LineaUserStorage,
} from "./index.js"

const environmentId = "app_test"
const approvalRequestId = "30000000-0000-4000-8000-000000000003"
const authorizationState = "s".repeat(43)
const nadia = "subject_nadia"
const sam = "subject_sam"
const later = "2099-01-01T00:00:00.000Z"

function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), { status, headers })
}
const refusal = (code: string, status: number) =>
  json({ error: { code, message: code } }, status)

function deferred() {
  let resolve = () => {}
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

/** An API and one browser's storage, for the clients of several tabs. */
function browser() {
  const values = new Map<string, string>()
  const keys = new Map<string, CryptoKey>()
  const live = new Map<string, string>()
  const sent: { call: string; subject: string | undefined }[] = []
  let signingIn = nadia
  let sequence = 0
  const nextToken = () => `lnu_${String(++sequence).padStart(32, "0")}`
  const answers: {
    respond: (path: string) => Promise<Response> | Response
    revoke: () => Promise<Response> | Response
    isStorageBroken: boolean
  } = {
    respond: () => json({ data: [], nextCursor: null }),
    revoke: () => new Response(null, { status: 204 }),
    isStorageBroken: false,
  }
  const storage: LineaUserStorage = {
    async getItem(key) {
      if (answers.isStorageBroken) throw new Error("Storage is broken")
      return values.get(key) ?? null
    },
    async setItem(key, value) {
      values.set(key, value)
    },
    async removeItem(key) {
      values.delete(key)
    },
  }
  const proofKeys: LineaUserProofKeyStore = {
    async create() {
      const pair = await crypto.subtle.generateKey(
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["sign", "verify"]
      )
      const id = `key-${++sequence}`
      keys.set(id, pair.privateKey)
      return {
        id,
        publicJwk: await crypto.subtle.exportKey("jwk", pair.publicKey),
      }
    },
    async sign(id, data) {
      const key = keys.get(id)
      if (!key) throw new Error("Stored Linea proof key is invalid")
      return crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, data)
    },
    async remove(id) {
      keys.delete(id)
    },
  }
  function credential(subject: string) {
    const accessToken = nextToken()
    live.set(accessToken, subject)
    return {
      accessToken,
      tokenType: "DPoP",
      dpopNonce: "o".repeat(32),
      expiresAt: later,
    }
  }
  async function fetch(
    input: string | URL | Request,
    init: RequestInit = {}
  ): Promise<Response> {
    const path = new URL(input instanceof Request ? input.url : input).pathname
    if (path === "/v1/user-sessions/authorization") {
      const authorizationUrl = `https://identity.example/?state=${authorizationState}`
      return json({ authorizationUrl }, 201)
    }
    if (path === "/v1/user-sessions/exchange") {
      return json(
        {
          environmentId,
          externalSubjectId: signingIn,
          exchangeToken: `lnx_${"e".repeat(32)}`,
          dpopNonce: "n".repeat(32),
          expiresAt: later,
        },
        201
      )
    }
    if (path === "/v1/user-sessions") return json(credential(signingIn), 201)
    const token =
      new Headers(init.headers).get("authorization")?.replace("DPoP ", "") ?? ""
    const subject = live.get(token)
    sent.push({ call: `${init.method} ${path}`, subject })
    if (!subject) return refusal("session_rotated", 401)
    if (path === "/v1/user-sessions/current/refresh") {
      live.delete(token)
      return json(credential(subject))
    }
    if (path === "/v1/user-sessions/current") {
      live.delete(token)
      return answers.revoke()
    }
    return answers.respond(path)
  }
  function openTab() {
    const client = new LineaUser({
      environmentId,
      baseUrl: "https://api.example",
      fetch,
      storage,
      proofKeys,
    })
    const changed = vi.fn()
    client.session.onUserChange(changed)
    return { client, changed }
  }
  async function signIn(client: LineaUser, subject: string): Promise<void> {
    signingIn = subject
    await client.session.startAuthorization({
      redirectUri: "https://app.example/callback",
    })
    await client.session.completeAuthorization({
      code: "provider-authorization-code",
      state: authorizationState,
    })
  }
  return { answers, keys, openTab, sent, signIn }
}

const approve = (client: LineaUser) =>
  client.approvalRequests.decide(approvalRequestId, { decision: "approved" })

async function signedInTabs() {
  const shared = browser()
  const first = shared.openTab()
  const second = shared.openTab()
  await shared.signIn(first.client, nadia)
  await second.client.conversations.list()
  shared.sent.length = 0
  return { ...shared, first, second }
}

describe("a client whose session another tab changes", () => {
  it("ends with the other tab's sign-out and sends nothing more", async () => {
    const { first, second, sent } = await signedInTabs()
    await first.client.session.revoke()
    sent.length = 0
    await expect(approve(second.client)).rejects.toMatchObject({
      name: "LineaUserSessionError",
      code: "session_unavailable",
    })
    await expect(second.client.session.get()).resolves.toBeUndefined()
    expect(second.changed).toHaveBeenCalledOnce()
    expect(sent).toEqual([])
  })

  it("ends before the API has answered the sign-out", async () => {
    const { answers, first, second } = await signedInTabs()
    const answer = deferred()
    answers.revoke = async () => {
      await answer.promise
      return new Response(null, { status: 204 })
    }
    const signingOut = first.client.session.revoke()
    await vi.waitFor(async () =>
      expect(await second.client.session.get()).toBeUndefined()
    )
    expect(second.changed).toHaveBeenCalledOnce()
    answer.resolve()
    await signingOut
  })

  it("does not send a call for one user as the next", async () => {
    const { first, second, sent, signIn } = await signedInTabs()
    await signIn(first.client, sam)
    await expect(approve(second.client)).rejects.toMatchObject({
      code: "session_expired",
    })
    expect(sent).toEqual([])
    expect(second.changed).toHaveBeenCalledOnce()
    await expect(second.client.session.get()).resolves.toMatchObject({
      externalSubjectId: sam,
    })
    await second.client.conversations.list()
    expect(sent.map(({ subject }) => subject)).toEqual([sam])
  })

  it("does not repeat a decision after the other tab's sign-out", async () => {
    const { answers, first, second, sent } = await signedInTabs()
    const answer = deferred()
    answers.respond = async () => {
      await answer.promise
      return refusal("internal_error", 503)
    }
    const deciding = approve(second.client)
    const outcome = expect(deciding).rejects.toMatchObject({
      code: "session_unavailable",
    })
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    await first.client.session.revoke()
    sent.length = 0
    answer.resolve()
    await outcome
    expect(sent).toEqual([])
  })

  it("does not bring the earlier session back when it saves a nonce", async () => {
    const { answers, first, second, sent, signIn, openTab } =
      await signedInTabs()
    const answer = deferred()
    answers.respond = async () => {
      await answer.promise
      return json({ data: [], nextCursor: null }, 200, {
        "DPoP-Nonce": "q".repeat(32),
      })
    }
    const reading = second.client.conversations.list()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    await first.client.session.revoke()
    await signIn(first.client, sam)
    answer.resolve()
    await reading
    await expect(openTab().client.session.get()).resolves.toMatchObject({
      externalSubjectId: sam,
    })
  })

  it("carries on when the same user signs in again", async () => {
    const { first, second, sent, signIn } = await signedInTabs()
    await signIn(first.client, nadia)
    await second.client.conversations.list()
    expect(second.changed).not.toHaveBeenCalled()
    expect(sent.at(-1)?.subject).toBe(nadia)
  })

  it("uses the token another tab refreshed", async () => {
    const { first, second } = await signedInTabs()
    await first.client.session.refresh()
    await second.client.conversations.list()
    expect(second.changed).not.toHaveBeenCalled()
  })

  it("keeps the user's data when the session only ended", async () => {
    const { answers, first, second, sent, signIn } = await signedInTabs()
    answers.respond = () => refusal("session_expired", 401)
    await expect(first.client.conversations.list()).rejects.toThrow()
    answers.respond = () => json({ data: [], nextCursor: null })
    sent.length = 0
    await expect(second.client.conversations.list()).rejects.toMatchObject({
      name: "LineaUserSessionError",
      code: "session_expired",
    })
    expect(sent).toEqual([])
    await signIn(first.client, nadia)
    await second.client.conversations.list()
    expect(first.changed).not.toHaveBeenCalled()
    expect(second.changed).not.toHaveBeenCalled()
  })

  it.each([
    [
      "signs out after the session ended",
      async (client: LineaUser) => {
        await expect(client.session.revoke()).rejects.toMatchObject({
          code: "session_unavailable",
        })
      },
    ],
    [
      "signs someone else in after the session ended",
      (
        client: LineaUser,
        signIn: (client: LineaUser, who: string) => unknown
      ) => signIn(client, sam),
    ],
  ])("drops the data when the other tab %s", async (_, act) => {
    const { answers, first, second, signIn } = await signedInTabs()
    answers.respond = () => refusal("session_expired", 401)
    await expect(first.client.conversations.list()).rejects.toThrow()
    await second.client.session.get()
    expect(second.changed).not.toHaveBeenCalled()
    await act(first.client, signIn)
    await second.client.session.get()
    expect(second.changed).toHaveBeenCalledOnce()
  })

  it("drops the data when it missed a whole session of someone else", async () => {
    const { answers, first, second, signIn } = await signedInTabs()
    await first.client.session.revoke()
    await signIn(first.client, sam)
    answers.respond = () => refusal("session_expired", 401)
    await expect(first.client.conversations.list()).rejects.toThrow()
    await expect(second.client.session.get()).resolves.toBeUndefined()
    expect(second.changed).toHaveBeenCalledOnce()
  })

  it("keeps the user when the API, the network or the storage fails", async () => {
    const { answers, second } = await signedInTabs()
    answers.respond = () => {
      throw new TypeError("Network down")
    }
    await expect(approve(second.client)).rejects.toBeInstanceOf(
      LineaUserNetworkError
    )
    answers.isStorageBroken = true
    await expect(approve(second.client)).rejects.toThrow("Storage is broken")
    answers.isStorageBroken = false
    answers.respond = () => json({ data: [], nextCursor: null })
    await second.client.conversations.list()
    expect(second.changed).not.toHaveBeenCalled()
  })
})

describe("a page that makes no calls", () => {
  let page = new EventTarget()
  const quiet = () => new Promise((resolve) => setTimeout(resolve, 50))
  beforeEach(() => {
    page = Object.assign(new EventTarget(), { visibilityState: "visible" })
    vi.stubGlobal("document", page)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it("hears of a sign-out and the next sign-in, in every tab", async () => {
    const { first, second, signIn, openTab } = await signedInTabs()
    const third = openTab()
    await third.client.session.get()
    await first.client.session.revoke()
    for (const { changed } of [second, third])
      await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1))
    await signIn(third.client, sam)
    for (const { changed } of [first, second])
      await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(2))
    await quiet()
    for (const { changed } of [first, second, third])
      expect(changed).toHaveBeenCalledTimes(2)
  })

  it("looks again when it comes back to the front", async () => {
    vi.stubGlobal("BroadcastChannel", undefined)
    vi.useFakeTimers({ toFake: ["setInterval"] })
    const { first, second } = await signedInTabs()
    await first.client.session.revoke()
    await quiet()
    expect(second.changed).not.toHaveBeenCalled()
    page.dispatchEvent(new Event("visibilitychange"))
    await vi.waitFor(() => expect(second.changed).toHaveBeenCalledOnce())
  })

  it.each([
    ["missing", undefined],
    [
      "refused",
      class {
        constructor() {
          throw new DOMException("Refused", "SecurityError")
        }
      },
    ],
  ])("looks by itself when messages are %s", async (_, channel) => {
    vi.stubGlobal("BroadcastChannel", channel)
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    const { first, second } = await signedInTabs()
    await first.client.session.revoke()
    vi.advanceTimersByTime(2_000)
    await vi.waitFor(() => expect(second.changed).toHaveBeenCalledOnce())
  })

  it("refreshes once when two tabs ask together", async () => {
    let last: Promise<unknown> = Promise.resolve()
    vi.stubGlobal("navigator", {
      locks: {
        request: (_name: string, _options: unknown, run: () => unknown) => {
          last = last.then(run, run)
          return last
        },
      },
    })
    const { first, second, sent } = await signedInTabs()
    const sessions = await Promise.all([
      first.client.session.refresh(),
      second.client.session.refresh(),
    ])
    expect(sessions).toHaveLength(2)
    expect(sent).toHaveLength(1)
    await first.client.conversations.list()
    await second.client.conversations.list()
  })
})
