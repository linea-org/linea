import { openConnectionAuthorization } from "./open-connection-authorization.js"
import type { z } from "zod"
import type { PublicErrorCode } from "@linealabs/protocol/errors"
import type {
  EventEnvelope,
  EventStreamQuery,
} from "@linealabs/protocol/events"
import {
  createEndUserConversationOperation,
  createEndUserMessageOperation,
  createEndUserSessionOperation,
  decideEndUserApprovalRequestOperation,
  exchangeEndUserAuthorizationOperation,
  getConnectionAuthorizationOperation,
  getConnectionOperation,
  getEndUserApprovalRequestOperation,
  getEndUserConversationOperation,
  getEndUserExecutionOperation,
  listConnectionUsesOperation,
  listEndUserApprovalRequestsOperation,
  listEndUserConnectorAuditEventsOperation,
  listPendingActionIntentsOperation,
  listEndUserConversationsOperation,
  listEndUserMessagesOperation,
  listConnectionsOperation,
  revokeEndUserSessionOperation,
  revokeConnectionOperation,
  launchConnectionAuthorizationOperation,
  startConnectionAuthorizationOperation,
  startConnectionScopeUpgradeOperation,
  startEndUserAuthorizationOperation,
  startEndUserExecutionOperation,
  streamEndUserEventsOperation,
} from "@linealabs/protocol/operations"
import type {
  ApprovalDecision,
  ApprovalRequest,
  Connection,
  ConnectionAuthorization,
  ConnectionAuthorizationResponse,
  LaunchConnectionAuthorization,
  ConnectionsResponse,
  ConnectionUse,
  ConversationProjection,
  CreateEndUserConversation,
  CreateMessage,
  DecideApprovalRequest,
  EndUserAuthorizationResponse,
  EndUserConnectorAuditEvent,
  ListApprovalRequestsQuery,
  ListConnectionUsesQuery,
  ListConnectionsQuery,
  ListPendingActionIntentsQuery,
  MessageProjection,
  PendingActionIntent,
  PublicExecution,
  StartEndUserExecution,
  StartConnectionAuthorization,
  StartConnectionScopeUpgrade,
} from "@linealabs/protocol/resources"
import type {
  PaginatedResponse,
  PaginationQuery,
} from "@linealabs/protocol/shared"
import { LineaExecutionHandle } from "./execution-handle.js"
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
  abortReason,
  sleep,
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

type QueryValue = string | number | readonly string[] | undefined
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
}
type SessionAttemptState = { attempt: number; nonceRetried: boolean }

const firstAttempt: SessionAttemptState = { attempt: 1, nonceRetried: false }

function nextAttempt(state: SessionAttemptState): SessionAttemptState {
  return { ...state, attempt: state.attempt + 1 }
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

export type LineaUserClientOptions = {
  environmentId: string
  baseUrl?: string
  fetch?: typeof fetch
  crypto?: Crypto
  storage?: LineaUserStorage
  proofKeys?: LineaUserProofKeyStore
}

/** Same option as the Environment client. Reuse one key to replay a call whose response was lost or that was submitted twice. */
export type IdempotencyOptions = {
  idempotencyKey?: string
}
export type StartAuthorizationInput = { redirectUri: string }
export type CompleteAuthorizationInput = { code: string; state: string }
export type LineaUserSession = {
  environmentId: string
  externalSubjectId: string
  expiresAt: string
}
export type StreamEventsOptions = EventStreamQuery & {
  signal?: AbortSignal
  reconnectDelayMs?: number
}
export type UserEventUpdate =
  | { kind: "connected" }
  | { kind: "reconnecting" }
  | { kind: "event"; event: EventEnvelope }
  | { kind: "reconciled"; approvalRequests: ApprovalRequest[] }

export class LineaUserClient {
  private readonly environmentId: string
  private readonly baseUrl: string
  private readonly fetchImplementation: typeof fetch
  private readonly cryptoImplementation: Crypto
  private readonly store: UserStateStore
  private readonly proofKeys: LineaUserProofKeyStore
  private readonly hasDurableStorage: boolean
  private statePromise: Promise<StoredUserState> | undefined
  private stateMutation = Promise.resolve()

  constructor(options: LineaUserClientOptions) {
    this.environmentId = options.environmentId
    this.baseUrl = resolveBaseUrl(options.baseUrl)
    this.fetchImplementation = options.fetch ?? globalThis.fetch
    this.cryptoImplementation = options.crypto ?? globalThis.crypto
    if (!this.fetchImplementation) {
      throw new Error("LineaUserClient requires Fetch API support")
    }
    if (!this.cryptoImplementation?.subtle) {
      throw new Error("LineaUserClient requires Web Crypto API support")
    }
    this.hasDurableStorage = hasDurableStorage(options)
    const namespace = `${this.baseUrl}|${this.environmentId}`
    this.store = createUserStateStore(namespace, options.storage)
    this.proofKeys = createProofKeyStore(
      this.cryptoImplementation,
      namespace,
      options.proofKeys
    )
  }

  // A sign-in needs both stores; failing here keeps it from starting one that cannot finish.
  private requireDurableStorage(): void {
    if (!this.hasDurableStorage) throw new Error(noDurableStorage)
  }

  startAuthorization(
    input: StartAuthorizationInput,
    options: RequestOptions = {}
  ): Promise<EndUserAuthorizationResponse> {
    return withUserRequestControl(
      options,
      startEndUserAuthorizationOperation.path,
      (signal) => this.beginAuthorization(input, signal)
    )
  }

  // Everything runs under the caller's deadline, key generation and the storage write included.
  private async beginAuthorization(
    input: StartAuthorizationInput,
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

  completeAuthorization(
    input: CompleteAuthorizationInput,
    options: RequestOptions = {}
  ): Promise<LineaUserSession> {
    return withUserRequestControl(
      options,
      exchangeEndUserAuthorizationOperation.path,
      (signal) => this.exchangeAuthorization(input, signal)
    )
  }

  private async exchangeAuthorization(
    input: CompleteAuthorizationInput,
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
      // The call may already have been reported as cancelled while the body was still arriving;
      // checked inside the queued change so a late finish can neither sign the user in nor
      // overwrite a newer sign-in.
      await this.mutateState(async () => {
        throwIfCancelled(signal)
        await this.saveState({ authorization: undefined, session })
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

  async session(): Promise<LineaUserSession | undefined> {
    const state = await this.state()
    const session = state.session
    if (!session) return undefined
    if (Date.parse(session.expiresAt) <= Date.now()) {
      await this.clearSession(session.proofKeyId)
      return undefined
    }
    return this.publicSession(session)
  }

  revoke(options: RequestOptions = {}): Promise<void> {
    return withUserRequestControl(
      options,
      revokeEndUserSessionOperation.path,
      async (signal) => {
        const session = await this.requireSession()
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
          })
          if (!response.ok)
            throw await parseErrorResponse(response, response.url)
        } finally {
          // The call is raced against its deadline, so a slow cleanup finishes after the call
          // has been reported as over; the session is still removed.
          await this.clearSession(session.proofKeyId)
        }
      }
    )
  }

  startConnectionAuthorization(
    input: StartConnectionAuthorization,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorizationResponse> {
    const body = startConnectionAuthorizationOperation.request.body.parse(input)
    return this.authorizedJson(
      startConnectionAuthorizationOperation.method,
      startConnectionAuthorizationOperation.path,
      body,
      startConnectionAuthorizationOperation.response.body,
      undefined,
      undefined,
      options
    )
  }

  launchConnectionAuthorization(
    authorizationId: string,
    input: LaunchConnectionAuthorization,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorizationResponse> {
    const path = this.path(
      launchConnectionAuthorizationOperation.path,
      "authorizationId",
      authorizationId
    )
    const body =
      launchConnectionAuthorizationOperation.request.body.parse(input)
    return this.authorizedJson(
      launchConnectionAuthorizationOperation.method,
      path,
      body,
      launchConnectionAuthorizationOperation.response.body,
      undefined,
      undefined,
      options
    )
  }

  /** Requires a user-opened popup, a same-origin returnUri, and an opener policy allowing cross-origin popups. */
  openConnectionAuthorization(
    authorization: ConnectionAuthorizationResponse,
    popup: Window
  ): Promise<void> {
    return openConnectionAuthorization(authorization, popup, (input) =>
      this.launchConnectionAuthorization(authorization.authorizationId, input)
    )
  }

  getConnectionAuthorization(
    authorizationId: string,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorization> {
    const path = this.path(
      getConnectionAuthorizationOperation.path,
      "authorizationId",
      authorizationId
    )
    return this.authorizedJson(
      getConnectionAuthorizationOperation.method,
      path,
      undefined,
      getConnectionAuthorizationOperation.response.body,
      undefined,
      undefined,
      options
    )
  }

  listConnections(
    query: Partial<ListConnectionsQuery> = {},
    options: RequestOptions = {}
  ): Promise<ConnectionsResponse> {
    const parsed = listConnectionsOperation.request.query.parse(query)
    return this.authorizedJson(
      listConnectionsOperation.method,
      listConnectionsOperation.path,
      undefined,
      listConnectionsOperation.response.body,
      parsed,
      undefined,
      options
    )
  }

  getConnection(
    connectionId: string,
    options: RequestOptions = {}
  ): Promise<Connection> {
    const path = this.path(
      getConnectionOperation.path,
      "connectionId",
      connectionId
    )
    return this.authorizedJson(
      getConnectionOperation.method,
      path,
      undefined,
      getConnectionOperation.response.body,
      undefined,
      undefined,
      options
    )
  }

  startConnectionScopeUpgrade(
    connectionId: string,
    input: StartConnectionScopeUpgrade,
    options: RequestOptions = {}
  ): Promise<ConnectionAuthorizationResponse> {
    const path = this.path(
      startConnectionScopeUpgradeOperation.path,
      "connectionId",
      connectionId
    )
    const body = startConnectionScopeUpgradeOperation.request.body.parse(input)
    return this.authorizedJson(
      startConnectionScopeUpgradeOperation.method,
      path,
      body,
      startConnectionScopeUpgradeOperation.response.body,
      undefined,
      undefined,
      options
    )
  }

  listConnectionUses(
    connectionId: string,
    query: Partial<ListConnectionUsesQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<ConnectionUse>> {
    const path = this.path(
      listConnectionUsesOperation.path,
      "connectionId",
      connectionId
    )
    const parsed = listConnectionUsesOperation.request.query.parse(query)
    return this.authorizedJson(
      listConnectionUsesOperation.method,
      path,
      undefined,
      listConnectionUsesOperation.response.body,
      parsed,
      undefined,
      options
    )
  }

  revokeConnection(
    connectionId: string,
    options: RequestOptions = {}
  ): Promise<Connection> {
    const path = this.path(
      revokeConnectionOperation.path,
      "connectionId",
      connectionId
    )
    return this.authorizedJson(
      revokeConnectionOperation.method,
      path,
      undefined,
      revokeConnectionOperation.response.body,
      undefined,
      undefined,
      options
    )
  }

  async createConversation(
    input: CreateEndUserConversation,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<ConversationProjection> {
    const body = createEndUserConversationOperation.request.body.parse(input)
    return this.authorizedJson(
      createEndUserConversationOperation.method,
      createEndUserConversationOperation.path,
      body,
      createEndUserConversationOperation.response.body,
      undefined,
      this.idempotencyKey(options),
      options
    )
  }

  listConversations(
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<ConversationProjection>> {
    const parsed = listEndUserConversationsOperation.request.query.parse(query)
    return this.authorizedJson(
      listEndUserConversationsOperation.method,
      listEndUserConversationsOperation.path,
      undefined,
      listEndUserConversationsOperation.response.body,
      parsed,
      undefined,
      options
    )
  }

  getConversation(
    conversationId: string,
    options: RequestOptions = {}
  ): Promise<ConversationProjection> {
    const path = this.path(
      getEndUserConversationOperation.path,
      "conversationId",
      conversationId
    )
    return this.authorizedJson(
      getEndUserConversationOperation.method,
      path,
      undefined,
      getEndUserConversationOperation.response.body,
      undefined,
      undefined,
      options
    )
  }

  sendMessage(
    conversationId: string,
    input: CreateMessage,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<MessageProjection> {
    const path = this.path(
      createEndUserMessageOperation.path,
      "conversationId",
      conversationId
    )
    const body = createEndUserMessageOperation.request.body.parse(input)
    return this.authorizedJson(
      createEndUserMessageOperation.method,
      path,
      body,
      createEndUserMessageOperation.response.body,
      undefined,
      this.idempotencyKey(options),
      options
    )
  }

  listMessages(
    conversationId: string,
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<MessageProjection>> {
    const path = this.path(
      listEndUserMessagesOperation.path,
      "conversationId",
      conversationId
    )
    const parsed = listEndUserMessagesOperation.request.query.parse(query)
    return this.authorizedJson(
      listEndUserMessagesOperation.method,
      path,
      undefined,
      listEndUserMessagesOperation.response.body,
      parsed,
      undefined,
      options
    )
  }

  async startExecution(
    input: StartEndUserExecution,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<LineaExecutionHandle> {
    const body = startEndUserExecutionOperation.request.body.parse(input)
    const execution = await this.authorizedJson(
      startEndUserExecutionOperation.method,
      startEndUserExecutionOperation.path,
      body,
      startEndUserExecutionOperation.response.body,
      undefined,
      this.idempotencyKey(options),
      options
    )
    return this.executionHandle(execution)
  }

  async getExecution(
    executionId: string,
    options: RequestOptions = {}
  ): Promise<LineaExecutionHandle> {
    return this.executionHandle(await this.readExecution(executionId, options))
  }

  listApprovalRequests(
    query: Partial<ListApprovalRequestsQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<ApprovalRequest>> {
    const parsed =
      listEndUserApprovalRequestsOperation.request.query.parse(query)
    return this.authorizedJson(
      listEndUserApprovalRequestsOperation.method,
      listEndUserApprovalRequestsOperation.path,
      undefined,
      listEndUserApprovalRequestsOperation.response.body,
      parsed,
      undefined,
      options
    )
  }

  listPendingActionIntents(
    query: Partial<ListPendingActionIntentsQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<PendingActionIntent>> {
    const parsed = listPendingActionIntentsOperation.request.query.parse(query)
    return this.authorizedJson(
      listPendingActionIntentsOperation.method,
      listPendingActionIntentsOperation.path,
      undefined,
      listPendingActionIntentsOperation.response.body,
      parsed,
      undefined,
      options
    )
  }

  listAuditEvents(
    query: Partial<PaginationQuery> = {},
    options: RequestOptions = {}
  ): Promise<PaginatedResponse<EndUserConnectorAuditEvent>> {
    const parsed =
      listEndUserConnectorAuditEventsOperation.request.query.parse(query)
    return this.authorizedJson(
      listEndUserConnectorAuditEventsOperation.method,
      listEndUserConnectorAuditEventsOperation.path,
      undefined,
      listEndUserConnectorAuditEventsOperation.response.body,
      parsed,
      undefined,
      options
    )
  }

  getApprovalRequest(
    approvalRequestId: string,
    options: RequestOptions = {}
  ): Promise<ApprovalRequest> {
    const path = this.path(
      getEndUserApprovalRequestOperation.path,
      "approvalRequestId",
      approvalRequestId
    )
    return this.authorizedJson(
      getEndUserApprovalRequestOperation.method,
      path,
      undefined,
      getEndUserApprovalRequestOperation.response.body,
      undefined,
      undefined,
      options
    )
  }

  decide(
    approvalRequestId: string,
    input: DecideApprovalRequest,
    options: IdempotencyOptions & RequestOptions = {}
  ): Promise<ApprovalDecision> {
    const path = this.path(
      decideEndUserApprovalRequestOperation.path,
      "approvalRequestId",
      approvalRequestId
    )
    const body = decideEndUserApprovalRequestOperation.request.body.parse(input)
    return this.authorizedJson(
      decideEndUserApprovalRequestOperation.method,
      path,
      body,
      decideEndUserApprovalRequestOperation.response.body,
      undefined,
      this.idempotencyKey(options),
      options
    )
  }

  async *streamEvents(
    options: StreamEventsOptions = {}
  ): AsyncGenerator<UserEventUpdate> {
    const query = streamEndUserEventsOperation.request.query.parse({
      conversationId: options.conversationId,
      eventType: options.eventType,
    })
    let cursor: string | undefined
    while (!options.signal?.aborted) {
      const connection = await this.openEventConnection(query, cursor, options)
      if (connection.outcome === "reconcile") {
        yield {
          kind: "reconciled",
          approvalRequests: await this.listAllApprovalRequests(
            options.conversationId
          ),
        }
        cursor = undefined
        continue
      }
      if (connection.outcome === "retry") {
        yield { kind: "reconnecting" }
        await waitForReconnect(
          options.reconnectDelayMs ?? DEFAULT_RECONNECT_DELAY_MS,
          options.signal
        )
        continue
      }
      yield { kind: "connected" }
      for await (const event of this.readEventConnection(connection.response)) {
        cursor = event.id
        if (isKnownEvent(event)) yield { kind: "event", event }
      }
      yield { kind: "reconnecting" }
      await waitForReconnect(
        options.reconnectDelayMs ?? DEFAULT_RECONNECT_DELAY_MS,
        options.signal
      )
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
        // Read inside the retry loop: a body that drops after the headers is as retryable as a
        // connection that drops before them.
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
    const session = await this.requireSession()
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
    await this.clearTerminalSession(error.code, session.proofKeyId)
    throw error
  }

  private async sendSessionRequest(
    request: SessionRequest,
    session: StoredUserSession
  ): Promise<Response> {
    const url = this.url(request.path, request.query)
    const proof = await createDpopProof({
      crypto: this.cryptoImplementation,
      sign: (data) => this.proofKeys.sign(session.proofKeyId, data),
      publicJwk: session.publicJwk,
      method: request.method,
      url,
      nonce: session.dpopNonce,
      accessToken: session.accessToken,
      now: Date.now(),
    })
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

  private async readExecution(
    executionId: string,
    options?: RequestOptions
  ): Promise<PublicExecution> {
    const path = this.path(
      getEndUserExecutionOperation.path,
      "executionId",
      executionId
    )
    return this.authorizedJson(
      getEndUserExecutionOperation.method,
      path,
      undefined,
      getEndUserExecutionOperation.response.body,
      undefined,
      undefined,
      options
    )
  }

  private executionHandle(execution: PublicExecution): LineaExecutionHandle {
    return new LineaExecutionHandle(execution, (executionId, options) =>
      this.readExecution(executionId, options)
    )
  }

  private async listAllApprovalRequests(
    conversationId: string | undefined
  ): Promise<ApprovalRequest[]> {
    const approvalRequests: ApprovalRequest[] = []
    let cursor: string | undefined
    do {
      const page = await this.listApprovalRequests({
        conversationId,
        cursor,
        limit: 100,
      })
      approvalRequests.push(...page.data)
      cursor = page.nextCursor ?? undefined
    } while (cursor)
    return approvalRequests
  }

  private async requireSession(): Promise<StoredUserSession> {
    const state = await this.state()
    if (!state.session) throw new LineaUserSessionError("session_unavailable")
    if (Date.parse(state.session.expiresAt) <= Date.now()) {
      await this.clearSession(state.session.proofKeyId)
      throw new LineaUserSessionError("session_expired")
    }
    return state.session
  }

  private async clearTerminalSession(
    code: PublicErrorCode,
    proofKeyId: string
  ): Promise<void> {
    if (!isTerminalSessionCode(code)) return
    await this.clearSession(proofKeyId)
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

  private clearSession(proofKeyId: string): Promise<void> {
    return this.mutateState(async () => {
      const state = await this.state()
      if (state.session?.proofKeyId === proofKeyId) {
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
    this.statePromise ??= this.store.load()
    return this.statePromise
  }

  private async saveState(state: StoredUserState): Promise<void> {
    await this.store.save(state)
    this.statePromise = Promise.resolve(state)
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

  private path(template: string, name: string, value: string): string {
    return template.replace(`{${name}}`, encodeURIComponent(value))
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
