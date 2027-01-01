import type { z } from "zod"
import type { PublicErrorCode } from "@linealabs/protocol/errors"
import type {
  EventEnvelope,
  EventStreamQuery,
} from "@linealabs/protocol/events"
import {
  createEndUserSessionOperation,
  exchangeEndUserAuthorizationOperation,
  refreshEndUserSessionOperation,
  revokeEndUserSessionOperation,
  startEndUserAuthorizationOperation,
  streamEndUserEventsOperation,
} from "@linealabs/protocol/operations"
import type {
  ApprovalRequest,
  EndUserAuthorizationResponse,
  EndUserSessionCredential,
} from "@linealabs/protocol/resources"
import {
  ApprovalRequests,
  AuditEvents,
  Connections,
  Conversations,
  Executions,
  Messages,
  PendingActionIntents,
  type QueryValue,
  type UserRequests,
} from "./resources.js"
import { isKnownEvent, type ReceivedEvent } from "../events/received-event.js"
import { readEventStream, waitForReconnect } from "./event-stream.js"
import {
  LineaUserApiError,
  LineaUserNetworkError,
  LineaUserProtocolError,
  LineaUserSessionError,
} from "./errors.js"
import { resolveBaseUrl } from "../http/base-url.js"
import {
  abortable,
  abortReason,
  sleep,
  type IdempotencyOptions,
  type RequestOptions,
} from "../http/request-control.js"
import {
  maximumAttempts,
  retryableStatuses,
  retryDelay,
} from "../http/retry.js"
import { createDpopProof, createPkce, randomId } from "./proof.js"
import { hasDurableStorage, noDurableStorage } from "./no-durable-storage.js"
import {
  createProofKeyStore,
  type LineaUserProofKeyStore,
} from "./proof-key-store.js"
import {
  createUserStateStore,
  type LineaUserStorage,
  type StoredUserSession,
  type StoredUserState,
  type UserStateStore,
} from "./state-store.js"
import {
  fetchResponse,
  isTerminalSessionCode,
  parseErrorResponse,
  parseJsonResponse,
  withUserRequestControl,
} from "./transport.js"

const DEFAULT_RECONNECT_DELAY_MS = 1_000

type ResponseSchema<T> = z.ZodType<T>
type SessionRequest = {
  method: string
  path: string
  query: Record<string, QueryValue> | undefined
  body: unknown
  lastEventId: string | undefined
  // Only reads and keyed writes may be sent again; anything else could run twice.
  retryable: boolean
  signal: AbortSignal | undefined
  idempotencyKey: string | undefined
  isSignOut?: boolean
}
type SessionAttemptState = {
  attempt: number
  nonceRetried: boolean
  // Whom the call was first sent for; a retry must not go out as someone else.
  externalSubjectId?: string
}

const firstAttempt: SessionAttemptState = { attempt: 1, nonceRetried: false }

function nextAttempt(state: SessionAttemptState): SessionAttemptState {
  return { ...state, attempt: state.attempt + 1 }
}

// Concurrent callers share a refresh, and its request is cancelled only once all of them give up.
type RefreshFlight = {
  promise: Promise<LineaUserSession>
  callers: number
  controller: AbortController
}

type StreamConnection =
  | { outcome: "connected"; response: Response }
  | { outcome: "reconcile" }
  | { outcome: "retry" }

function shouldRetryNetwork(
  error: unknown,
  request: SessionRequest,
  attempt: number
): boolean {
  return (
    request.retryable &&
    attempt < maximumAttempts &&
    !request.signal?.aborted &&
    error instanceof LineaUserNetworkError
  )
}

function throwIfCancelled(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortReason(signal)
}

function shouldRetryStatus(
  response: Response,
  request: SessionRequest,
  attempt: number
): boolean {
  return (
    request.retryable &&
    attempt < maximumAttempts &&
    retryableStatuses.has(response.status)
  )
}

/**
 * The `environmentId`, plus an optional `baseUrl` (default `https://api.getlinea.app`; a local stack is `http://localhost:3000`).
 * A runtime without browser defaults also passes `fetch`, `crypto`, `storage` and `proofKeys`.
 */
export type LineaUserOptions = {
  environmentId: string
  baseUrl?: string
  fetch?: typeof fetch
  crypto?: Crypto
  storage?: LineaUserStorage
  proofKeys?: LineaUserProofKeyStore
}

/** The `redirectUri` that sign-in returns the user to. It must match the one you complete with. */
export type StartSessionAuthorization = { redirectUri: string }
/** The `code` and `state` from the sign-in redirect, as `session.completeAuthorization` needs them. */
export type CompleteSessionAuthorization = { code: string; state: string }
/** The current end-user session: the Environment, the External Subject and when it `expiresAt`. */
export type LineaUserSession = {
  environmentId: string
  externalSubjectId: string
  expiresAt: string
}
/** Event filters for `events.stream`, plus an abort `signal` and `reconnectDelayMs`. */
export type StreamEventsOptions = EventStreamQuery & {
  signal?: AbortSignal
  reconnectDelayMs?: number
}
/** One item from `events.stream`. Events are hints, not state: after `reconciled`, replace your local Approval Requests with its list. */
export type UserEventUpdate =
  | { kind: "connected" }
  | { kind: "reconnecting" }
  | { kind: "event"; event: EventEnvelope }
  | { kind: "reconciled"; approvalRequests: ApprovalRequest[] }

type SessionOperations = {
  begin(
    input: StartSessionAuthorization,
    signal: AbortSignal | undefined
  ): Promise<EndUserAuthorizationResponse>
  exchange(
    input: CompleteSessionAuthorization,
    signal: AbortSignal | undefined
  ): Promise<LineaUserSession>
  current(): Promise<LineaUserSession | undefined>
  refresh(options: RequestOptions): Promise<LineaUserSession>
  revoke(options: RequestOptions): Promise<void>
  onUserChange(listener: () => void): () => void
}

class Session {
  constructor(private readonly operations: SessionOperations) {}

  get(): Promise<LineaUserSession | undefined> {
    return this.operations.current()
  }

  startAuthorization(
    input: StartSessionAuthorization,
    options: RequestOptions = {}
  ): Promise<EndUserAuthorizationResponse> {
    return withUserRequestControl(
      options,
      startEndUserAuthorizationOperation.path,
      (signal) => this.operations.begin(input, signal)
    )
  }

  completeAuthorization(
    input: CompleteSessionAuthorization,
    options: RequestOptions = {}
  ): Promise<LineaUserSession> {
    return withUserRequestControl(
      options,
      exchangeEndUserAuthorizationOperation.path,
      (signal) => this.operations.exchange(input, signal)
    )
  }

  /**
   * Swaps the session for a new one on the same proof key before it expires; overlapping callers share one request.
   *
   * A refusal signs the user out with `session_expired`, so ask them to sign in again. A dropped connection keeps the session and is not retried.
   *
   * @throws {LineaUserSessionError} There is no session, or it has expired or been refused a refresh.
   * @throws {LineaUserNetworkError} The request did not complete.
   */
  refresh(options: RequestOptions = {}): Promise<LineaUserSession> {
    return this.operations.refresh(options)
  }

  revoke(options: RequestOptions = {}): Promise<void> {
    return this.operations.revoke(options)
  }

  /**
   * Calls `listener` when the user's data should go: when `revoke()` starts, before the API answers, and when someone else signs in.
   * After a sign-out the next sign-in calls it too, whoever it is. A session that expires does not, nor does the same user signing in after that.
   * Returns a function that stops it.
   */
  onUserChange(listener: () => void): () => void {
    return this.operations.onUserChange(listener)
  }
}

class Events {
  constructor(
    private readonly open: (
      options: StreamEventsOptions
    ) => AsyncGenerator<UserEventUpdate>
  ) {}

  stream(options: StreamEventsOptions = {}): AsyncGenerator<UserEventUpdate> {
    return this.open(options)
  }
}

/**
 * Client for code running as the signed-in end user; it holds a DPoP-bound session, never a long-lived secret.
 * Needs Web Crypto and storage, so with Server Components create it in a Client Component.
 *
 * @example
 * const user = new LineaUser({
 *   environmentId: "8f1d6a52-3c1e-4d1b-b6a5-0d9a7f2c4e31",
 *   baseUrl: "https://api.getlinea.app",
 * })
 * const { authorizationUrl } = await user.session.startAuthorization({
 *   redirectUri: `${location.origin}/oidc/callback`,
 * })
 * location.assign(authorizationUrl)
 */
export class LineaUser {
  readonly session: Session
  readonly conversations: Conversations
  readonly messages: Messages
  readonly executions: Executions
  readonly approvalRequests: ApprovalRequests
  readonly pendingActionIntents: PendingActionIntents
  readonly auditEvents: AuditEvents
  readonly connections: Connections
  readonly events: Events

  private readonly environmentId: string
  private readonly baseUrl: string
  private readonly fetchImplementation: typeof fetch
  private readonly cryptoImplementation: Crypto
  private readonly store: UserStateStore
  private readonly proofKeys: LineaUserProofKeyStore
  private readonly hasDurableStorage: boolean
  private statePromise: Promise<StoredUserState> | undefined
  private refreshFlight: RefreshFlight | undefined
  private stateMutation = Promise.resolve()
  // Kept when a session expires, to tell whether the next sign-in is the same user; null after a sign-out.
  private lastSubjectId: string | null | undefined
  // From the start of a sign-out until the next sign-in, a stored session serves only the sign-out itself.
  private isSignedOut = false
  private readonly userChangeListeners = new Set<() => void>()

  constructor(options: LineaUserOptions) {
    this.environmentId = options.environmentId
    this.baseUrl = resolveBaseUrl(options.baseUrl)
    this.fetchImplementation = options.fetch ?? globalThis.fetch
    this.cryptoImplementation = options.crypto ?? globalThis.crypto
    if (!this.fetchImplementation) {
      throw new Error("LineaUser requires Fetch API support")
    }
    if (!this.cryptoImplementation?.subtle) {
      throw new Error("LineaUser requires Web Crypto API support")
    }
    this.hasDurableStorage = hasDurableStorage(options)
    const namespace = `${this.baseUrl}|${this.environmentId}`
    this.store = createUserStateStore(namespace, options.storage)
    this.proofKeys = createProofKeyStore(
      this.cryptoImplementation,
      namespace,
      options.proofKeys
    )
    const requests: UserRequests = {
      json: (call) =>
        this.authorizedJson(
          call.method,
          call.path,
          call.body,
          call.schema,
          call.query,
          call.idempotencyKey,
          call.options
        ),
      idempotencyKey: (options) => this.idempotencyKey(options),
    }
    this.session = new Session({
      begin: (input, signal) => this.beginAuthorization(input, signal),
      exchange: (input, signal) => this.exchangeAuthorization(input, signal),
      current: () => this.currentSession(),
      refresh: (options) => this.refreshSession(options),
      revoke: (options) => this.revokeSession(options),
      onUserChange: (listener) => this.onUserChange(listener),
    })
    this.conversations = new Conversations(requests)
    this.messages = new Messages(requests)
    this.executions = new Executions(requests)
    this.approvalRequests = new ApprovalRequests(requests)
    this.pendingActionIntents = new PendingActionIntents(requests)
    this.auditEvents = new AuditEvents(requests)
    this.connections = new Connections(requests)
    this.events = new Events((options) => this.streamEvents(options))
  }

  // Fail before starting a sign-in that cannot finish.
  private requireDurableStorage(): void {
    if (!this.hasDurableStorage) throw new Error(noDurableStorage)
  }

  // Key generation and the storage write run under the caller's deadline too.
  private async beginAuthorization(
    input: StartSessionAuthorization,
    signal: AbortSignal | undefined
  ): Promise<EndUserAuthorizationResponse> {
    this.requireDurableStorage()
    const pkce = await createPkce(this.cryptoImplementation)
    const body = startEndUserAuthorizationOperation.request.body.parse({
      environmentId: this.environmentId,
      redirectUri: input.redirectUri,
      codeChallenge: pkce.challenge,
    })
    const response = await this.requestWithoutSession(
      startEndUserAuthorizationOperation.method,
      startEndUserAuthorizationOperation.path,
      body,
      startEndUserAuthorizationOperation.response.body,
      signal
    )
    const state = new URL(response.authorizationUrl).searchParams.get("state")
    if (!state) {
      throw new LineaUserProtocolError(
        startEndUserAuthorizationOperation.path,
        "Authorization URL has no state"
      )
    }
    await this.mutateState(async () => {
      const stored = await this.state()
      // A call already reported as over must not leave a pending sign-in behind.
      throwIfCancelled(signal)
      await this.saveState({
        ...stored,
        authorization: {
          state,
          redirectUri: input.redirectUri,
          codeVerifier: pkce.verifier,
        },
      })
    })
    return response
  }

  private async exchangeAuthorization(
    input: CompleteSessionAuthorization,
    signal: AbortSignal | undefined
  ): Promise<LineaUserSession> {
    this.requireDurableStorage()
    const stored = await this.state()
    const authorization = stored.authorization
    if (authorization?.state !== input.state) {
      throw new LineaUserProtocolError(
        exchangeEndUserAuthorizationOperation.path,
        "OIDC callback state does not match the pending authorization"
      )
    }
    const exchangeBody =
      exchangeEndUserAuthorizationOperation.request.body.parse({
        environmentId: this.environmentId,
        redirectUri: authorization.redirectUri,
        code: input.code,
        state: input.state,
        codeVerifier: authorization.codeVerifier,
      })
    const exchange = await this.requestWithoutSession(
      exchangeEndUserAuthorizationOperation.method,
      exchangeEndUserAuthorizationOperation.path,
      exchangeBody,
      exchangeEndUserAuthorizationOperation.response.body,
      signal
    )
    throwIfCancelled(signal)
    const proofKey = await this.proofKeys.create()
    try {
      throwIfCancelled(signal)
      const sessionUrl = this.url(createEndUserSessionOperation.path)
      const proof = await createDpopProof({
        crypto: this.cryptoImplementation,
        sign: (data) => this.proofKeys.sign(proofKey.id, data),
        publicJwk: proofKey.publicJwk,
        method: createEndUserSessionOperation.method,
        url: sessionUrl,
        nonce: exchange.dpopNonce,
        accessToken: undefined,
        now: Date.now(),
      })
      const response = await fetchResponse(
        this.fetchImplementation,
        sessionUrl,
        {
          method: createEndUserSessionOperation.method,
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            DPoP: proof,
          },
          body: JSON.stringify(
            createEndUserSessionOperation.request.body.parse({
              exchangeToken: exchange.exchangeToken,
            })
          ),
          signal,
        }
      )
      const credential = await parseJsonResponse(
        response,
        createEndUserSessionOperation.path,
        createEndUserSessionOperation.response.body
      )
      const session: StoredUserSession = {
        accessToken: credential.accessToken,
        dpopNonce: response.headers.get("dpop-nonce") ?? credential.dpopNonce,
        expiresAt: credential.expiresAt,
        externalSubjectId: exchange.externalSubjectId,
        proofKeyId: proofKey.id,
        publicJwk: proofKey.publicJwk,
      }
      // The call may already be reported cancelled; checking inside the queued change stops a late finish signing in or overwriting a newer sign-in.
      await this.mutateState(async () => {
        throwIfCancelled(signal)
        await this.saveState({ authorization: undefined, session })
        this.isSignedOut = false
        this.setUser(session.externalSubjectId)
      })
      if (signal?.aborted) {
        await this.clearSession(proofKey.id)
        throwIfCancelled(signal)
      }
      return this.publicSession(session)
    } catch (error) {
      await this.proofKeys.remove(proofKey.id)
      throw error
    }
  }

  private async currentSession(): Promise<LineaUserSession | undefined> {
    const state = await this.state()
    const session = state.session
    if (!session || this.isSignedOut) return undefined
    if (Date.parse(session.expiresAt) <= Date.now()) {
      await this.clearSession(session.proofKeyId)
      return undefined
    }
    return this.publicSession(session)
  }

  private refreshSession(options: RequestOptions): Promise<LineaUserSession> {
    return withUserRequestControl(
      options,
      refreshEndUserSessionOperation.path,
      (signal) => this.joinRefresh(signal)
    )
  }

  private async joinRefresh(
    signal: AbortSignal | undefined
  ): Promise<LineaUserSession> {
    const flight = (this.refreshFlight ??= this.startRefresh())
    flight.callers += 1
    try {
      return await abortable(flight.promise, signal)
    } finally {
      flight.callers -= 1
      if (flight.callers === 0) {
        // Nobody is waiting any more: a new caller starts its own request.
        if (this.refreshFlight === flight) this.refreshFlight = undefined
        flight.controller.abort()
      }
    }
  }

  private startRefresh(): RefreshFlight {
    const controller = new AbortController()
    const flight: RefreshFlight = {
      promise: this.refreshOnce(controller.signal).finally(() => {
        if (this.refreshFlight === flight) this.refreshFlight = undefined
      }),
      callers: 0,
      controller,
    }
    return flight
  }

  // Never repeated: success replaces the token, so a second request would be refused. A refusal clears the sign-in.
  private async refreshOnce(signal: AbortSignal): Promise<LineaUserSession> {
    const sent = await this.requireSession()
    let refreshed: { credential: EndUserSessionCredential; nonce: string }
    try {
      refreshed = await this.sendWithSession(
        {
          method: refreshEndUserSessionOperation.method,
          path: refreshEndUserSessionOperation.path,
          query: undefined,
          body: undefined,
          lastEventId: undefined,
          retryable: false,
          signal,
          idempotencyKey: undefined,
        },
        async (response) => {
          const credential = await parseJsonResponse(
            response,
            refreshEndUserSessionOperation.path,
            refreshEndUserSessionOperation.response.body
          )
          return {
            credential,
            nonce: response.headers.get("dpop-nonce") ?? credential.dpopNonce,
          }
        }
      )
    } catch (error) {
      // The session was already removed when the server said it is finished.
      if (
        error instanceof LineaUserApiError &&
        isTerminalSessionCode(error.code)
      ) {
        throw new LineaUserSessionError("session_expired", { cause: error })
      }
      throw error
    }
    return this.saveRefreshed(sent.proofKeyId, refreshed)
  }

  // Saved even if every caller gave up, as the server already replaced the token; it never restores a session ended meanwhile.
  private async saveRefreshed(
    proofKeyId: string,
    refreshed: { credential: EndUserSessionCredential; nonce: string }
  ): Promise<LineaUserSession> {
    let saved: StoredUserSession | undefined
    await this.mutateState(async () => {
      const state = await this.state()
      if (state.session?.proofKeyId !== proofKeyId) return
      saved = {
        ...state.session,
        accessToken: refreshed.credential.accessToken,
        dpopNonce: refreshed.nonce,
        expiresAt: refreshed.credential.expiresAt,
      }
      await this.saveState({ ...state, session: saved })
    })
    if (!saved) throw new LineaUserSessionError("session_unavailable")
    return this.publicSession(saved)
  }

  private revokeSession(options: RequestOptions): Promise<void> {
    return withUserRequestControl(
      options,
      revokeEndUserSessionOperation.path,
      async (signal) => {
        this.isSignedOut = true
        this.setUser(null)
        const session = await this.requireSession(true)
        try {
          const response = await this.requestWithSession({
            method: revokeEndUserSessionOperation.method,
            path: revokeEndUserSessionOperation.path,
            query: undefined,
            body: undefined,
            lastEventId: undefined,
            retryable: false,
            signal,
            idempotencyKey: undefined,
            isSignOut: true,
          })
          if (!response.ok)
            throw await parseErrorResponse(response, response.url)
        } finally {
          // A slow cleanup finishes after the call is reported over, and still removes the session.
          await this.clearSession(session.proofKeyId)
        }
      }
    )
  }

  private async *streamEvents(
    options: StreamEventsOptions
  ): AsyncGenerator<UserEventUpdate> {
    const query = streamEndUserEventsOperation.request.query.parse({
      conversationId: options.conversationId,
      eventType: options.eventType,
    })
    // One connection at a time, in order: the next one resumes from where this one stopped.
    const resume: { cursor: string | undefined } = { cursor: undefined }
    while (!options.signal?.aborted) {
      yield* this.streamOneConnection(query, resume, options)
    }
  }

  private async *streamOneConnection(
    query: Record<string, QueryValue>,
    resume: { cursor: string | undefined },
    options: StreamEventsOptions
  ): AsyncGenerator<UserEventUpdate> {
    const connection = await this.openEventConnection(
      query,
      resume.cursor,
      options
    )
    if (connection.outcome === "reconcile") {
      yield {
        kind: "reconciled",
        approvalRequests: await this.listAllApprovalRequests(
          options.conversationId
        ),
      }
      resume.cursor = undefined
      return
    }
    if (connection.outcome === "retry") {
      yield { kind: "reconnecting" }
      await waitForReconnect(
        options.reconnectDelayMs ?? DEFAULT_RECONNECT_DELAY_MS,
        options.signal
      )
      return
    }
    try {
      yield { kind: "connected" }
      yield* this.streamEventsOf(connection.response, resume)
    } finally {
      // A reader that stops at "connected" never reads the body, which would hold the connection open.
      connection.response.body?.cancel().catch(() => undefined)
    }
    yield { kind: "reconnecting" }
    await waitForReconnect(
      options.reconnectDelayMs ?? DEFAULT_RECONNECT_DELAY_MS,
      options.signal
    )
  }

  private async *streamEventsOf(
    response: Response,
    resume: { cursor: string | undefined }
  ): AsyncGenerator<UserEventUpdate> {
    for await (const event of this.readEventConnection(response)) {
      resume.cursor = event.id
      if (isKnownEvent(event)) yield { kind: "event", event }
    }
  }

  private async openEventConnection(
    query: Record<string, QueryValue>,
    cursor: string | undefined,
    options: StreamEventsOptions
  ): Promise<StreamConnection> {
    try {
      const response = await this.requestWithSession({
        method: streamEndUserEventsOperation.method,
        path: streamEndUserEventsOperation.path,
        query,
        body: undefined,
        lastEventId: cursor,
        retryable: false,
        signal: options.signal,
        idempotencyKey: undefined,
      })
      return { outcome: "connected", response }
    } catch (error) {
      if (options.signal?.aborted) return { outcome: "retry" }
      if (
        error instanceof LineaUserApiError &&
        error.code === "event_cursor_expired"
      ) {
        return { outcome: "reconcile" }
      }
      if (error instanceof LineaUserNetworkError) return { outcome: "retry" }
      throw error
    }
  }

  private async *readEventConnection(
    response: Response
  ): AsyncGenerator<ReceivedEvent> {
    try {
      yield* readEventStream(response, streamEndUserEventsOperation.path)
    } catch (error) {
      if (!(error instanceof LineaUserNetworkError)) throw error
    }
  }

  private async requestWithoutSession<T>(
    method: string,
    path: string,
    body: unknown,
    schema: ResponseSchema<T>,
    signal: AbortSignal | undefined
  ): Promise<T> {
    const url = this.url(path)
    const response = await fetchResponse(this.fetchImplementation, url, {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal,
    })
    return parseJsonResponse(response, path, schema)
  }

  private async authorizedJson<T>(
    method: string,
    path: string,
    body: unknown,
    schema: ResponseSchema<T>,
    query?: Record<string, QueryValue>,
    idempotencyKey?: string,
    options?: RequestOptions
  ): Promise<T> {
    return withUserRequestControl(options, path, (signal) =>
      this.sendWithSession(
        {
          method,
          path,
          query,
          body,
          lastEventId: undefined,
          retryable: method === "GET" || idempotencyKey !== undefined,
          signal,
          idempotencyKey,
        },
        // Read inside the retry loop: a body that drops after the headers is as retryable as a connection that drops before them.
        (response) => parseJsonResponse(response, path, schema)
      )
    )
  }

  private requestWithSession(request: SessionRequest): Promise<Response> {
    return this.sendWithSession(request, (response) =>
      Promise.resolve(response)
    )
  }

  // One attempt per call: a retry sleeps, then calls again with the next state.
  private async sendWithSession<T>(
    request: SessionRequest,
    consume: (response: Response) => Promise<T>,
    state: SessionAttemptState = firstAttempt
  ): Promise<T> {
    if (request.signal?.aborted) throw abortReason(request.signal)
    const session = await this.requireSession(request.isSignOut)
    if (
      state.externalSubjectId !== undefined &&
      state.externalSubjectId !== session.externalSubjectId
    ) {
      throw new LineaUserSessionError("session_expired")
    }
    state = { ...state, externalSubjectId: session.externalSubjectId }
    let response: Response
    try {
      response = await this.sendSessionRequest(request, session)
    } catch (error) {
      return this.retryAfterNetworkError(error, request, consume, state)
    }
    const challengedNonce = response.headers.get("dpop-nonce")
    const shouldRetryNonce =
      challengedNonce !== null &&
      challengedNonce !== session.dpopNonce &&
      response.status === 401 &&
      !state.nonceRetried
    if (challengedNonce && challengedNonce !== session.dpopNonce) {
      await this.updateNonce(challengedNonce, session.proofKeyId)
    }
    if (shouldRetryNonce) {
      return this.sendWithSession(request, consume, {
        ...state,
        nonceRetried: true,
      })
    }
    if (shouldRetryStatus(response, request, state.attempt)) {
      // The unread body would otherwise hold the connection until the next attempt finishes.
      response.body?.cancel().catch(() => undefined)
      await sleep(
        retryDelay(response.headers.get("retry-after"), state.attempt),
        request.signal
      )
      return this.sendWithSession(request, consume, nextAttempt(state))
    }
    if (!response.ok) {
      return this.failOrRetryResponse(
        response,
        request,
        consume,
        state,
        session
      )
    }
    try {
      return await consume(response)
    } catch (error) {
      return this.retryAfterNetworkError(error, request, consume, state)
    }
  }

  private async retryAfterNetworkError<T>(
    error: unknown,
    request: SessionRequest,
    consume: (response: Response) => Promise<T>,
    state: SessionAttemptState
  ): Promise<T> {
    if (!shouldRetryNetwork(error, request, state.attempt)) throw error
    await sleep(retryDelay(undefined, state.attempt), request.signal)
    return this.sendWithSession(request, consume, nextAttempt(state))
  }

  private async failOrRetryResponse<T>(
    response: Response,
    request: SessionRequest,
    consume: (response: Response) => Promise<T>,
    state: SessionAttemptState,
    session: StoredUserSession
  ): Promise<T> {
    let error: LineaUserApiError
    try {
      error = await parseErrorResponse(response, request.path)
    } catch (readError) {
      return this.retryAfterNetworkError(readError, request, consume, state)
    }
    await this.clearTerminalSession(error.code, session)
    throw error
  }

  private async sendSessionRequest(
    request: SessionRequest,
    session: StoredUserSession
  ): Promise<Response> {
    const url = this.url(request.path, request.query)
    const proof = await this.proveSession(request.method, url, session)
    const headers: Record<string, string> = {
      Accept:
        request.path === streamEndUserEventsOperation.path
          ? "text/event-stream"
          : "application/json",
      Authorization: `DPoP ${session.accessToken}`,
      DPoP: proof,
    }
    if (request.body !== undefined) headers["Content-Type"] = "application/json"
    if (request.idempotencyKey) {
      headers["Idempotency-Key"] = request.idempotencyKey
    }
    if (request.lastEventId) headers["Last-Event-ID"] = request.lastEventId
    return fetchResponse(this.fetchImplementation, url, {
      method: request.method,
      headers,
      body:
        request.body === undefined ? undefined : JSON.stringify(request.body),
      signal: request.signal,
    })
  }

  private async proveSession(
    method: string,
    url: string,
    session: StoredUserSession
  ): Promise<string> {
    try {
      return await createDpopProof({
        crypto: this.cryptoImplementation,
        sign: (data) => this.proofKeys.sign(session.proofKeyId, data),
        publicJwk: session.publicJwk,
        method,
        url,
        nonce: session.dpopNonce,
        accessToken: session.accessToken,
        now: Date.now(),
      })
    } catch (error) {
      // Ending a session removes its key, which can happen after this request read the session.
      const current = (await this.state()).session
      if (current?.proofKeyId === session.proofKeyId) throw error
      throw new LineaUserSessionError("session_expired", { cause: error })
    }
  }

  private async listAllApprovalRequests(
    conversationId: string | undefined,
    cursor?: string
  ): Promise<ApprovalRequest[]> {
    // Each page names the next, so the pages are fetched one after another.
    const page = await this.approvalRequests.list({
      conversationId,
      cursor,
      limit: 100,
    })
    if (!page.nextCursor) return page.data
    const rest = await this.listAllApprovalRequests(
      conversationId,
      page.nextCursor
    )
    return [...page.data, ...rest]
  }

  private async requireSession(isSignOut = false): Promise<StoredUserSession> {
    const state = await this.state()
    if (!state.session || (this.isSignedOut && !isSignOut))
      throw new LineaUserSessionError("session_unavailable")
    if (Date.parse(state.session.expiresAt) <= Date.now()) {
      await this.clearSession(state.session.proofKeyId)
      throw new LineaUserSessionError("session_expired")
    }
    return state.session
  }

  private async clearTerminalSession(
    code: PublicErrorCode,
    session: StoredUserSession
  ): Promise<void> {
    if (!isTerminalSessionCode(code)) return
    // The refusal is about the token that was sent: a refresh may have replaced it since.
    await this.clearSession(session.proofKeyId, session.accessToken)
  }

  private updateNonce(dpopNonce: string, proofKeyId: string): Promise<void> {
    return this.mutateState(async () => {
      const state = await this.state()
      if (state.session?.proofKeyId !== proofKeyId) return
      await this.saveState({
        ...state,
        session: { ...state.session, dpopNonce },
      })
    })
  }

  private clearSession(
    proofKeyId: string,
    onlyIfToken?: string
  ): Promise<void> {
    return this.mutateState(async () => {
      const state = await this.state()
      if (state.session?.proofKeyId === proofKeyId) {
        // A newer token on the same key is a live session: leave it, and its key, alone.
        if (
          onlyIfToken !== undefined &&
          state.session.accessToken !== onlyIfToken
        ) {
          return
        }
        await this.saveState({ ...state, session: undefined })
      }
      await this.proofKeys.remove(proofKeyId)
    })
  }

  private publicSession(session: StoredUserSession): LineaUserSession {
    return {
      environmentId: this.environmentId,
      externalSubjectId: session.externalSubjectId,
      expiresAt: session.expiresAt,
    }
  }

  private state(): Promise<StoredUserState> {
    this.statePromise ??= this.loadState()
    return this.statePromise
  }

  private async loadState(): Promise<StoredUserState> {
    const state = await this.store.load()
    // A sign-out that started while this loaded has already set it.
    if (this.lastSubjectId === undefined) {
      this.lastSubjectId = state.session?.externalSubjectId
    }
    return state
  }

  private async saveState(state: StoredUserState): Promise<void> {
    await this.store.save(state)
    this.statePromise = Promise.resolve(state)
  }

  private setUser(subjectId: string | null): void {
    const previous = this.lastSubjectId
    this.lastSubjectId = subjectId
    if (previous === undefined || previous === subjectId) return
    // Queued, so a listener that throws cannot fail the sign-in.
    for (const listener of this.userChangeListeners) queueMicrotask(listener)
  }

  private onUserChange(listener: () => void): () => void {
    // Wrapped, so passing one function twice makes two subscriptions.
    const subscription = () => listener()
    this.userChangeListeners.add(subscription)
    return () => {
      this.userChangeListeners.delete(subscription)
    }
  }

  private mutateState(mutation: () => Promise<void>): Promise<void> {
    const result = this.stateMutation.then(mutation)
    // Keep the queue usable while the caller still receives the original failure.
    this.stateMutation = result.then(
      () => undefined,
      () => undefined
    )
    return result
  }

  /** A key from the client's own Web Crypto, for callers that reuse one key across attempts. */
  newIdempotencyKey(): string {
    return randomId(this.cryptoImplementation)
  }

  private idempotencyKey(options: IdempotencyOptions): string {
    return options.idempotencyKey ?? this.newIdempotencyKey()
  }

  private url(path: string, query?: Record<string, QueryValue>): string {
    const url = new URL(path, `${this.baseUrl}/`)
    for (const [name, value] of Object.entries(query ?? {})) {
      if (value === undefined) continue
      if (typeof value === "object") {
        for (const item of value) url.searchParams.append(name, item)
      } else {
        url.searchParams.set(name, String(value))
      }
    }
    return url.toString()
  }
}
