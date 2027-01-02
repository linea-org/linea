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
import { tellOtherTabs, watchOtherTabs } from "./other-tabs.js"
import { RefreshTurns } from "./refresh-turns.js"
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
  timeoutReason,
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
  type StateChange,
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
// A refresh without an answer then has failed, or every call would wait for it for good. It includes the wait for other tabs, so that they give up together.
const refreshLimitMs = 30_000
// With less time left a refresh is not sent, as giving up on one that the API has accepted loses the session.
const leastRefreshMs = 10_000
// A call gives up on a refresh before it, and is not sent: its token may be the replaced one.
const callWaitLimitMs = 15_000
// A cancelled call may still be on its way to the API for this long, so a refresh waits for it.
const cancelledCallMs = 2_000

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
  // For a refresh, which the other calls wait for, and a sign-out, which has already taken the session out of storage.
  session?: StoredUserSession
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

// The API ends the whole session, in every tab, before it gives either answer. A refresh in another tab can lead to the first.
function isEndedForGood(error: unknown): boolean {
  return (
    error instanceof LineaUserApiError &&
    (error.code === "session_rotated" || error.code === "session_revoked")
  )
}

function requireUnexpired(session: StoredUserSession): void {
  if (Date.parse(session.expiresAt) <= Date.now())
    throw new LineaUserSessionError("session_expired")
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
   * Other calls wait for it, for 15 seconds at most.
   *
   * A refusal signs the user out with `session_expired`, so ask them to sign in again. A dropped connection keeps the session and is not retried.
   *
   * @throws {LineaUserSessionError} There is no session, or it has expired or been refused a refresh.
   * @throws {LineaUserNetworkError} The request did not complete.
   */
  refresh(options: RequestOptions = {}): Promise<LineaUserSession> {
    return this.operations.refresh(options)
  }

  /** Signs out whoever is signed in now, which in a browser can be someone who signed in in another tab. */
  revoke(options: RequestOptions = {}): Promise<void> {
    return this.operations.revoke(options)
  }

  /**
   * Calls `listener` when the user's data should go: when `revoke()` starts, before the API answers, and when someone else signs in.
   * In a browser that includes a sign-out or sign-in in another tab of the app.
   * Where nobody is signed in, the next sign-in calls it too, whoever it is. A session that expires does not, nor does the same user signing in after that.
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
  // The record of earlier versions. A tab that still runs one writes back the session it first read, so this one has another name.
  private readonly earlierStore: UserStateStore
  private readonly proofKeys: LineaUserProofKeyStore
  private readonly hasDurableStorage: boolean
  private readonly tabsName: string
  private readonly turns: RefreshTurns
  private refreshFlight: RefreshFlight | undefined
  private stateAccess = Promise.resolve()
  // Kept when a session expires, to tell whether the next sign-in is the same user; null after a sign-out.
  private lastSubjectId: string | null | undefined
  // The last session this client knew, by its key, and the last one it found to have ended itself.
  private knownKeyId: string | undefined
  private endedHereKeyId: string | undefined
  // From the start of a sign-out until storage no longer has the session.
  private isSigningOut = false
  private stopWatching: (() => void) | undefined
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
    this.tabsName = `linea-user-sdk:${namespace}`
    this.turns = new RefreshTurns(this.tabsName)
    this.store = createUserStateStore(`${namespace}|2`, options.storage)
    this.earlierStore = createUserStateStore(namespace, options.storage)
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
    await this.updateState((stored) => {
      // A call already reported as over must not leave a pending sign-in behind.
      throwIfCancelled(signal)
      return {
        ...stored,
        authorization: {
          state,
          redirectUri: input.redirectUri,
          codeVerifier: pkce.verifier,
        },
      }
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
      await this.changeUser(() => {
        throwIfCancelled(signal)
        return { authorization: undefined, session }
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
    if (!session || this.isSigningOut) return undefined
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

  // Another tab may be refreshing too, and then its new token serves both.
  private async refreshOnce(signal: AbortSignal): Promise<LineaUserSession> {
    const found = await this.requireSession(this.lastSubjectId)
    const { path } = refreshEndUserSessionOperation
    const startedAt = Date.now()
    return withUserRequestControl(
      { signal, timeoutMs: refreshLimitMs },
      path,
      (limited = signal) =>
        this.turns.refresh(limited, async () => {
          const current = await this.requireSession(found.externalSubjectId)
          if (current.accessToken !== found.accessToken)
            return this.publicSession(current)
          if (Date.now() - startedAt > refreshLimitMs - leastRefreshMs)
            throw new LineaUserNetworkError(path, timeoutReason(refreshLimitMs))
          return this.sendRefresh(current, limited)
        })
    )
  }

  // Never repeated: success replaces the token, so a second request would be refused. A refusal clears the sign-in.
  private async sendRefresh(
    sent: StoredUserSession,
    signal: AbortSignal
  ): Promise<LineaUserSession> {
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
          session: sent,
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
    const { session } = await this.updateState((state) =>
      state.session?.proofKeyId === proofKeyId
        ? {
            ...state,
            session: {
              ...state.session,
              accessToken: refreshed.credential.accessToken,
              dpopNonce: refreshed.nonce,
              expiresAt: refreshed.credential.expiresAt,
            },
          }
        : state
    )
    if (session?.proofKeyId !== proofKeyId)
      throw new LineaUserSessionError("session_unavailable")
    return this.publicSession(session)
  }

  private revokeSession(options: RequestOptions): Promise<void> {
    return withUserRequestControl(
      options,
      revokeEndUserSessionOperation.path,
      async (signal) => {
        this.isSigningOut = true
        this.setUser(null)
        const session = await this.takeSession()
        try {
          requireUnexpired(session)
          const response = await this.requestWithSession({
            method: revokeEndUserSessionOperation.method,
            path: revokeEndUserSessionOperation.path,
            query: undefined,
            body: undefined,
            lastEventId: undefined,
            retryable: false,
            signal,
            idempotencyKey: undefined,
            session,
          })
          if (!response.ok)
            throw await parseErrorResponse(response, response.url)
        } catch (error) {
          if (!isEndedForGood(error)) throw error
        } finally {
          // A slow cleanup finishes after the call is reported over, and still removes the key.
          await this.proofKeys.remove(session.proofKeyId)
        }
      }
    )
  }

  // Before the API is asked, so that no tab waits for its answer and closing this one does not keep the user signed in.
  private async takeSession(): Promise<StoredUserSession> {
    let taken: StoredUserSession | undefined
    await this.changeUser((state) => {
      taken = state.session
      return { authorization: state.authorization, session: undefined }
    })
    if (!taken) throw new LineaUserSessionError("session_unavailable")
    return taken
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
    // Whom the call is for, before any wait in which another tab may sign someone else in.
    const subjectId = state.externalSubjectId ?? this.lastSubjectId
    const finish = request.session
      ? () => undefined
      : await this.waitForRefresh(request)
    let session: StoredUserSession
    let response: Response
    try {
      session = request.session ?? (await this.requireSession(subjectId))
      state = { ...state, externalSubjectId: session.externalSubjectId }
      response = await this.sendSessionRequest(request, session)
    } catch (error) {
      return this.retryAfterNetworkError(error, request, consume, state)
    } finally {
      finish()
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
      return this.sendWithSession(
        request.session
          ? { ...request, session: { ...session, dpopNonce: challengedNonce } }
          : request,
        consume,
        { ...state, nonceRetried: true }
      )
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

  private async waitForRefresh(request: SessionRequest): Promise<() => void> {
    const finish = await withUserRequestControl(
      { signal: request.signal, timeoutMs: callWaitLimitMs },
      request.path,
      (signal) => this.turns.startCall(signal)
    )
    return () => {
      if (request.signal?.aborted) setTimeout(finish, cancelledCallMs)
      else finish()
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
      // Firefox otherwise holds a tab's event stream back until the same one of another tab ends. Some runtimes other than browsers refuse the option.
      ...(typeof document !== "undefined" && { cache: "no-store" }),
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

  // `subjectId` is whom the call is for. Another tab may have signed someone else in since, and it must not go out as them.
  private async requireSession(
    subjectId: string | null | undefined
  ): Promise<StoredUserSession> {
    const { session, endedKeyId } = await this.state()
    if (this.isSigningOut)
      throw new LineaUserSessionError("session_unavailable")
    if (!session) {
      const hasEndedElsewhere =
        endedKeyId !== undefined &&
        endedKeyId === this.knownKeyId &&
        endedKeyId !== this.endedHereKeyId
      throw new LineaUserSessionError(
        hasEndedElsewhere ? "session_expired" : "session_unavailable"
      )
    }
    if (
      typeof subjectId === "string" &&
      subjectId !== session.externalSubjectId
    ) {
      throw new LineaUserSessionError("session_expired")
    }
    try {
      requireUnexpired(session)
    } catch (error) {
      await this.clearSession(session.proofKeyId)
      throw error
    }
    return session
  }

  private async clearTerminalSession(
    code: PublicErrorCode,
    session: StoredUserSession
  ): Promise<void> {
    if (!isTerminalSessionCode(code)) return
    // The refusal is about the token that was sent: a refresh may have replaced it since.
    await this.clearSession(session.proofKeyId, session.accessToken)
  }

  private async updateNonce(
    dpopNonce: string,
    proofKeyId: string
  ): Promise<void> {
    await this.updateState((state) =>
      state.session?.proofKeyId === proofKeyId
        ? { ...state, session: { ...state.session, dpopNonce } }
        : state
    )
  }

  // For a session that ended by itself. A sign-out goes through `takeSession`.
  private async clearSession(
    proofKeyId: string,
    onlyIfToken?: string
  ): Promise<void> {
    let isReplaced = false
    await this.updateState((state) => {
      if (state.session?.proofKeyId !== proofKeyId) return state
      // A newer token on the same key is a live session: leave it, and its key, alone.
      isReplaced =
        onlyIfToken !== undefined && state.session.accessToken !== onlyIfToken
      if (isReplaced) return state
      this.endedHereKeyId = proofKeyId
      return { ...state, session: undefined, endedKeyId: proofKeyId }
    })
    if (!isReplaced) await this.proofKeys.remove(proofKeyId)
  }

  private publicSession(session: StoredUserSession): LineaUserSession {
    return {
      environmentId: this.environmentId,
      externalSubjectId: session.externalSubjectId,
      expiresAt: session.expiresAt,
    }
  }

  // Read each time, because another tab may have signed the user out or someone else in.
  private state(): Promise<StoredUserState> {
    return this.inOrder(async () => {
      const state = await this.store.load()
      this.noticeUser(state)
      return state
    })
  }

  private updateState(change: StateChange): Promise<StoredUserState> {
    return this.inOrder(async () => {
      const state = await this.store.update(change)
      this.noticeUser(state)
      return state
    })
  }

  // For a sign-in or sign-out in this tab.
  private async changeUser(change: StateChange): Promise<void> {
    await this.inOrder(async () => {
      const state = await this.store.update(change)
      this.isSigningOut = false
      this.noticeUser(state)
    })
    tellOtherTabs(this.tabsName)
    await this.removeEarlierSession()
  }

  // Its key goes too, so a tab that still runs an earlier version can no longer act for that user.
  private async removeEarlierSession(): Promise<void> {
    try {
      const { authorization, session } = await this.earlierStore.load()
      if (!authorization && !session) return
      await this.earlierStore.update(() => ({
        authorization: undefined,
        session: undefined,
      }))
      if (session) await this.proofKeys.remove(session.proofKeyId)
    } catch {
      // Only a clean-up: the sign-in or sign-out itself has worked.
    }
  }

  private noticeUser({ session, endedKeyId }: StoredUserState): void {
    if (this.isSigningOut) return
    if (session) {
      this.knownKeyId = session.proofKeyId
      this.setUser(session.externalSubjectId)
    } else if (
      this.knownKeyId !== undefined &&
      this.knownKeyId !== endedKeyId
    ) {
      // Gone, and not because it ended: another tab signed the user out.
      this.knownKeyId = undefined
      this.setUser(null)
    } else if (this.lastSubjectId === undefined) {
      // Nobody is signed in, so the first sign-in is news.
      this.setUser(null)
    }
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
    this.stopWatching ??= watchOtherTabs(this.tabsName, () => {
      // Storage that cannot be read says nothing about the user, and the next call reports it.
      this.state().catch(() => undefined)
    })
    return () => {
      this.userChangeListeners.delete(subscription)
      if (this.userChangeListeners.size > 0) return
      this.stopWatching?.()
      this.stopWatching = undefined
    }
  }

  // One at a time, so that what was read first is not noticed last.
  private inOrder<T>(access: () => Promise<T>): Promise<T> {
    const result = this.stateAccess.then(access)
    // Keep the queue usable while the caller still receives the original failure.
    this.stateAccess = result.then(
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
