import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"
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

// For signing and locks, which take real time where the timers are fake.
const realTimeout = globalThis.setTimeout
const realPause = () =>
  new Promise<void>((resolve) => {
    realTimeout(resolve, 50)
  })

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

type Session = { subject: string; token: string; isRevoked: boolean }

/**
 * An API and one browser's storage, for the clients of several tabs.
 * As the real API does, it revokes the whole session when a token that a refresh has replaced is sent again.
 */
function browser() {
  const values = new Map<string, string>()
  const keys = new Map<string, CryptoKey>()
  // By every token a session has had.
  const sessions = new Map<string, Session>()
  const sent: { call: string; subject: string | undefined; nonce: unknown }[] =
    []
  let signingIn = nadia
  let sequence = 0
  const nextToken = () => `lnu_${String(++sequence).padStart(32, "0")}`
  const answers: {
    respond: (path: string) => Promise<Response> | Response
    revoke: () => Promise<Response> | Response
    /** After the token has been replaced. */
    refreshAnswer: () => Promise<void> | undefined
    isStorageBroken: boolean
    isStorageReadOnly: boolean
  } = {
    respond: () => json({ data: [], nextCursor: null }),
    revoke: () => new Response(null, { status: 204 }),
    refreshAnswer: () => undefined,
    isStorageBroken: false,
    isStorageReadOnly: false,
  }
  const storage: LineaUserStorage = {
    async getItem(key) {
      if (answers.isStorageBroken) throw new Error("Storage is broken")
      return values.get(key) ?? null
    },
    async setItem(key, value) {
      if (answers.isStorageReadOnly) throw new Error("Storage is read-only")
      values.set(key, value)
    },
    async removeItem(key) {
      if (answers.isStorageReadOnly) throw new Error("Storage is read-only")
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
  function credential(session: Session) {
    const accessToken = nextToken()
    session.token = accessToken
    sessions.set(accessToken, session)
    return {
      accessToken,
      tokenType: "DPoP",
      dpopNonce: accessToken.slice(4),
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
    if (path === "/v1/user-sessions") {
      const session = { subject: signingIn, token: "", isRevoked: false }
      return json(credential(session), 201)
    }
    const headers = new Headers(init.headers)
    const token = headers.get("authorization")?.replace("DPoP ", "") ?? ""
    const session = sessions.get(token)
    const proof = Buffer.from(
      headers.get("dpop")?.split(".")[1] ?? "",
      "base64url"
    ).toString()
    const { nonce } = JSON.parse(proof) as { nonce: unknown }
    sent.push({
      call: `${init.method} ${path}`,
      subject: session?.subject,
      nonce,
    })
    if (!session || session.isRevoked) return refusal("session_revoked", 401)
    if (session.token !== token) {
      session.isRevoked = true
      return refusal("session_rotated", 401)
    }
    if (path === "/v1/user-sessions/current/refresh") {
      const replaced = json(credential(session))
      await answers.refreshAnswer()
      return replaced
    }
    if (path === "/v1/user-sessions/current") {
      const answer = await answers.revoke()
      if (answer.ok) session.isRevoked = true
      return answer
    }
    return answers.respond(path)
  }
  function openTab(onStop?: (stop: () => void) => void) {
    const client = new LineaUser({
      environmentId,
      baseUrl: "https://api.example",
      fetch,
      storage,
      proofKeys,
    })
    const changed = vi.fn()
    const stop = client.session.onUserChange(changed)
    onStop?.(stop)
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
  return { answers, keys, openTab, proofKeys, sent, signIn, storage, values }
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
  first.changed.mockClear()
  second.changed.mockClear()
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
    const { client } = openTab()
    await expect(client.session.get()).resolves.toMatchObject({
      externalSubjectId: sam,
    })
    await client.conversations.list()
    // Sam's own, not the one the API gave for Nadia's session.
    expect(sent.at(-1)?.nonce).not.toBe("q".repeat(32))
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

  it("stops listening and looking when nobody listens", async () => {
    let open = 0
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        constructor() {
          open += 1
        }
        addEventListener() {}
        postMessage() {}
        close() {
          open -= 1
        }
      }
    )
    const look = vi.spyOn(page, "removeEventListener")
    const { client } = browser().openTab((stop) => stop())
    expect(open).toBe(0)
    expect(look).toHaveBeenCalledOnce()

    vi.stubGlobal("BroadcastChannel", undefined)
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    client.session.onUserChange(() => undefined)()
    expect(vi.getTimerCount()).toBe(0)
  })

  it("hears of the first sign-in, where nobody was signed in", async () => {
    const { openTab, signIn } = browser()
    const [first, second] = [openTab(), openTab()]
    await second.client.session.get()
    await signIn(first.client, nadia)
    await vi.waitFor(() => expect(second.changed).toHaveBeenCalledOnce())
  })
})

describe("a sign-out", () => {
  it("answers a nonce challenge", async () => {
    const { answers, first, sent } = await signedInTabs()
    const challenge = "r".repeat(32)
    answers.revoke = () =>
      sent.length === 1
        ? new Response(
            JSON.stringify({ error: { code: "proof_invalid", message: "" } }),
            { status: 401, headers: { "DPoP-Nonce": challenge } }
          )
        : new Response(null, { status: 204 })
    await first.client.session.revoke()
    expect(sent).toHaveLength(2)
    expect(sent[1]?.nonce).toBe(challenge)
  })

  it("has worked when the API ended the session because another tab was refreshing", async () => {
    const { answers, first, keys, second, sent } = await signedInTabs()
    const answer = deferred()
    answers.refreshAnswer = () => answer.promise
    const refresh = first.client.session.refresh()
    const outcome = expect(refresh).rejects.toMatchObject({
      code: "session_unavailable",
    })
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    await second.client.session.revoke()
    expect(sent).toHaveLength(2)
    answer.resolve()
    await outcome
    for (const { client } of [first, second])
      await expect(client.session.get()).resolves.toBeUndefined()
    expect(keys.size).toBe(0)
  })

  it.each([
    { code: "session_revoked", hasWorked: true },
    { code: "authentication_failed", hasWorked: false },
    { code: "internal_error", hasWorked: false },
  ])("answered with $code has worked: $hasWorked", async (answer) => {
    const { answers, first } = await signedInTabs()
    answers.revoke = () =>
      new Response(
        JSON.stringify({ error: { code: answer.code, message: "Refused" } }),
        { status: 401 }
      )
    const outcome = await first.client.session.revoke().then(
      () => true,
      () => false
    )
    expect(outcome).toBe(answer.hasWorked)
  })

  it("lets no call through when storage keeps the session", async () => {
    const { answers, first, sent } = await signedInTabs()
    answers.isStorageReadOnly = true
    await expect(first.client.session.revoke()).rejects.toThrow("read-only")
    await expect(approve(first.client)).rejects.toMatchObject({
      code: "session_unavailable",
    })
    await expect(first.client.session.get()).resolves.toBeUndefined()
    expect(first.changed).toHaveBeenCalledOnce()
    expect(sent).toEqual([])
  })
})

it("does not take an older answer of slow storage for a newer one", async () => {
  const { first, second, signIn, storage } = await signedInTabs()
  const reading = deferred()
  const getItem = storage.getItem.bind(storage)
  vi.spyOn(storage, "getItem").mockImplementationOnce(async (key) => {
    const old = await getItem(key)
    await reading.promise
    return old
  })
  const session = second.client.session.get()
  const signingIn = signIn(second.client, sam)
  await new Promise((resolve) => setTimeout(resolve, 20))
  reading.resolve()
  await Promise.all([session, signingIn])
  expect(second.changed).toHaveBeenCalledOnce()
  await expect(first.client.session.get()).resolves.toMatchObject({
    externalSubjectId: sam,
  })
})

describe("the record of an earlier version", () => {
  const earlierName = `linea-user-sdk:https://api.example|${environmentId}`

  async function withEarlierSession() {
    const shared = browser()
    const key = await shared.proofKeys.create()
    shared.values.set(
      earlierName,
      JSON.stringify({
        authorization: null,
        session: {
          accessToken: `lnu_${"z".repeat(32)}`,
          dpopNonce: "z".repeat(32),
          expiresAt: later,
          externalSubjectId: nadia,
          proofKeyId: key.id,
          publicJwk: key.publicJwk,
        },
      })
    )
    return { ...shared, tab: shared.openTab(), earlierKeyId: key.id }
  }

  it("is not read, and goes with its key at the next sign-in", async () => {
    const { earlierKeyId, keys, signIn, tab, values } =
      await withEarlierSession()
    await expect(tab.client.session.get()).resolves.toBeUndefined()
    expect(keys.has(earlierKeyId)).toBe(true)
    await signIn(tab.client, sam)
    expect(values.has(earlierName)).toBe(false)
    expect(keys.has(earlierKeyId)).toBe(false)
    await tab.client.conversations.list()
  })

  it("can be written by an earlier tab without changing the user", async () => {
    const { signIn, tab, values } = await withEarlierSession()
    const written = values.get(earlierName) ?? ""
    await signIn(tab.client, sam)
    values.set(earlierName, written)
    await expect(tab.client.session.get()).resolves.toMatchObject({
      externalSubjectId: sam,
    })
  })

  it("does not fail the sign-in when it cannot be removed", async () => {
    const { proofKeys, signIn, tab } = await withEarlierSession()
    vi.spyOn(proofKeys, "remove").mockRejectedValueOnce(new Error("Locked"))
    await signIn(tab.client, sam)
    await expect(tab.client.session.get()).resolves.toBeDefined()
  })
})

const locksThatRefuse = {
  request: () => Promise.reject(new DOMException("Refused", "SecurityError")),
}

// Two tabs share the locks of the browser. Without those, one client still keeps its own calls apart.
describe.each([
  { how: "in two tabs", tabs: 2, page: {}, locks: globalThis.navigator.locks },
  { how: "in one tab", tabs: 1, page: {}, locks: globalThis.navigator.locks },
  { how: "without Web Locks", tabs: 1, page: {}, locks: undefined },
  { how: "with refused locks", tabs: 1, page: {}, locks: locksThatRefuse },
  { how: "outside a page", tabs: 1, page: undefined, locks: undefined },
])("calls and a refresh, $how", ({ tabs, page, locks }) => {
  const refreshCall = "POST /v1/user-sessions/current/refresh"
  const answered = () => json({ data: [], nextCursor: null })

  async function setUp() {
    const shared = await signedInTabs()
    const refreshing = shared.first.client
    return {
      ...shared,
      refreshing,
      calling: tabs === 2 ? shared.second.client : refreshing,
    }
  }
  beforeEach(() => {
    vi.stubGlobal(
      "document",
      page && Object.assign(new EventTarget(), { visibilityState: "visible" })
    )
    vi.stubGlobal("navigator", { locks })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("sends a call with the new token when the refresh is answered", async () => {
    const { answers, calling, refreshing, sent } = await setUp()
    const answer = deferred()
    answers.refreshAnswer = () => answer.promise
    const refresh = refreshing.session.refresh()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    const call = approve(calling).catch((error: unknown) => error)
    const reading = calling.conversations.list()
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(sent).toHaveLength(1)
    answer.resolve()
    await refresh
    await reading
    await call
    expect(sent).toHaveLength(3)
    await calling.conversations.list()
  })

  it("refreshes when the calls already sent are answered", async () => {
    const { answers, calling, refreshing, sent } = await setUp()
    const answer = deferred()
    answers.respond = async () => {
      await answer.promise
      return answered()
    }
    const reading = calling.conversations.list()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    const refresh = refreshing.session.refresh()
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(sent).toHaveLength(1)
    answer.resolve()
    await reading
    await refresh
    expect(sent.at(-1)?.call).toBe(refreshCall)
  })

  it("does not wait for good for a call that gets no answer", async () => {
    const { answers, calling, refreshing, sent } = await setUp()
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const answer = deferred()
    answers.respond = async () => {
      await answer.promise
      return answered()
    }
    const unanswered = calling.conversations.list()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    const refresh = refreshing.session.refresh()
    await vi.advanceTimersByTimeAsync(4_900)
    expect(sent).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(200)
    await refresh
    expect(sent.at(-1)?.call).toBe(refreshCall)
    // The locks are the browser's, so the next test would wait for it.
    answer.resolve()
    await unanswered
  })

  it("does not send a call that waited too long, and signs nobody out", async () => {
    const { answers, calling, refreshing, second, sent } = await setUp()
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const answer = deferred()
    answers.refreshAnswer = () => answer.promise
    const refresh = refreshing.session.refresh()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    const outcome = expect(approve(calling)).rejects.toMatchObject({
      name: "LineaUserNetworkError",
      cause: { name: "TimeoutError" },
    })
    await vi.advanceTimersByTimeAsync(15_100)
    await outcome
    expect(sent).toHaveLength(1)
    // Late, but it still counts.
    answer.resolve()
    await refresh
    await calling.conversations.list()
    expect(second.changed).not.toHaveBeenCalled()
  })

  it("gives up on a refresh without an answer, so that calls go on", async () => {
    const { answers, calling, refreshing, sent } = await setUp()
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    answers.refreshAnswer = () => new Promise<void>(() => undefined)
    const outcome = expect(refreshing.session.refresh()).rejects.toMatchObject({
      name: "LineaUserNetworkError",
      cause: { name: "TimeoutError" },
    })
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    await vi.advanceTimersByTimeAsync(30_100)
    await outcome
    // Never sent twice, also where the lock was refused.
    expect(sent).toHaveLength(1)
    const before = sent.length
    await calling.conversations.list().catch(() => undefined)
    expect(sent.length).toBeGreaterThan(before)
  })

  it("waits a moment for a cancelled call, which may still reach the API", async () => {
    const { answers, calling, refreshing, sent } = await setUp()
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    answers.respond = () => new Promise<Response>(() => undefined)
    const cancel = new AbortController()
    const call = calling.conversations.list({}, { signal: cancel.signal })
    const outcome = expect(call).rejects.toMatchObject({ name: "AbortError" })
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    cancel.abort()
    await outcome
    // Other calls go on.
    answers.respond = answered
    await calling.conversations.list()
    const refresh = refreshing.session.refresh()
    await realPause()
    await vi.advanceTimersByTimeAsync(1_900)
    await realPause()
    expect(sent).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(200)
    await refresh
    expect(sent.at(-1)?.call).toBe(refreshCall)
  })

  it("forgets a call that is cancelled while it waits", async () => {
    const { answers, calling, refreshing, sent } = await setUp()
    const answer = deferred()
    answers.refreshAnswer = () => answer.promise
    const refresh = refreshing.session.refresh()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    const cancel = new AbortController()
    const call = calling.conversations.list({}, { signal: cancel.signal })
    await new Promise((resolve) => setTimeout(resolve, 10))
    cancel.abort()
    await expect(call).rejects.toMatchObject({ name: "AbortError" })
    answer.resolve()
    await refresh
    expect(sent).toHaveLength(1)
    await refreshing.session.refresh()
    await calling.conversations.list()
  })

  it("does not take a call for one user to the next while it waits", async () => {
    const { answers, calling, refreshing, sent, signIn } = await setUp()
    const answer = deferred()
    answers.refreshAnswer = () => answer.promise
    const refresh = refreshing.session.refresh().catch(() => undefined)
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    const outcome = expect(approve(calling)).rejects.toMatchObject({
      code: "session_expired",
    })
    await signIn(refreshing, sam)
    answer.resolve()
    await refresh
    await outcome
    expect(sent).toHaveLength(1)
  })
})

it("sends one refresh for two tabs that ask together", async () => {
  vi.stubGlobal("document", new EventTarget())
  onTestFinished(() => void vi.unstubAllGlobals())
  const { first, second, sent } = await signedInTabs()
  await Promise.all([
    first.client.session.refresh(),
    second.client.session.refresh(),
  ])
  expect(sent).toHaveLength(1)
})

describe("several tabs that refresh together", () => {
  beforeEach(() => {
    vi.stubGlobal("document", new EventTarget())
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  async function refreshInThreeTabs() {
    const shared = await signedInTabs()
    const third = shared.openTab()
    await third.client.session.get()
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] })
    const answer = deferred()
    shared.answers.refreshAnswer = () => answer.promise
    const clients = [shared.first, shared.second, third].map(
      ({ client }) => client
    )
    const settled: string[] = []
    const refreshes: Promise<unknown>[] = []
    for (const client of clients) {
      refreshes.push(
        client.session.refresh().then(
          () => settled.push("refreshed"),
          (error: Error) => settled.push(error.name)
        )
      )
      await vi.advanceTimersByTimeAsync(1_000)
    }
    await vi.waitFor(() => expect(shared.sent).toHaveLength(1))
    return { ...shared, answer, clients, refreshes, settled }
  }

  it("give up together when the API does not answer", async () => {
    const { refreshes, sent, settled } = await refreshInThreeTabs()
    await vi.advanceTimersByTimeAsync(26_000)
    expect(settled).toEqual([])
    // The first has given up, and the second has its turn shortly before its own limit.
    await vi.advanceTimersByTimeAsync(1_300)
    await vi.waitFor(() => expect(settled).not.toEqual([]))
    await realPause()
    await vi.advanceTimersByTimeAsync(2_000)
    await Promise.all(refreshes)
    expect(settled).toEqual(Array(3).fill("LineaUserNetworkError"))
    // With no time left for an answer, a second request could only lose the session.
    expect(sent).toHaveLength(1)
  })

  it("all use the new session, also when it comes late", async () => {
    const { answer, clients, refreshes, sent, settled } =
      await refreshInThreeTabs()
    await vi.advanceTimersByTimeAsync(25_000)
    answer.resolve()
    await Promise.all(refreshes)
    expect(settled).toEqual(Array(3).fill("refreshed"))
    expect(sent).toHaveLength(1)
    for (const client of clients) await client.conversations.list()
  })
})

it("does not make the users of one server wait for each other", async () => {
  const nadias = await signedInTabs()
  const sams = await signedInTabs()
  nadias.answers.refreshAnswer = () => new Promise<void>(() => undefined)
  void nadias.first.client.session.refresh().catch(() => undefined)
  await vi.waitFor(() => expect(nadias.sent).toHaveLength(1))
  await sams.first.client.conversations.list()
  await sams.first.client.session.refresh()
})
