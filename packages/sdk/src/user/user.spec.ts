import { readFileSync } from "node:fs"
import type { ApprovalRequest } from "@linealabs/protocol/resources"
import { afterEach, describe, expect, it, vi } from "vitest"
import { hangUntilAborted } from "../test-support/hang-until-aborted.js"
import {
  connectionFailureMessages,
  LineaUser,
  LineaUserNetworkError,
  LineaUserProtocolError,
  LineaUserSessionError,
  type LineaUserProofKeyStore,
  type LineaUserStorage,
} from "./index.js"

const environmentId = "app_test"
const conversationId = "10000000-0000-4000-8000-000000000001"
const approvalRequestId = "30000000-0000-4000-8000-000000000003"
const executionId = "40000000-0000-4000-8000-000000000004"
const externalSubjectId = "subject_test"
const state = "s".repeat(43)
const firstNonce = "n".repeat(32)
const sessionNonce = "o".repeat(32)

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  })
}

function apiError(
  code:
    | "proof_invalid"
    | "event_cursor_expired"
    | "approval_request_already_decided"
    | "session_expired"
    | "session_revoked"
    | "session_rotated"
    | "session_refresh_limit_reached",
  status: number,
  headers: Record<string, string> = {}
): Response {
  return jsonResponse({ error: { code, message: code } }, status, headers)
}

function authorizationResponse(
  path: string,
  subject = externalSubjectId
): Response | undefined {
  if (path === "/v1/user-sessions/authorization") {
    return jsonResponse(
      {
        authorizationUrl: `https://identity.example/authorize?state=${state}`,
      },
      201
    )
  }
  if (path === "/v1/user-sessions/exchange") {
    return jsonResponse(
      {
        environmentId,
        externalSubjectId: subject,
        exchangeToken: `lnx_${"e".repeat(32)}`,
        dpopNonce: firstNonce,
        expiresAt: "2099-01-01T00:00:00.000Z",
      },
      201
    )
  }
  if (path === "/v1/user-sessions") {
    return jsonResponse(
      {
        accessToken: `lnu_${"a".repeat(32)}`,
        tokenType: "DPoP",
        dpopNonce: sessionNonce,
        expiresAt: "2099-01-01T00:00:00.000Z",
      },
      201,
      { "DPoP-Nonce": sessionNonce }
    )
  }
  return undefined
}

async function authenticatedClient(
  runtime: (
    path: string,
    init: RequestInit,
    url: URL
  ) => Response | Promise<Response>,
  platform?: {
    storage: LineaUserStorage
    proofKeys: LineaUserProofKeyStore
  },
  subject?: () => string
): Promise<{ client: LineaUser; fetch: ReturnType<typeof vi.fn> }> {
  const resolvedPlatform = platform ?? (await reactNativePlatform())
  const fetch = vi.fn(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(requestUrl(input))
      const path = url.pathname
      const authorization = authorizationResponse(path, subject?.())
      if (authorization) return authorization
      return runtime(path, init ?? {}, url)
    }
  )
  const client = new LineaUser({
    environmentId,
    baseUrl: "https://api.example",
    fetch,
    storage: resolvedPlatform.storage,
    proofKeys: resolvedPlatform.proofKeys,
  })
  await client.session.startAuthorization({
    redirectUri: "https://app.example/callback",
  })
  await client.session.completeAuthorization({
    code: "provider-authorization-code",
    state,
  })
  return { client, fetch }
}

function requestUrl(input: string | URL | Request): string {
  if (typeof input === "string") return input
  return input instanceof URL ? input.toString() : input.url
}

function isUnknownRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function decodeJwtPart(proof: string, index: number): Record<string, unknown> {
  const encoded = proof.split(".")[index]
  if (!encoded) throw new Error("JWT part is missing")
  const base64 = encoded.replaceAll("-", "+").replaceAll("_", "/")
  const parsed: unknown = JSON.parse(atob(base64))
  if (!isUnknownRecord(parsed)) throw new Error("JWT part is not an object")
  return parsed
}

function conversationPage(): Response {
  return jsonResponse({ data: [], nextCursor: null })
}

function event(id: string): string {
  const envelope = {
    id,
    type: "approval_request.created",
    version: 1,
    createdAt: "2026-09-18T00:00:00.000Z",
    environmentId,
    data: { approvalRequestId },
  }
  return `id: ${id}\nevent: approval_request.created\ndata: ${JSON.stringify(envelope)}\n\n`
}

function approvalRequest(): ApprovalRequest {
  return {
    id: approvalRequestId,
    executionId,
    conversationId,
    status: "pending",
    version: 1,
    display: { title: "Approve?" },
    requestedAt: "2026-09-18T00:00:00.000Z",
    expiresAt: null,
    cancelledAt: null,
    decision: null,
  }
}

function deferred<T>(): {
  promise: Promise<T>
  resolve(value: T): void
} {
  let resolvePromise: ((value: T) => void) | undefined
  const promise = new Promise<T>((resolve) => {
    resolvePromise = resolve
  })
  return {
    promise,
    resolve(value) {
      if (!resolvePromise) throw new Error("Deferred promise is unavailable")
      resolvePromise(value)
    },
  }
}

async function reactNativePlatform(): Promise<{
  storage: LineaUserStorage
  proofKeys: LineaUserProofKeyStore
}> {
  const values = new Map<string, string>()
  const keys = new Map<string, CryptoKey>()
  let keySequence = 0
  return {
    storage: {
      async getItem(key) {
        return values.get(key) ?? null
      },
      async setItem(key, value) {
        values.set(key, value)
      },
      async removeItem(key) {
        values.delete(key)
      },
    },
    proofKeys: {
      async create() {
        const pair = await globalThis.crypto.subtle.generateKey(
          { name: "ECDSA", namedCurve: "P-256" },
          false,
          ["sign", "verify"]
        )
        const id = `native-key-${keySequence++}`
        keys.set(id, pair.privateKey)
        return {
          id,
          publicJwk: await globalThis.crypto.subtle.exportKey(
            "jwk",
            pair.publicKey
          ),
        }
      },
      async sign(id, data) {
        const key = keys.get(id)
        if (!key) throw new Error("Native proof key is unavailable")
        return globalThis.crypto.subtle.sign(
          { name: "ECDSA", hash: "SHA-256" },
          key,
          data
        )
      },
      async remove(id) {
        keys.delete(id)
      },
    },
  }
}

describe("browser end-user client", () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  it("keeps private key material out of proofs and creates unique replay IDs", async () => {
    const proofs: string[] = []
    const { client } = await authenticatedClient((_path, init) => {
      proofs.push((init.headers as Record<string, string>).DPoP)
      return conversationPage()
    })
    await client.conversations.list()
    await client.conversations.list()
    const headers = proofs.map((proof) => decodeJwtPart(proof, 0))
    const payloads = proofs.map((proof) => decodeJwtPart(proof, 1))
    expect(headers.every((header) => !("d" in (header.jwk as object)))).toBe(
      true
    )
    expect(payloads[0]?.jti).not.toBe(payloads[1]?.jti)
  })
  it("surfaces proof replay rejection as the stable proof error", async () => {
    const { client } = await authenticatedClient(() =>
      apiError("proof_invalid", 401)
    )
    await expect(client.conversations.list()).rejects.toMatchObject({
      name: "LineaUserApiError",
      code: "proof_invalid",
      status: 401,
    })
  })
  it("retries a nonce challenge once with a fresh proof", async () => {
    const proofs: string[] = []
    const challengedNonce = "r".repeat(32)
    let attempts = 0
    const { client } = await authenticatedClient((_path, init) => {
      proofs.push((init.headers as Record<string, string>).DPoP)
      attempts += 1
      return attempts === 1
        ? apiError("proof_invalid", 401, { "DPoP-Nonce": challengedNonce })
        : conversationPage()
    })
    await expect(client.conversations.list()).resolves.toEqual({
      data: [],
      nextCursor: null,
    })
    expect(proofs).toHaveLength(2)
    expect(decodeJwtPart(proofs[1] ?? "", 1).nonce).toBe(challengedNonce)
    expect(decodeJwtPart(proofs[0] ?? "", 1).jti).not.toBe(
      decodeJwtPart(proofs[1] ?? "", 1).jti
    )
  })
  it("rejects expired local sessions before sending a request", async () => {
    const runtime: (path: string, init: RequestInit) => Response = vi.fn(() =>
      conversationPage()
    )
    const { client } = await authenticatedClient(runtime)
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2100-01-01T00:00:00.000Z"))
    await expect(client.conversations.list()).rejects.toMatchObject({
      code: "session_expired",
    })
    expect(runtime).not.toHaveBeenCalled()
  })
  it("rejects invalid input through the returned promise instead of throwing", async () => {
    const runtime: (path: string, init: RequestInit) => Response = vi.fn(() =>
      conversationPage()
    )
    const { client } = await authenticatedClient(runtime)
    const result = client.conversations.create({
      workflowId: "50000000-0000-4000-8000-000000000005",
      title: "",
    })
    await expect(result).rejects.toBeInstanceOf(Error)
    expect(runtime).not.toHaveBeenCalled()
  })
  it("surfaces terminal conflicts as stable API errors", async () => {
    const { client } = await authenticatedClient(() =>
      apiError("approval_request_already_decided", 409)
    )
    await expect(
      client.approvalRequests.decide(approvalRequestId, {
        decision: "approved",
      })
    ).rejects.toMatchObject({
      name: "LineaUserApiError",
      code: "approval_request_already_decided",
      status: 409,
    })
  })
  it("returns who decided, and keeps decisions that name no decider", async () => {
    const decision = {
      id: "50000000-0000-4000-8000-000000000005",
      outcome: "approved",
      reason: "human",
      comment: null,
      decidedAt: "2026-09-18T00:00:00.000Z",
    }
    const bodies = [
      decision,
      {
        ...decision,
        decidedBy: "policy",
        policyGrantId: "grant_123",
        policyVersion: "v1",
      },
    ]
    const { client } = await authenticatedClient(() =>
      jsonResponse(bodies.shift(), 201)
    )
    const plain = await client.approvalRequests.decide(approvalRequestId, {
      decision: "approved",
    })
    expect(plain.decidedBy).toBeUndefined()
    await expect(
      client.approvalRequests.decide(approvalRequestId, {
        decision: "approved",
      })
    ).resolves.toMatchObject({
      decidedBy: "policy",
      policyGrantId: "grant_123",
      policyVersion: "v1",
    })
  })
  it("retries an ambiguous mutation with the same idempotency key", async () => {
    const idempotencyKeys: string[] = []
    let attempts = 0
    const { client } = await authenticatedClient((_path, init) => {
      idempotencyKeys.push(
        (init.headers as Record<string, string>)["Idempotency-Key"] ?? ""
      )
      attempts += 1
      if (attempts === 1) throw new TypeError("connection lost")
      return jsonResponse(
        {
          id: "50000000-0000-4000-8000-000000000005",
          outcome: "approved",
          reason: "human",
          comment: null,
          decidedAt: "2026-09-18T00:00:00.000Z",
        },
        201
      )
    })
    await expect(
      client.approvalRequests.decide(approvalRequestId, {
        decision: "approved",
      })
    ).resolves.toMatchObject({ outcome: "approved" })
    expect(idempotencyKeys).toHaveLength(2)
    expect(idempotencyKeys[0]).toBe(idempotencyKeys[1])
  })
  describe("caller-supplied idempotency keys", () => {
    const resourceEnvironmentId = "80000000-0000-4000-8000-000000000008"
    const resourceSubjectId = "90000000-0000-4000-8000-000000000009"
    const decision = {
      id: "50000000-0000-4000-8000-000000000005",
      outcome: "approved",
      reason: "human",
      comment: null,
      decidedAt: "2026-09-18T00:00:00.000Z",
    }
    const projection = {
      id: conversationId,
      environmentId: resourceEnvironmentId,
      workflowId: "50000000-0000-4000-8000-000000000005",
      externalSubjectId: resourceSubjectId,
      externalThreadKey: null,
      title: null,
      metadata: {},
      environment: "production",
      status: "active",
      lastActivityAt: "2026-09-18T00:00:00.000Z",
      createdAt: "2026-09-18T00:00:00.000Z",
      updatedAt: "2026-09-18T00:00:00.000Z",
    }
    const message = {
      id: "20000000-0000-4000-8000-000000000002",
      conversationId,
      clientMessageId: null,
      executionId: null,
      respondsToMessageId: null,
      sequence: 1,
      role: "user",
      content: "Ship it",
      createdAt: "2026-09-18T00:00:00.000Z",
    }
    const startedExecution = {
      id: executionId,
      environmentId: resourceEnvironmentId,
      workflowId: "50000000-0000-4000-8000-000000000005",
      externalSubjectId: resourceSubjectId,
      conversationId,
      status: "running",
      output: null,
      error: null,
      createdAt: "2026-09-18T00:00:00.000Z",
      startedAt: "2026-09-18T00:00:01.000Z",
      completedAt: null,
    }
    const calls = [
      [
        "createConversation",
        (client: LineaUser, options?: { idempotencyKey?: string }) =>
          client.conversations.create(
            {
              workflowId: "50000000-0000-4000-8000-000000000005",
              metadata: {},
            },
            options
          ),
      ],
      [
        "sendMessage",
        (client: LineaUser, options?: { idempotencyKey?: string }) =>
          client.messages.create(
            conversationId,
            { content: "Ship it" },
            options
          ),
      ],
      [
        "startExecution",
        (client: LineaUser, options?: { idempotencyKey?: string }) =>
          client.executions.start(
            {
              workflowId: "50000000-0000-4000-8000-000000000005",
              conversationId,
              input: {},
            },
            options
          ),
      ],
      [
        "decide",
        (client: LineaUser, options?: { idempotencyKey?: string }) =>
          client.approvalRequests.decide(
            approvalRequestId,
            { decision: "approved" },
            options
          ),
      ],
    ] as const

    function respond(path: string): Response {
      if (path.endsWith("/decisions")) return jsonResponse(decision, 201)
      if (path.endsWith("/messages")) return jsonResponse(message, 201)
      if (path.endsWith("/executions")) {
        return jsonResponse(startedExecution, 201)
      }
      return jsonResponse(projection, 201)
    }

    it.each(calls)("%s sends the key the caller supplied", async (_, call) => {
      const keys: (string | undefined)[] = []
      const { client } = await authenticatedClient((path, init) => {
        keys.push((init.headers as Record<string, string>)["Idempotency-Key"])
        return respond(path)
      })
      await call(client, { idempotencyKey: "caller-key-1" })
      expect(keys).toEqual(["caller-key-1"])
    })
    it.each(calls)(
      "%s still generates a fresh key per call by default",
      async (_, call) => {
        const keys: (string | undefined)[] = []
        const { client } = await authenticatedClient((path, init) => {
          keys.push((init.headers as Record<string, string>)["Idempotency-Key"])
          return respond(path)
        })
        await call(client)
        await call(client, {})
        expect(keys).toHaveLength(2)
        expect(keys[0]).toBeTruthy()
        expect(keys[1]).toBeTruthy()
        expect(keys[0]).not.toBe(keys[1])
      }
    )
    it("newIdempotencyKey draws from the crypto the client was given", () => {
      const getRandomValues = vi.fn((array: Uint8Array<ArrayBuffer>) =>
        globalThis.crypto.getRandomValues(array)
      )
      const client = new LineaUser({
        environmentId,
        baseUrl: "https://api.example",
        fetch: vi.fn(),
        crypto: {
          subtle: globalThis.crypto.subtle,
          getRandomValues,
        } as unknown as Crypto,
      })
      const first = client.newIdempotencyKey()
      expect(first).toBeTruthy()
      expect(client.newIdempotencyKey()).not.toBe(first)
      expect(getRandomValues).toHaveBeenCalledTimes(2)
    })
    it("keeps a caller-supplied key when the first attempt is lost", async () => {
      const keys: (string | undefined)[] = []
      const { client } = await authenticatedClient((path, init) => {
        keys.push((init.headers as Record<string, string>)["Idempotency-Key"])
        if (keys.length === 1) throw new TypeError("connection lost")
        return respond(path)
      })
      await client.approvalRequests.decide(
        approvalRequestId,
        { decision: "approved" },
        { idempotencyKey: "caller-key-2" }
      )
      expect(keys).toEqual(["caller-key-2", "caller-key-2"])
    })
  })
  it("revokes and removes opaque session state", async () => {
    const { client } = await authenticatedClient(
      () => new Response(null, { status: 204 })
    )
    await client.session.revoke()
    expect(await client.session.get()).toBeUndefined()
    await expect(client.conversations.list()).rejects.toMatchObject({
      code: "session_unavailable",
    })
  })
  it("does not restore a cleared session from a concurrent nonce update", async () => {
    const platform = await reactNativePlatform()
    const writeStarted = deferred<void>()
    const continueWrite = deferred<void>()
    let pauseNextWrite = false
    const storage: LineaUserStorage = {
      getItem: (key) => platform.storage.getItem(key),
      removeItem: (key) => platform.storage.removeItem(key),
      async setItem(key, value) {
        if (pauseNextWrite) {
          pauseNextWrite = false
          writeStarted.resolve()
          await continueWrite.promise
        }
        await platform.storage.setItem(key, value)
      },
    }
    const successfulResponse = deferred<Response>()
    const terminalResponse = deferred<Response>()
    const successfulRequestSent = deferred<void>()
    let request = 0
    const { client } = await authenticatedClient(
      () => {
        if (request++ > 0) return terminalResponse.promise
        successfulRequestSent.resolve()
        return successfulResponse.promise
      },
      { storage, proofKeys: platform.proofKeys }
    )
    pauseNextWrite = true
    const successfulRequest = client.conversations.list()
    await successfulRequestSent.promise
    const terminalRequest = client.conversations.list()
    successfulResponse.resolve(
      jsonResponse({ data: [], nextCursor: null }, 200, {
        "DPoP-Nonce": "q".repeat(32),
      })
    )
    await writeStarted.promise
    terminalResponse.resolve(apiError("session_revoked", 401))
    continueWrite.resolve()
    await expect(successfulRequest).resolves.toEqual({
      data: [],
      nextCursor: null,
    })
    await expect(terminalRequest).rejects.toMatchObject({
      code: "session_revoked",
    })
    await expect(client.session.get()).resolves.toBeUndefined()
  })
  it("removes an old proof key without clearing a replacement session", async () => {
    const platform = await reactNativePlatform()
    const revokeStarted = deferred<void>()
    const revokeResponse = deferred<Response>()
    const remove = vi.fn((id: string) => platform.proofKeys.remove(id))
    const proofKeys: LineaUserProofKeyStore = {
      create: () => platform.proofKeys.create(),
      sign: (id, data) => platform.proofKeys.sign(id, data),
      remove,
    }
    const { client } = await authenticatedClient(
      (path) => {
        if (path !== "/v1/user-sessions/current") {
          throw new Error(`Unexpected ${path}`)
        }
        revokeStarted.resolve()
        return revokeResponse.promise
      },
      { storage: platform.storage, proofKeys }
    )
    const revoking = client.session.revoke()
    await revokeStarted.promise
    await client.session.startAuthorization({
      redirectUri: "linea-app://callback",
    })
    await client.session.completeAuthorization({
      code: "replacement-provider-code",
      state,
    })
    revokeResponse.resolve(new Response(null, { status: 204 }))
    await revoking
    await expect(client.session.get()).resolves.toMatchObject({
      environmentId,
      externalSubjectId,
    })
    expect(remove).toHaveBeenCalledWith("native-key-0")
    expect(remove).not.toHaveBeenCalledWith("native-key-1")
  })
  it("ignores fields that a newer API adds to responses and errors", async () => {
    let status = 200
    const { client } = await authenticatedClient(() =>
      status === 200
        ? jsonResponse({
            data: [],
            nextCursor: null,
            total: 0,
          })
        : jsonResponse(
            {
              error: {
                code: "resource_not_found",
                message: "Conversation not found",
                helpUrl: "https://example.com",
              },
            },
            status
          )
    )
    await expect(client.conversations.list()).resolves.toEqual({
      data: [],
      nextCursor: null,
    })
    status = 404
    await expect(client.conversations.list()).rejects.toMatchObject({
      code: "resource_not_found",
      message: "Conversation not found",
    })
  })
  it("says the session expired when it ends while a request is being signed", async () => {
    const platform = await reactNativePlatform()
    const { client } = await authenticatedClient(
      () => apiError("session_expired", 401),
      platform
    )
    const signing = deferred<void>()
    const reachedSigning = deferred<void>()
    const { proofKeys } = platform
    const sign = proofKeys.sign.bind(proofKeys)
    vi.spyOn(platform.proofKeys, "sign").mockImplementationOnce(
      async (id, data) => {
        reachedSigning.resolve()
        await signing.promise
        return sign(id, data)
      }
    )
    const reading = client.conversations.list()
    const outcome = expect(reading).rejects.toMatchObject({
      name: "LineaUserSessionError",
      code: "session_expired",
    })
    await reachedSigning.promise
    await expect(client.conversations.list()).rejects.toMatchObject({
      code: "session_expired",
    })
    signing.resolve()
    await outcome
  })
  it("reports a signing failure as it is while the session is still there", async () => {
    const platform = await reactNativePlatform()
    const { client } = await authenticatedClient(conversationPage, platform)
    vi.spyOn(platform.proofKeys, "sign").mockRejectedValueOnce(
      new Error("Keystore is locked")
    )
    await expect(client.conversations.list()).rejects.toThrow(
      "Keystore is locked"
    )
    await expect(client.session.get()).resolves.toBeDefined()
  })
  describe("when someone else signs in", () => {
    async function setUp(runtime: () => Response | Promise<Response>) {
      let subject = externalSubjectId
      const { client } = await authenticatedClient(
        runtime,
        undefined,
        () => subject
      )
      return {
        client,
        signInAs: async (next: string) => {
          subject = next
          await client.session.startAuthorization({
            redirectUri: "https://app.example/callback",
          })
          await client.session.completeAuthorization({
            code: "provider-authorization-code",
            state,
          })
        },
      }
    }
    it("announces a different user, but not the same one signing in again", async () => {
      const { client, signInAs } = await setUp(() =>
        apiError("session_expired", 401)
      )
      const changed = vi.fn()
      const stop = client.session.onUserChange(changed)
      await signInAs(externalSubjectId)
      await expect(client.conversations.list()).rejects.toThrow()
      await expect(client.session.get()).resolves.toBeUndefined()
      await signInAs(externalSubjectId)
      expect(changed).not.toHaveBeenCalled()
      await signInAs("subject_other")
      expect(changed).toHaveBeenCalledTimes(1)
      stop()
      await signInAs(externalSubjectId)
      expect(changed).toHaveBeenCalledTimes(1)
    })
    it("announces a sign-out before the API answers, and whoever signs in next", async () => {
      const revoked = deferred<Response>()
      const { client, signInAs } = await setUp(() => revoked.promise)
      const changed = vi.fn()
      client.session.onUserChange(changed)
      const signingOut = client.session.revoke()
      await Promise.resolve()
      expect(changed).toHaveBeenCalledTimes(1)
      // The session is over for everything but the sign-out itself.
      await expect(client.session.get()).resolves.toBeUndefined()
      await expect(client.conversations.list()).rejects.toMatchObject({
        code: "session_unavailable",
      })
      revoked.resolve(new Response(null, { status: 204 }))
      await signingOut
      await expect(client.session.revoke()).rejects.toMatchObject({
        code: "session_unavailable",
      })
      expect(changed).toHaveBeenCalledTimes(1)
      await signInAs(externalSubjectId)
      expect(changed).toHaveBeenCalledTimes(2)
      await expect(client.session.get()).resolves.toBeDefined()
    })
    it("does not send one user's retry as the other user", async () => {
      const first = deferred<Response>()
      const sent: string[] = []
      const { client, signInAs } = await setUp(() => {
        sent.push("call")
        return first.promise
      })
      const deciding = client.approvalRequests.decide(approvalRequestId, {
        decision: "approved",
      })
      const outcome = expect(deciding).rejects.toMatchObject({
        code: "session_expired",
      })
      await vi.waitFor(() => expect(sent).toHaveLength(1))
      await signInAs("subject_other")
      first.resolve(
        jsonResponse({ error: { code: "internal_error", message: "" } }, 503)
      )
      await outcome
      expect(sent).toHaveLength(1)
    })
  })
  it("closes the connection when the reader stops at the connected update", async () => {
    const cancelled = vi.fn()
    const { client } = await authenticatedClient(
      () =>
        new Response(new ReadableStream({ cancel: cancelled }), {
          headers: { "content-type": "text/event-stream" },
        })
    )
    for await (const update of client.events.stream()) {
      expect(update.kind).toBe("connected")
      break
    }
    expect(cancelled).toHaveBeenCalledTimes(1)
  })
  it("rejects malformed errors without exposing untrusted response fields", async () => {
    const { client } = await authenticatedClient(() =>
      jsonResponse(
        { error: { code: "made_up", message: { secret: true } } },
        400
      )
    )
    await expect(client.conversations.list()).rejects.toBeInstanceOf(
      LineaUserProtocolError
    )
  })
  it("ignores fields that a newer API adds to an event", async () => {
    const { client } = await authenticatedClient(
      () =>
        new Response(
          event("event_1").replace('"version":1', '"version":1,"trace":"t1"'),
          { headers: { "content-type": "text/event-stream" } }
        )
    )
    const events = client.events.stream()
    await events.next()
    const received = await events.next()
    expect(received.value).toMatchObject({
      kind: "event",
      event: { id: "event_1" },
    })
    expect(JSON.stringify(received)).not.toContain("t1")
    await events.return(undefined)
  })
  it("skips events it does not know and resumes after them", async () => {
    const lastEventIds: (string | undefined)[] = []
    const { client } = await authenticatedClient((_path, init) => {
      const headers = init.headers as Record<string, string>
      lastEventIds.push(headers["Last-Event-ID"])
      const events = event("event_1").replaceAll(
        "approval_request.created",
        "approval_request.escalated"
      )
      return new Response(
        lastEventIds.length === 1 ? events : event("event_2"),
        { headers: { "content-type": "text/event-stream" } }
      )
    })
    const kinds: string[] = []
    for await (const update of client.events.stream({ reconnectDelayMs: 0 })) {
      kinds.push(update.kind === "event" ? update.event.id : update.kind)
      if (update.kind === "event") break
    }
    expect(kinds).toEqual(["connected", "reconnecting", "connected", "event_2"])
    expect(lastEventIds).toEqual([undefined, "event_1"])
  })
  it("reconnects with Last-Event-ID and fresh DPoP proof", async () => {
    const eventHeaders: Record<string, string>[] = []
    let connection = 0
    const { client } = await authenticatedClient((path, init) => {
      if (path !== "/v1/user/events") throw new Error(`Unexpected ${path}`)
      eventHeaders.push(init.headers as Record<string, string>)
      connection += 1
      return new Response(event(`event_${connection}`), {
        headers: { "content-type": "text/event-stream" },
      })
    })
    const stream = client.events.stream({ reconnectDelayMs: 0 })
    expect((await stream.next()).value).toEqual({ kind: "connected" })
    expect((await stream.next()).value).toMatchObject({
      kind: "event",
      event: { id: "event_1" },
    })
    expect((await stream.next()).value).toEqual({ kind: "reconnecting" })
    expect((await stream.next()).value).toEqual({ kind: "connected" })
    expect((await stream.next()).value).toMatchObject({
      kind: "event",
      event: { id: "event_2" },
    })
    expect(eventHeaders[1]?.["Last-Event-ID"]).toBe("event_1")
    expect(decodeJwtPart(eventHeaders[0]?.DPoP ?? "", 1).jti).not.toBe(
      decodeJwtPart(eventHeaders[1]?.DPoP ?? "", 1).jti
    )
    await stream.return(undefined)
  })
  it("reconciles pending approvals before dropping an expired cursor", async () => {
    const eventHeaders: Record<string, string>[] = []
    let approvalListUrl: URL | undefined
    let connection = 0
    const { client } = await authenticatedClient((path, init, url) => {
      if (path === "/v1/user/approval-requests") {
        approvalListUrl = url
        return jsonResponse({ data: [approvalRequest()], nextCursor: null })
      }
      if (path !== "/v1/user/events") throw new Error(`Unexpected ${path}`)
      eventHeaders.push(init.headers as Record<string, string>)
      connection += 1
      if (connection === 1) {
        return new Response(event("event_1"), {
          headers: { "content-type": "text/event-stream" },
        })
      }
      if (connection === 2) return apiError("event_cursor_expired", 410)
      return new Response(event("event_2"), {
        headers: { "content-type": "text/event-stream" },
      })
    })
    const stream = client.events.stream({ conversationId, reconnectDelayMs: 0 })
    await stream.next()
    await stream.next()
    await stream.next()
    expect((await stream.next()).value).toEqual({
      kind: "reconciled",
      approvalRequests: [approvalRequest()],
    })
    expect((await stream.next()).value).toEqual({ kind: "connected" })
    expect((await stream.next()).value).toMatchObject({
      kind: "event",
      event: { id: "event_2" },
    })
    expect(eventHeaders[1]?.["Last-Event-ID"]).toBe("event_1")
    expect(eventHeaders[2]?.["Last-Event-ID"]).toBeUndefined()
    expect(approvalListUrl?.searchParams.get("conversationId")).toBe(
      conversationId
    )
    await stream.return(undefined)
  })
  it("says why a polled Connection authorization failed", async () => {
    const authorizationId = "60000000-0000-4000-8000-000000000006"
    const { client } = await authenticatedClient(() =>
      jsonResponse({
        id: authorizationId,
        provider: "test",
        scopes: ["profile"],
        status: "failed",
        failureReason: "consent_denied",
        connectionId: null,
        createdAt: "2026-09-18T00:00:00.000Z",
        expiresAt: "2026-09-18T00:05:00.000Z",
        completedAt: "2026-09-18T00:01:00.000Z",
      })
    )
    const authorization =
      await client.connections.getAuthorization(authorizationId)
    expect(authorization.failureReason).toBe("consent_denied")
    expect(connectionFailureMessages.consent_denied).toMatch(/access/)
  })
  it("starts, lists, inspects, and revokes Connections", async () => {
    const connectionId = "50000000-0000-4000-8000-000000000005"
    const authorizationId = "60000000-0000-4000-8000-000000000006"
    const connection = {
      id: connectionId,
      provider: "test",
      providerAccountId: "account-one",
      accountLabel: "Test Account",
      ownership: "personal",
      authorizationKind: "delegated_user",
      status: "active",
      scopes: ["profile"],
      credentialVersion: 1,
      createdAt: "2026-09-18T00:00:00.000Z",
      updatedAt: "2026-09-18T00:00:00.000Z",
      revokedAt: null,
    }
    const { client } = await authenticatedClient((path, init, url) => {
      if (path === "/v1/user/connections/authorizations") {
        return jsonResponse(
          {
            authorizationId,
            authorizationUrl: "https://provider.example/authorize",
          },
          201
        )
      }
      if (path === `/v1/user/connections/authorizations/${authorizationId}`) {
        return jsonResponse({
          id: authorizationId,
          provider: "test",
          scopes: ["profile"],
          status: "succeeded",
          connectionId,
          createdAt: "2026-09-18T00:00:00.000Z",
          expiresAt: "2026-09-18T00:05:00.000Z",
          completedAt: "2026-09-18T00:01:00.000Z",
        })
      }
      if (path === "/v1/user/connections") {
        return jsonResponse(
          url.searchParams.has("limit")
            ? { data: [connection], nextCursor: null }
            : { data: [connection] }
        )
      }
      if (path === `/v1/user/connections/${connectionId}/authorizations`) {
        return jsonResponse(
          {
            authorizationId,
            authorizationUrl: "https://provider.example/upgrade",
          },
          201
        )
      }
      if (path === `/v1/user/connections/${connectionId}/uses`) {
        return jsonResponse({
          data: [
            {
              id: "70000000-0000-4000-8000-000000000007",
              connectionId,
              executionId,
              actionIntentId: null,
              operation: "deterministic.read",
              classification: "read",
              outcome: "succeeded",
              occurredAt: "2026-09-18T00:02:00.000Z",
            },
          ],
          nextCursor: null,
        })
      }
      if (path === `/v1/user/connections/${connectionId}`) {
        return jsonResponse(
          init.method === "DELETE"
            ? {
                ...connection,
                status: "revoked",
                updatedAt: "2026-09-18T00:01:00.000Z",
                revokedAt: "2026-09-18T00:01:00.000Z",
              }
            : connection
        )
      }
      throw new Error(`Unexpected request: ${path}`)
    })
    await expect(
      client.connections.startAuthorization({
        provider: "test",
        returnUri: "https://app.example/connections/callback",
      })
    ).resolves.toMatchObject({
      authorizationUrl: "https://provider.example/authorize",
    })
    await expect(client.connections.list()).resolves.toEqual({
      data: [connection],
    })
    await expect(client.connections.list({ limit: 1 })).resolves.toEqual({
      data: [connection],
      nextCursor: null,
    })
    await expect(
      client.connections.getAuthorization(authorizationId)
    ).resolves.toMatchObject({ status: "succeeded", connectionId })
    await expect(client.connections.get(connectionId)).resolves.toEqual(
      connection
    )
    await expect(
      client.connections.startScopeUpgrade(connectionId, {
        returnUri: "https://app.example/connections/callback",
        scopes: ["profile", "write"],
      })
    ).resolves.toMatchObject({
      authorizationUrl: "https://provider.example/upgrade",
    })
    await expect(
      client.connections.listUses(connectionId)
    ).resolves.toMatchObject({
      data: [
        expect.objectContaining({
          operation: "deterministic.read",
          outcome: "succeeded",
        }),
      ],
    })
    await expect(
      client.connections.revoke(connectionId)
    ).resolves.toMatchObject({
      id: connectionId,
      status: "revoked",
    })
  })
  it("lists pending Action Intents through the bounded user contract", async () => {
    const actionIntent = {
      id: "70000000-0000-4000-8000-000000000007",
      executionId,
      connectionId: "50000000-0000-4000-8000-000000000005",
      operation: "deterministic.update",
      display: { title: "Update resource" },
      approvalRequest: {
        id: approvalRequestId,
        expiresAt: "2026-09-18T00:15:00.000Z",
      },
      createdAt: "2026-09-18T00:00:00.000Z",
    }
    const { client } = await authenticatedClient((path) => {
      if (path === "/v1/user/action-intents") {
        return jsonResponse({ data: [actionIntent], nextCursor: null })
      }
      throw new Error(`Unexpected request: ${path}`)
    })
    await expect(client.pendingActionIntents.list()).resolves.toEqual({
      data: [actionIntent],
      nextCursor: null,
    })
  })
  it("lists only the bounded End-User audit projection", async () => {
    const auditEvent = {
      id: "10000000-0000-4000-8000-000000000001",
      type: "connection.revoked",
      connectionId: "50000000-0000-4000-8000-000000000005",
      actionIntentId: null,
      decisionId: null,
      provider: "github",
      operation: null,
      digest: null,
      outcome: "revoked",
      display: null,
      occurredAt: "2026-09-20T00:00:00.000Z",
    }
    const { client } = await authenticatedClient((_path, _init, url) => {
      if (url.pathname === "/v1/user/audit-events") {
        expect(url.searchParams.get("limit")).toBe("10")
        return jsonResponse({ data: [auditEvent], nextCursor: null })
      }
      throw new Error(`Unexpected request: ${url.pathname}`)
    })
    await expect(client.auditEvents.list({ limit: 10 })).resolves.toEqual({
      data: [auditEvent],
      nextCursor: null,
    })
  })
})

describe("stored end-user state", () => {
  it("holds only fields the README names", async () => {
    const platform = await reactNativePlatform()
    const records: unknown[] = []
    await authenticatedClient(() => jsonResponse({}), {
      ...platform,
      storage: {
        ...platform.storage,
        setItem: async (key, value) => {
          records.push(JSON.parse(value))
          await platform.storage.setItem(key, value)
        },
      },
    })
    const fields = records
      .flatMap((record) => Object.values(isUnknownRecord(record) ? record : {}))
      .flatMap((half) => (isUnknownRecord(half) ? Object.keys(half) : []))
    const section = readFileSync(
      new URL("../../README.md", import.meta.url),
      "utf8"
    )
      .split("### What the browser stores")[1]
      ?.split("\n### ")[0]

    expect(fields).toContain("accessToken")
    for (const field of fields) expect(section).toContain(`\`${field}\``)
  })
})

describe("React Native end-user client", () => {
  it("uses injected platform Fetch and Web Crypto without Node APIs", async () => {
    const runtime: (path: string, init: RequestInit) => Response = vi.fn(() =>
      conversationPage()
    )
    const fetch = vi.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const path = new URL(requestUrl(input)).pathname
        return authorizationResponse(path) ?? runtime(path, init ?? {})
      }
    )
    const client = new LineaUser({
      environmentId,
      baseUrl: "https://api.example",
      fetch,
      crypto: globalThis.crypto,
      ...(await reactNativePlatform()),
    })
    await client.session.startAuthorization({
      redirectUri: "linea-app://callback",
    })
    await client.session.completeAuthorization({
      code: "provider-authorization-code",
      state,
    })
    await expect(client.conversations.list()).resolves.toEqual({
      data: [],
      nextCursor: null,
    })
    expect(runtime).toHaveBeenCalledOnce()
  })
  it("retains authorization and proof-bound sessions across cold starts", async () => {
    const platform = await reactNativePlatform()
    const fetch = vi.fn(async (input: string | URL | Request) => {
      const path = new URL(requestUrl(input)).pathname
      return authorizationResponse(path) ?? conversationPage()
    })
    const options = {
      environmentId,
      baseUrl: "https://api.example",
      fetch,
      crypto: globalThis.crypto,
      storage: platform.storage,
      proofKeys: platform.proofKeys,
    }
    await new LineaUser(options).session.startAuthorization({
      redirectUri: "linea-app://callback",
    })
    await new LineaUser(options).session.completeAuthorization({
      code: "provider-authorization-code",
      state,
    })
    const restored = new LineaUser(options)
    await expect(restored.conversations.list()).resolves.toEqual({
      data: [],
      nextCursor: null,
    })
    await expect(restored.session.get()).resolves.toMatchObject({
      environmentId,
      externalSubjectId,
    })
  })
})

describe("end-user client abort, deadline and retry", () => {
  const connectionId = "50000000-0000-4000-8000-000000000005"
  const transient = (status: number, headers: Record<string, string> = {}) =>
    apiError("session_revoked", status, headers)
  const decision = () =>
    jsonResponse(
      {
        id: "50000000-0000-4000-8000-000000000005",
        outcome: "approved",
        reason: "human",
        comment: null,
        decidedAt: "2026-09-18T00:00:00.000Z",
      },
      201
    )

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  // DPoP signing resolves on the real event loop, so fake only timers and the clock, and wait for each attempt before advancing.
  function fakeTimers(): void {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] })
  }
  const tick = () => new Promise<void>((resolve) => setImmediate(resolve))
  async function afterAttempt(
    attempts: () => number,
    expected: number,
    advanceMs: number
  ): Promise<void> {
    // Bounded by real time, not by a tick count: signing takes as long as the machine needs.
    const giveUpAt = performance.now() + 10_000
    while (attempts() < expected && performance.now() < giveUpAt) await tick()
    expect(attempts()).toBe(expected)
    await tick()
    await vi.advanceTimersByTimeAsync(advanceMs)
  }

  async function settle(promise: Promise<unknown>): Promise<unknown> {
    return promise.then(
      () => undefined,
      (error: unknown) => error
    )
  }

  it("retries a read after a dropped connection and gives up after three attempts", async () => {
    let attempts = 0
    const { client } = await authenticatedClient(() => {
      attempts += 1
      if (attempts === 1) throw new TypeError("connection lost")
      return conversationPage()
    })
    fakeTimers()
    const pending = client.conversations.list()
    await afterAttempt(() => attempts, 1, 100)
    await expect(pending).resolves.toEqual({ data: [], nextCursor: null })
    expect(attempts).toBe(2)

    vi.useRealTimers()
    attempts = 0
    const { client: offline } = await authenticatedClient(() => {
      attempts += 1
      throw new TypeError("connection lost")
    })
    fakeTimers()
    const failure = settle(offline.conversations.list())
    await afterAttempt(() => attempts, 1, 100)
    await afterAttempt(() => attempts, 2, 200)
    expect(await failure).toBeInstanceOf(LineaUserNetworkError)
    expect(attempts).toBe(3)
  })

  it("retries a read on 429 and 503 and waits for Retry-After", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0)
    const statuses = [429, 503]
    const times: number[] = []
    const { client } = await authenticatedClient(() => {
      times.push(Date.now())
      const status = statuses.shift()
      return status === undefined
        ? conversationPage()
        : transient(status, status === 429 ? { "Retry-After": "2" } : {})
    })
    fakeTimers()
    const pending = client.conversations.list()
    await afterAttempt(() => times.length, 1, 2_000)
    await afterAttempt(() => times.length, 2, 100)
    await expect(pending).resolves.toEqual({ data: [], nextCursor: null })
    expect(times).toHaveLength(3)
    expect((times[1] ?? 0) - (times[0] ?? 0)).toBe(2_000)
    // Random is pinned to 0, so the second backoff (200 ms base) lands on its 100 ms floor.
    expect((times[2] ?? 0) - (times[1] ?? 0)).toBe(100)
  })

  it("does not retry before Retry-After has passed", async () => {
    let attempts = 0
    const { client } = await authenticatedClient(() => {
      attempts += 1
      return attempts === 1
        ? transient(429, { "Retry-After": "2" })
        : conversationPage()
    })
    fakeTimers()
    const pending = client.conversations.list()
    await afterAttempt(() => attempts, 1, 1_999)
    await tick()
    expect(attempts).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    await pending
    expect(attempts).toBe(2)
  })

  it("surfaces the last error after three attempts and never retries other statuses", async () => {
    let attempts = 0
    const { client } = await authenticatedClient(() => {
      attempts += 1
      return transient(503)
    })
    fakeTimers()
    const exhausted = settle(client.conversations.list())
    await afterAttempt(() => attempts, 1, 100)
    await afterAttempt(() => attempts, 2, 200)
    expect(await exhausted).toMatchObject({
      name: "LineaUserApiError",
      status: 503,
    })
    expect(attempts).toBe(3)

    vi.useRealTimers()
    attempts = 0
    const { client: missing } = await authenticatedClient(() => {
      attempts += 1
      return apiError("proof_invalid", 400)
    })
    await expect(missing.conversations.list()).rejects.toMatchObject({
      status: 400,
    })
    expect(attempts).toBe(1)
  })

  it("never retries a write that carries no idempotency key", async () => {
    let attempts = 0
    const { client } = await authenticatedClient(() => {
      attempts += 1
      throw new TypeError("connection lost")
    })
    await expect(client.connections.revoke(connectionId)).rejects.toMatchObject(
      {
        name: "LineaUserNetworkError",
      }
    )
    expect(attempts).toBe(1)

    attempts = 0
    const { client: unavailable } = await authenticatedClient(() => {
      attempts += 1
      return transient(503)
    })
    await expect(
      unavailable.connections.revoke(connectionId)
    ).rejects.toMatchObject({ status: 503 })
    expect(attempts).toBe(1)
  })

  it("retries a keyed write on 503 with the same key and a fresh proof", async () => {
    const keys: string[] = []
    const proofs: string[] = []
    const { client } = await authenticatedClient((_path, init) => {
      const headers = init.headers as Record<string, string>
      keys.push(headers["Idempotency-Key"] ?? "")
      proofs.push(headers.DPoP ?? "")
      return keys.length === 1 ? transient(503) : decision()
    })
    fakeTimers()
    const pending = client.approvalRequests.decide(approvalRequestId, {
      decision: "approved",
    })
    await afterAttempt(() => keys.length, 1, 100)
    await expect(pending).resolves.toMatchObject({ outcome: "approved" })
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBe(keys[1])
    expect(proofs[0]).not.toBe(proofs[1])
  })

  it("keeps the caller's key on every retry of a write that also has a deadline", async () => {
    const keys: string[] = []
    const { client } = await authenticatedClient((_path, init) => {
      const headers = init.headers as Record<string, string>
      keys.push(headers["Idempotency-Key"] ?? "")
      return keys.length === 1 ? transient(503) : decision()
    })
    fakeTimers()
    const pending = client.approvalRequests.decide(
      approvalRequestId,
      { decision: "approved" },
      { idempotencyKey: "caller-key-3", timeoutMs: 15_000 }
    )
    await afterAttempt(() => keys.length, 1, 100)
    await expect(pending).resolves.toMatchObject({ outcome: "approved" })
    expect(keys).toEqual(["caller-key-3", "caller-key-3"])
  })

  it("spreads each retry over [base/2, base] of the exponential backoff", async () => {
    const random = vi.spyOn(Math, "random")
    for (const [sample, delay] of [
      [0, 50],
      [0.999, 99],
    ] as const) {
      let attempts = 0
      const { client } = await authenticatedClient(() => {
        attempts += 1
        return attempts === 1 ? transient(503) : conversationPage()
      })
      fakeTimers()
      random.mockReturnValue(sample)
      const pending = client.conversations.list()
      await afterAttempt(() => attempts, 1, delay - 1)
      await tick()
      expect(attempts).toBe(1)
      await vi.advanceTimersByTimeAsync(2)
      await pending
      expect(attempts).toBe(2)
      vi.useRealTimers()
    }
  })

  it("aborts the in-flight request and rejects with the abort reason when the caller aborts", async () => {
    let signal: AbortSignal | undefined
    const { client } = await authenticatedClient((_path, init) => {
      signal = init.signal ?? undefined
      return hangUntilAborted(init.signal)
    })
    const controller = new AbortController()
    const pending = settle(
      client.conversations.list({}, { signal: controller.signal })
    )
    await vi.waitFor(() => expect(signal).toBeDefined())
    controller.abort()
    const error = await pending
    expect(error).toMatchObject({ name: "AbortError" })
    expect(error).not.toBeInstanceOf(LineaUserNetworkError)
    expect(signal?.aborted).toBe(true)
  })

  it("stops retrying when the caller aborts during the backoff wait", async () => {
    let attempts = 0
    const { client } = await authenticatedClient(() => {
      attempts += 1
      return transient(503, { "Retry-After": "5" })
    })
    fakeTimers()
    const controller = new AbortController()
    const pending = settle(
      client.conversations.list({}, { signal: controller.signal })
    )
    await afterAttempt(() => attempts, 1, 1_000)
    controller.abort()
    expect(await pending).toMatchObject({ name: "AbortError" })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(attempts).toBe(1)
  })

  it("puts all attempts under one deadline", async () => {
    let attempts = 0
    const { client } = await authenticatedClient(() => {
      attempts += 1
      return transient(503, { "Retry-After": "10" })
    })
    fakeTimers()
    const pending = settle(client.conversations.list({}, { timeoutMs: 15_000 }))
    await afterAttempt(() => attempts, 1, 10_000)
    await afterAttempt(() => attempts, 2, 5_000)
    const error = await pending
    expect(error).toMatchObject({ name: "LineaUserNetworkError" })
    expect((error as { cause: unknown }).cause).toMatchObject({
      name: "TimeoutError",
    })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(attempts).toBe(2)
  })

  it("aborts the in-flight request at the deadline", async () => {
    let signal: AbortSignal | undefined
    const { client } = await authenticatedClient((_path, init) => {
      signal = init.signal ?? undefined
      return hangUntilAborted(init.signal)
    })
    fakeTimers()
    const pending = settle(client.conversations.list({}, { timeoutMs: 1_000 }))
    await afterAttempt(() => (signal ? 1 : 0), 1, 1_000)
    expect(await pending).toMatchObject({ name: "LineaUserNetworkError" })
    expect(signal?.aborted).toBe(true)
  })

  it("hands fetch no signal when the caller sets neither option", async () => {
    let init: RequestInit | undefined
    const { client } = await authenticatedClient((_path, requestInit) => {
      init = requestInit
      return conversationPage()
    })
    await client.conversations.list()
    expect(init?.signal).toBeUndefined()
  })

  const failingBody = () =>
    ({
      ok: true,
      status: 200,
      headers: new Headers(),
      body: null,
      text: () => Promise.reject(new TypeError("terminated")),
    }) as unknown as Response

  it("retries a read whose body fails after the headers arrived", async () => {
    let attempts = 0
    const { client } = await authenticatedClient(() => {
      attempts += 1
      return attempts === 1 ? failingBody() : conversationPage()
    })
    fakeTimers()
    const pending = client.conversations.list()
    await afterAttempt(() => attempts, 1, 100)
    await expect(pending).resolves.toEqual({ data: [], nextCursor: null })
    expect(attempts).toBe(2)
  })

  it("does not retry a write without a key whose body fails after the headers arrived", async () => {
    let attempts = 0
    const { client } = await authenticatedClient(() => {
      attempts += 1
      return failingBody()
    })
    await expect(
      client.connections.revoke(connectionId)
    ).rejects.toBeInstanceOf(LineaUserNetworkError)
    expect(attempts).toBe(1)
  })

  it("ends at the deadline when the response body stalls and ignores cancellation", async () => {
    const { client } = await authenticatedClient(
      () =>
        ({
          ok: true,
          status: 200,
          headers: new Headers(),
          body: null,
          text: () => new Promise<string>(() => undefined),
        }) as unknown as Response
    )
    const error = await settle(client.conversations.list({}, { timeoutMs: 50 }))
    expect(error).toBeInstanceOf(LineaUserNetworkError)
    expect((error as LineaUserNetworkError).cause).toMatchObject({
      name: "TimeoutError",
    })
  })

  it("ends at the deadline when proof signing is slower than it and sends nothing after", async () => {
    const platform = await reactNativePlatform()
    let slowSign = false
    let sent = 0
    const { client } = await authenticatedClient(
      () => {
        sent += 1
        return conversationPage()
      },
      {
        storage: platform.storage,
        proofKeys: {
          ...platform.proofKeys,
          async sign(id, data) {
            if (slowSign)
              await new Promise((resolve) => setTimeout(resolve, 200))
            return platform.proofKeys.sign(id, data)
          },
        },
      }
    )
    sent = 0
    slowSign = true
    const started = Date.now()
    const error = await settle(client.conversations.list({}, { timeoutMs: 50 }))
    expect(Date.now() - started).toBeLessThan(150)
    expect(error).toBeInstanceOf(LineaUserNetworkError)
    expect((error as LineaUserNetworkError).cause).toMatchObject({
      name: "TimeoutError",
    })
    await new Promise((resolve) => setTimeout(resolve, 350))
    expect(sent).toBe(0)
  })

  it("retries a read whose error body fails to read", async () => {
    let attempts = 0
    const { client } = await authenticatedClient(() => {
      attempts += 1
      return attempts === 1
        ? ({
            ok: false,
            status: 409,
            headers: new Headers(),
            body: null,
            text: () => Promise.reject(new TypeError("terminated")),
          } as unknown as Response)
        : conversationPage()
    })
    fakeTimers()
    const pending = client.conversations.list()
    await afterAttempt(() => attempts, 1, 100)
    await expect(pending).resolves.toEqual({ data: [], nextCursor: null })
    expect(attempts).toBe(2)
  })

  it("saves no session and keeps no proof key when a cancelled sign-in's body finishes late", async () => {
    const platform = await reactNativePlatform()
    const created: string[] = []
    const removed: string[] = []
    const proofKeys: LineaUserProofKeyStore = {
      ...platform.proofKeys,
      async create() {
        const key = await platform.proofKeys.create()
        created.push(key.id)
        return key
      },
      async remove(id) {
        removed.push(id)
        await platform.proofKeys.remove(id)
      },
    }
    const sessionBody = await (
      authorizationResponse("/v1/user-sessions") as Response
    ).text()
    const releaseBody = deferred<string>()
    const fetch = vi.fn(async (input: string | URL | Request) => {
      const path = new URL(requestUrl(input)).pathname
      if (path === "/v1/user-sessions") {
        return {
          ok: true,
          status: 201,
          headers: new Headers({ "DPoP-Nonce": sessionNonce }),
          body: null,
          text: () => releaseBody.promise,
        } as unknown as Response
      }
      return authorizationResponse(path) as Response
    })
    const options = {
      environmentId,
      baseUrl: "https://api.example",
      fetch,
      storage: platform.storage,
      proofKeys,
    }
    const client = new LineaUser(options)
    await client.session.startAuthorization({
      redirectUri: "https://app.example/callback",
    })
    const error = await settle(
      client.session.completeAuthorization(
        { code: "provider-authorization-code", state },
        { timeoutMs: 50 }
      )
    )
    expect(error).toBeInstanceOf(LineaUserNetworkError)
    releaseBody.resolve(sessionBody)
    await new Promise((resolve) => setTimeout(resolve, 200))
    await expect(client.session.get()).resolves.toBeUndefined()
    await expect(new LineaUser(options).session.get()).resolves.toBeUndefined()
    expect(created).toHaveLength(1)
    expect(removed).toEqual(created)
  })

  describe("sign-in start and sign-out deadlines", () => {
    const delay = (milliseconds: number) =>
      new Promise((resolve) => setTimeout(resolve, milliseconds))

    function slowStorage(platform: { storage: LineaUserStorage }) {
      const state = { readDelayMs: 0, writes: 0 }
      const storage: LineaUserStorage = {
        async getItem(key) {
          if (state.readDelayMs > 0) await delay(state.readDelayMs)
          return platform.storage.getItem(key)
        },
        async setItem(key, value) {
          state.writes += 1
          await platform.storage.setItem(key, value)
        },
        removeItem: (key) => platform.storage.removeItem(key),
      }
      return { state, storage }
    }

    it("ends sign-in start at the deadline when key material is slow and sends nothing", async () => {
      const platform = await reactNativePlatform()
      const { state, storage } = slowStorage(platform)
      const subtle = globalThis.crypto.subtle
      const slowCrypto = new Proxy(globalThis.crypto, {
        get(target, property) {
          if (property === "subtle") {
            return new Proxy(subtle, {
              get(_subtle, name) {
                if (name === "digest") {
                  return async (
                    ...input: Parameters<SubtleCrypto["digest"]>
                  ) => {
                    await delay(200)
                    return subtle.digest(...input)
                  }
                }
                const member: unknown = Reflect.get(subtle, name, subtle)
                return typeof member === "function"
                  ? (member as (...a: unknown[]) => unknown).bind(subtle)
                  : member
              },
            })
          }
          const member: unknown = Reflect.get(target, property, target)
          return typeof member === "function"
            ? (member as (...a: unknown[]) => unknown).bind(target)
            : member
        },
      })
      const fetch = vi.fn(
        async (input: string | URL | Request) =>
          authorizationResponse(new URL(requestUrl(input)).pathname) as Response
      )
      const client = new LineaUser({
        environmentId,
        baseUrl: "https://api.example",
        fetch,
        crypto: slowCrypto,
        storage,
        proofKeys: platform.proofKeys,
      })
      const started = Date.now()
      const error = await settle(
        client.session.startAuthorization(
          { redirectUri: "https://app.example/callback" },
          { timeoutMs: 50 }
        )
      )
      expect(Date.now() - started).toBeLessThan(150)
      expect(error).toBeInstanceOf(LineaUserNetworkError)
      expect((error as LineaUserNetworkError).cause).toMatchObject({
        name: "TimeoutError",
      })
      await delay(350)
      expect(fetch).not.toHaveBeenCalled()
      expect(state.writes).toBe(0)
    })

    it("saves no pending sign-in when storage is slower than the deadline", async () => {
      const platform = await reactNativePlatform()
      const { state, storage } = slowStorage(platform)
      state.readDelayMs = 200
      const fetch = vi.fn(
        async (input: string | URL | Request) =>
          authorizationResponse(new URL(requestUrl(input)).pathname) as Response
      )
      const client = new LineaUser({
        environmentId,
        baseUrl: "https://api.example",
        fetch,
        storage,
        proofKeys: platform.proofKeys,
      })
      const started = Date.now()
      const error = await settle(
        client.session.startAuthorization(
          { redirectUri: "https://app.example/callback" },
          { timeoutMs: 50 }
        )
      )
      expect(Date.now() - started).toBeLessThan(150)
      expect(error).toBeInstanceOf(LineaUserNetworkError)
      expect((error as LineaUserNetworkError).cause).toMatchObject({
        name: "TimeoutError",
      })
      await delay(350)
      expect(state.writes).toBe(0)
    })

    it("ends sign-out at the deadline when loading the session is slow, then still clears it", async () => {
      const platform = await reactNativePlatform()
      const { client: signedIn } = await authenticatedClient(
        () => conversationPage(),
        platform
      )
      await signedIn.session.get()
      const { state, storage } = slowStorage(platform)
      state.readDelayMs = 200
      const fetch = vi.fn(
        async (input: string | URL | Request) =>
          authorizationResponse(new URL(requestUrl(input)).pathname) as Response
      )
      const client = new LineaUser({
        environmentId,
        baseUrl: "https://api.example",
        fetch,
        storage,
        proofKeys: platform.proofKeys,
      })
      const started = Date.now()
      const error = await settle(client.session.revoke({ timeoutMs: 50 }))
      expect(Date.now() - started).toBeLessThan(150)
      expect(error).toBeInstanceOf(LineaUserNetworkError)
      expect((error as LineaUserNetworkError).cause).toMatchObject({
        name: "TimeoutError",
      })
      await delay(350)
      expect(fetch).not.toHaveBeenCalled()
      state.readDelayMs = 0
      await expect(
        new LineaUser({
          environmentId,
          baseUrl: "https://api.example",
          fetch,
          storage: platform.storage,
          proofKeys: platform.proofKeys,
        }).session.get()
      ).resolves.toBeUndefined()
    })
  })

  describe("without durable storage", () => {
    const options = { environmentId, baseUrl: "https://api.example" }
    const unavailable = /storage and proofKeys/

    it("is constructed without storage, so server rendering can import it", () => {
      expect(() => new LineaUser(options)).not.toThrow()
    })

    it("does not keep state in memory when the runtime has no IndexedDB", async () => {
      const fetch = vi.fn(async () => jsonResponse({}))
      const client = new LineaUser({ ...options, fetch })
      await expect(client.session.get()).rejects.toThrow(unavailable)
      await expect(
        client.session.startAuthorization({
          redirectUri: "https://app.example/callback",
        })
      ).rejects.toThrow(unavailable)
      expect(fetch).not.toHaveBeenCalled()
    })

    it("needs both stores, not just one", async () => {
      const platform = await reactNativePlatform()
      const fetch = vi.fn(
        async (input: string | URL | Request) =>
          authorizationResponse(new URL(requestUrl(input)).pathname) ??
          jsonResponse({}, 404)
      )
      const withStorageOnly = new LineaUser({
        ...options,
        fetch,
        storage: platform.storage,
      })
      await expect(
        withStorageOnly.session.startAuthorization({
          redirectUri: "https://app.example/callback",
        })
      ).rejects.toThrow(unavailable)
      await expect(
        withStorageOnly.session.completeAuthorization({
          code: "provider-authorization-code",
          state,
        })
      ).rejects.toThrow(unavailable)
      expect(fetch).not.toHaveBeenCalled()
      const client = new LineaUser({
        ...options,
        fetch,
        proofKeys: platform.proofKeys,
      })
      await expect(client.session.get()).rejects.toThrow(unavailable)
    })

    it("works when both stores are supplied", async () => {
      const platform = await reactNativePlatform()
      const client = new LineaUser({
        ...options,
        fetch: vi.fn(async () => jsonResponse({})),
        ...platform,
      })
      await expect(client.session.get()).resolves.toBeUndefined()
    })
  })
})

describe("end-user session refresh", () => {
  const refreshPath = "/v1/user-sessions/current/refresh"
  const firstToken = `lnu_${"a".repeat(32)}`
  const secondToken = `lnu_${"b".repeat(32)}`
  const rotatedNonce = "p".repeat(32)
  const rotatedExpiry = "2099-06-01T00:00:00.000Z"

  const refreshed = (headers: Record<string, string> = {}) =>
    jsonResponse(
      {
        accessToken: secondToken,
        tokenType: "DPoP",
        dpopNonce: rotatedNonce,
        expiresAt: rotatedExpiry,
      },
      200,
      headers
    )

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("signs the refresh with the stored key and replaces token, nonce and expiry", async () => {
    const requests: { path: string; init: RequestInit }[] = []
    const { client } = await authenticatedClient((path, init) => {
      requests.push({ path, init })
      return path === refreshPath ? refreshed() : conversationPage()
    })
    await expect(client.session.refresh()).resolves.toEqual({
      environmentId,
      externalSubjectId,
      expiresAt: rotatedExpiry,
    })
    await expect(client.session.get()).resolves.toMatchObject({
      expiresAt: rotatedExpiry,
    })
    await client.conversations.list()
    const [refresh, next] = requests
    const refreshHeaders = refresh?.init.headers as Record<string, string>
    expect(refresh?.path).toBe(refreshPath)
    expect(refresh?.init.method).toBe("POST")
    expect(refresh?.init.body).toBeUndefined()
    expect(refreshHeaders.Authorization).toBe(`DPoP ${firstToken}`)
    const proof = decodeJwtPart(refreshHeaders.DPoP, 1)
    expect(proof).toMatchObject({
      htm: "POST",
      htu: `https://api.example${refreshPath}`,
      nonce: sessionNonce,
    })
    const nextHeaders = next?.init.headers as Record<string, string>
    expect(nextHeaders.Authorization).toBe(`DPoP ${secondToken}`)
    expect(decodeJwtPart(nextHeaders.DPoP, 1).nonce).toBe(rotatedNonce)
    expect(decodeJwtPart(nextHeaders.DPoP, 0).jwk).toEqual(
      decodeJwtPart(refreshHeaders.DPoP, 0).jwk
    )
  })

  it("prefers the nonce in the DPoP-Nonce header over the one in the body", async () => {
    const headerNonce = "h".repeat(32)
    const proofs: string[] = []
    const { client } = await authenticatedClient((path, init) => {
      proofs.push((init.headers as Record<string, string>).DPoP)
      return path === refreshPath
        ? refreshed({ "DPoP-Nonce": headerNonce })
        : conversationPage()
    })
    await client.session.refresh()
    await client.conversations.list()
    expect(decodeJwtPart(proofs[1] ?? "", 1).nonce).toBe(headerNonce)
  })

  it("saves the new token, nonce and expiry in one write", async () => {
    const platform = await reactNativePlatform()
    const writes: string[] = []
    const storage: LineaUserStorage = {
      getItem: (key) => platform.storage.getItem(key),
      removeItem: (key) => platform.storage.removeItem(key),
      async setItem(key, value) {
        writes.push(value)
        await platform.storage.setItem(key, value)
      },
    }
    const { client } = await authenticatedClient(() => refreshed(), {
      storage,
      proofKeys: platform.proofKeys,
    })
    writes.length = 0
    await client.session.refresh()
    expect(writes).toHaveLength(1)
    expect(JSON.parse(writes[0] ?? "")).toMatchObject({
      session: {
        accessToken: secondToken,
        dpopNonce: rotatedNonce,
        expiresAt: rotatedExpiry,
      },
    })
  })

  it("sends one request for concurrent callers and gives each the result", async () => {
    const response = deferred<Response>()
    const runtime = vi.fn(() => response.promise)
    const { client } = await authenticatedClient(runtime)
    const calls = [
      client.session.refresh(),
      client.session.refresh(),
      client.session.refresh(),
    ]
    await vi.waitFor(() => expect(runtime).toHaveBeenCalledTimes(1))
    response.resolve(refreshed())
    const sessions = await Promise.all(calls)
    expect(runtime).toHaveBeenCalledTimes(1)
    expect(new Set(sessions.map((session) => session.expiresAt))).toEqual(
      new Set([rotatedExpiry])
    )
  })

  it("starts a new request for a call made after the first finished", async () => {
    const runtime = vi.fn(() => refreshed())
    const { client } = await authenticatedClient(runtime)
    await client.session.refresh()
    await client.session.refresh()
    expect(runtime).toHaveBeenCalledTimes(2)
  })

  it("lets the other callers finish when one aborts, and stops when all do", async () => {
    const response = deferred<Response>()
    let sent: AbortSignal | undefined | null
    const { client } = await authenticatedClient((_path, init) => {
      sent = init.signal
      return response.promise
    })
    const first = new AbortController()
    const aborted = client.session.refresh({ signal: first.signal })
    const joined = client.session.refresh()
    await vi.waitFor(() => expect(sent).toBeDefined())
    first.abort()
    await expect(aborted).rejects.toMatchObject({ name: "AbortError" })
    expect(sent?.aborted).toBe(false)
    response.resolve(refreshed())
    await expect(joined).resolves.toMatchObject({ expiresAt: rotatedExpiry })

    const stalled = deferred<Response>()
    let stalledSignal: AbortSignal | undefined | null
    const second = await authenticatedClient((_path, init) => {
      stalledSignal = init.signal
      return stalled.promise
    })
    const only = new AbortController()
    const alone = second.client.session.refresh({ signal: only.signal })
    await vi.waitFor(() => expect(stalledSignal).toBeDefined())
    only.abort()
    await expect(alone).rejects.toMatchObject({ name: "AbortError" })
    expect(stalledSignal?.aborted).toBe(true)
  })

  it.each([
    "session_expired",
    "session_revoked",
    "session_rotated",
    "session_refresh_limit_reached",
  ] as const)(
    "signs the user out and reports session_expired when refresh is refused with %s",
    async (code) => {
      const platform = await reactNativePlatform()
      const remove = vi.fn((id: string) => platform.proofKeys.remove(id))
      const runtime = vi.fn(() => apiError(code, 401))
      const { client } = await authenticatedClient(runtime, {
        storage: platform.storage,
        proofKeys: { ...platform.proofKeys, remove },
      })
      const failure = await client.session.refresh().then(
        () => undefined,
        (error: unknown) => error
      )
      expect(failure).toBeInstanceOf(LineaUserSessionError)
      expect(failure).toMatchObject({ code: "session_expired" })
      expect((failure as Error).cause).toMatchObject({ code, status: 401 })
      expect(runtime).toHaveBeenCalledTimes(1)
      await expect(client.session.get()).resolves.toBeUndefined()
      expect(remove).toHaveBeenCalledWith("native-key-0")
      await expect(client.session.refresh()).rejects.toMatchObject({
        code: "session_unavailable",
      })
      expect(runtime).toHaveBeenCalledTimes(1)
    }
  )

  it("does not retry a refused or failed refresh", async () => {
    const runtime = vi.fn(() => jsonResponse({}, 503, { "Retry-After": "0" }))
    const { client } = await authenticatedClient(runtime)
    await expect(client.session.refresh()).rejects.toBeInstanceOf(Error)
    expect(runtime).toHaveBeenCalledTimes(1)
    await expect(client.session.get()).resolves.toBeDefined()
  })

  it("keeps the session when the connection drops, without retrying", async () => {
    const runtime = vi.fn(() => {
      throw new TypeError("network down")
    })
    const { client } = await authenticatedClient(runtime)
    await expect(client.session.refresh()).rejects.toBeInstanceOf(
      LineaUserNetworkError
    )
    expect(runtime).toHaveBeenCalledTimes(1)
    await expect(client.session.get()).resolves.toMatchObject({
      expiresAt: "2099-01-01T00:00:00.000Z",
    })
  })

  it("answers one nonce challenge with a fresh proof, then stops", async () => {
    const challenge = "r".repeat(32)
    const proofs: string[] = []
    const runtime = vi.fn((_path: string, init: RequestInit) => {
      proofs.push((init.headers as Record<string, string>).DPoP)
      return proofs.length === 1
        ? apiError("proof_invalid", 401, { "DPoP-Nonce": challenge })
        : refreshed()
    })
    const { client } = await authenticatedClient(runtime)
    await expect(client.session.refresh()).resolves.toMatchObject({
      expiresAt: rotatedExpiry,
    })
    expect(runtime).toHaveBeenCalledTimes(2)
    expect(decodeJwtPart(proofs[1] ?? "", 1).nonce).toBe(challenge)
  })

  it("sends nothing when there is no session or it has expired", async () => {
    const runtime = vi.fn(() => refreshed())
    const { client } = await authenticatedClient(runtime)
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2100-01-01T00:00:00.000Z"))
    await expect(client.session.refresh()).rejects.toMatchObject({
      code: "session_expired",
    })
    await expect(client.session.refresh()).rejects.toMatchObject({
      code: "session_unavailable",
    })
    expect(runtime).not.toHaveBeenCalled()
  })

  it("does not bring back a session that was signed out while the refresh ran", async () => {
    const response = deferred<Response>()
    const sent = deferred<void>()
    const { client } = await authenticatedClient((path) => {
      if (path !== refreshPath) return new Response(null, { status: 204 })
      sent.resolve()
      return response.promise
    })
    const refreshing = client.session.refresh()
    await sent.promise
    await client.session.revoke()
    response.resolve(refreshed())
    await expect(refreshing).rejects.toMatchObject({
      code: "session_unavailable",
    })
    await expect(client.session.get()).resolves.toBeUndefined()
  })

  it("keeps the refreshed session when a request sent before it is refused late", async () => {
    const platform = await reactNativePlatform()
    const remove = vi.fn((id: string) => platform.proofKeys.remove(id))
    const lateResponse = deferred<Response>()
    const lateSent = deferred<void>()
    const { client } = await authenticatedClient(
      (path) => {
        if (path === refreshPath) return refreshed()
        lateSent.resolve()
        return lateResponse.promise
      },
      {
        storage: platform.storage,
        proofKeys: { ...platform.proofKeys, remove },
      }
    )
    const late = client.conversations.list()
    await lateSent.promise
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const refreshing = client.session.refresh()
    // A refresh waits this long for a call that gets no answer.
    await vi.advanceTimersByTimeAsync(5_000)
    await refreshing
    lateResponse.resolve(apiError("session_expired", 401))
    await expect(late).rejects.toMatchObject({ code: "session_expired" })
    await expect(client.session.get()).resolves.toMatchObject({
      expiresAt: rotatedExpiry,
    })
    expect(remove).not.toHaveBeenCalled()
  })

  it("rejects a refresh response that is not a credential", async () => {
    const { client } = await authenticatedClient(() =>
      jsonResponse({ accessToken: "nope" })
    )
    await expect(client.session.refresh()).rejects.toBeInstanceOf(
      LineaUserProtocolError
    )
    await expect(client.session.get()).resolves.toBeDefined()
  })
})

describe("end-user client base URL", () => {
  async function firstRequestOrigin(baseUrl?: string): Promise<string> {
    const platform = await reactNativePlatform()
    const fetch = vi.fn(async (input: string | URL | Request) => {
      return (
        authorizationResponse(new URL(requestUrl(input)).pathname) ??
        jsonResponse({}, 500)
      )
    })
    const client = new LineaUser({
      environmentId,
      ...(baseUrl === undefined ? {} : { baseUrl }),
      fetch,
      crypto: globalThis.crypto,
      ...platform,
    })
    await client.session.startAuthorization({
      redirectUri: "linea-app://callback",
    })
    return new URL(requestUrl(fetch.mock.calls[0]?.[0] ?? "")).origin
  }

  it("calls the hosted API when baseUrl is omitted", async () => {
    await expect(firstRequestOrigin()).resolves.toBe("https://api.getlinea.app")
  })

  it("calls the explicit baseUrl", async () => {
    await expect(firstRequestOrigin("http://localhost:3000")).resolves.toBe(
      "http://localhost:3000"
    )
  })
})
