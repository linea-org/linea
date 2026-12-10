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
import { createDpopProof, createPkce, randomId } from "./proof.js"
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
  retryNetwork: boolean
  signal: AbortSignal | undefined
  idempotencyKey: string | undefined
}
type StreamConnection =
  | { outcome: "connected"; response: Response }
  | { outcome: "reconcile" }
  | { outcome: "retry" }

function shouldRetryNetwork(
  error: unknown,
  request: SessionRequest,
  alreadyRetried: boolean
): boolean {
  return (
    request.retryNetwork &&
    !alreadyRetried &&
    error instanceof LineaUserNetworkError
  )
}

/** Options for the browser/edge/native End-User client. Never takes an API key. */
export type LineaUserClientOptions = {
  environmentId: string
  /** API origin without `/v1`. Defaults to `https://api.getlinea.app`. */
  baseUrl?: string
  /** Injected when `globalThis.fetch` is missing. */
  fetch?: typeof fetch
  /** Injected when `globalThis.crypto` is missing. */
  crypto?: Crypto
  /** Durable storage. Required on React Native; browsers use IndexedDB. */
  storage?: LineaUserStorage
  /** Proof-key store. Required on React Native; private keys must stay non-extractable. */
  proofKeys?: LineaUserProofKeyStore
}

/** `redirectUri` must match the OIDC callback registered for this Environment. */
export type StartAuthorizationInput = { redirectUri: string }
/** Query params from the OIDC redirect. `state` must match `startAuthorization`. */
export type CompleteAuthorizationInput = { code: string; state: string }
/** Public session metadata. Never includes the access token or proof key. */
export type LineaUserSession = {
  environmentId: string
  externalSubjectId: string
  expiresAt: string
}
/** Filters and abort for `streamEvents`. Unknown event types are skipped. */
export type StreamEventsOptions = EventStreamQuery & {
  signal?: AbortSignal
  /** Delay before reconnecting after a drop. Defaults to 1000 ms. */
  reconnectDelayMs?: number
}
/** One item from `streamEvents`. */
export type UserEventUpdate =
  | { kind: "connected" }
  | { kind: "reconnecting" }
  | { kind: "event"; event: EventEnvelope }
  | { kind: "reconciled"; approvalRequests: ApprovalRequest[] }

/** End-User client for browsers, edge, and React Native. Uses DPoP-bound
 * sessions; never accepts an API key. */
export class LineaUserClient {
  private readonly environmentId: string
  private readonly baseUrl: string
  private readonly fetchImplementation: typeof fetch
  private readonly cryptoImplementation: Crypto
  private readonly store: UserStateStore
  private readonly proofKeys: LineaUserProofKeyStore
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
    const namespace = `${this.baseUrl}|${this.environmentId}`
    this.store = createUserStateStore(namespace, options.storage)
    this.proofKeys = createProofKeyStore(
      this.cryptoImplementation,
      namespace,
      options.proofKeys
    )
  }

  /** Starts OIDC. Persist PKCE and send the user to `authorizationUrl`. */
  async startAuthorization(
    input: StartAuthorizationInput
  ): Promise<EndUserAuthorizationResponse> {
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
      startEndUserAuthorizationOperation.response.body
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

  /** Finishes OIDC: checks state, mints a proof key, keeps only a DPoP session. */
  async completeAuthorization(
    input: CompleteAuthorizationInput
  ): Promise<LineaUserSession> {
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
      exchangeEndUserAuthorizationOperation.response.body
    )
    const proofKey = await this.proofKeys.create()
    try {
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
      await this.save({ authorization: undefined, session })
      return this.publicSession(session)
    } catch (error) {
      await this.proofKeys.remove(proofKey.id)
      throw error
    }
  }

  /** Public session metadata, or `undefined` if missing/expired (then the proof key is dropped). */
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

  /** Signs out: revokes the session server-side and deletes the local proof key. */
  async revoke(): Promise<void> {
    const session = await this.requireSession()
    try {
      const response = await this.requestWithSession({
        method: revokeEndUserSessionOperation.method,
        path: revokeEndUserSessionOperation.path,
        query: undefined,
        body: undefined,
        lastEventId: undefined,
        retryNetwork: false,
        signal: undefined,
        idempotencyKey: undefined,
      })
      if (!response.ok) throw await parseErrorResponse(response, response.url)
    } finally {
      await this.clearSession(session.proofKeyId)
    }
  }

  /** Starts connecting a connector for this user. */
  startConnectionAuthorization(
    input: StartConnectionAuthorization
  ): Promise<ConnectionAuthorizationResponse> {
    const body = startConnectionAuthorizationOperation.request.body.parse(input)
    return this.authorizedJson(
      startConnectionAuthorizationOperation.method,
      startConnectionAuthorizationOperation.path,
      body,
      startConnectionAuthorizationOperation.response.body
    )
  }

  /** Continues a Connection authorization after the popup returns. */
  launchConnectionAuthorization(
    authorizationId: string,
    input: LaunchConnectionAuthorization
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
      launchConnectionAuthorizationOperation.response.body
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

  /** Loads one Connection authorization by id. */
  getConnectionAuthorization(
    authorizationId: string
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
      getConnectionAuthorizationOperation.response.body
    )
  }

  /** Lists this user's Connections. */
  listConnections(
    query: Partial<ListConnectionsQuery> = {}
  ): Promise<ConnectionsResponse> {
    const parsed = listConnectionsOperation.request.query.parse(query)
    return this.authorizedJson(
      listConnectionsOperation.method,
      listConnectionsOperation.path,
      undefined,
      listConnectionsOperation.response.body,
      parsed
    )
  }

  /** Loads one Connection by id. */
  getConnection(connectionId: string): Promise<Connection> {
    const path = this.path(
      getConnectionOperation.path,
      "connectionId",
      connectionId
    )
    return this.authorizedJson(
      getConnectionOperation.method,
      path,
      undefined,
      getConnectionOperation.response.body
    )
  }

  /** Starts a scope upgrade for an existing Connection. */
  startConnectionScopeUpgrade(
    connectionId: string,
    input: StartConnectionScopeUpgrade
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
      startConnectionScopeUpgradeOperation.response.body
    )
  }

  /** Pages uses of a Connection. */
  listConnectionUses(
    connectionId: string,
    query: Partial<ListConnectionUsesQuery> = {}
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
      parsed
    )
  }

  /** Disconnects a Connection for this user. */
  revokeConnection(connectionId: string): Promise<Connection> {
    const path = this.path(
      revokeConnectionOperation.path,
      "connectionId",
      connectionId
    )
    return this.authorizedJson(
      revokeConnectionOperation.method,
      path,
      undefined,
      revokeConnectionOperation.response.body
    )
  }

  /** Creates a conversation. Idempotent via a client-generated key. */
  async createConversation(
    input: CreateEndUserConversation
  ): Promise<ConversationProjection> {
    const body = createEndUserConversationOperation.request.body.parse(input)
    return this.authorizedJson(
      createEndUserConversationOperation.method,
      createEndUserConversationOperation.path,
      body,
      createEndUserConversationOperation.response.body,
      undefined,
      randomId(this.cryptoImplementation)
    )
  }

  /** Pages this user's conversations. */
  listConversations(
    query: Partial<PaginationQuery> = {}
  ): Promise<PaginatedResponse<ConversationProjection>> {
    const parsed = listEndUserConversationsOperation.request.query.parse(query)
    return this.authorizedJson(
      listEndUserConversationsOperation.method,
      listEndUserConversationsOperation.path,
      undefined,
      listEndUserConversationsOperation.response.body,
      parsed
    )
  }

  /** Loads one conversation by id. */
  getConversation(conversationId: string): Promise<ConversationProjection> {
    const path = this.path(
      getEndUserConversationOperation.path,
      "conversationId",
      conversationId
    )
    return this.authorizedJson(
      getEndUserConversationOperation.method,
      path,
      undefined,
      getEndUserConversationOperation.response.body
    )
  }

  /** Appends a message. Idempotent via a client-generated key. */
  sendMessage(
    conversationId: string,
    input: CreateMessage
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
      randomId(this.cryptoImplementation)
    )
  }

  /** Pages messages in a conversation. */
  listMessages(
    conversationId: string,
    query: Partial<PaginationQuery> = {}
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
      parsed
    )
  }

  /** Starts an execution in this user's session. Idempotent via a client-generated key. */
  async startExecution(
    input: StartEndUserExecution
  ): Promise<LineaExecutionHandle> {
    const body = startEndUserExecutionOperation.request.body.parse(input)
    const execution = await this.authorizedJson(
      startEndUserExecutionOperation.method,
      startEndUserExecutionOperation.path,
      body,
      startEndUserExecutionOperation.response.body,
      undefined,
      randomId(this.cryptoImplementation)
    )
    return this.executionHandle(execution)
  }

  /** Loads one execution as a handle with `refresh()`. */
  async getExecution(executionId: string): Promise<LineaExecutionHandle> {
    return this.executionHandle(await this.readExecution(executionId))
  }

  /** Pages approval requests for this user. */
  listApprovalRequests(
    query: Partial<ListApprovalRequestsQuery> = {}
  ): Promise<PaginatedResponse<ApprovalRequest>> {
    const parsed =
      listEndUserApprovalRequestsOperation.request.query.parse(query)
    return this.authorizedJson(
      listEndUserApprovalRequestsOperation.method,
      listEndUserApprovalRequestsOperation.path,
      undefined,
      listEndUserApprovalRequestsOperation.response.body,
      parsed
    )
  }

  /** Pages pending action intents. */
  listPendingActionIntents(
    query: Partial<ListPendingActionIntentsQuery> = {}
  ): Promise<PaginatedResponse<PendingActionIntent>> {
    const parsed = listPendingActionIntentsOperation.request.query.parse(query)
    return this.authorizedJson(
      listPendingActionIntentsOperation.method,
      listPendingActionIntentsOperation.path,
      undefined,
      listPendingActionIntentsOperation.response.body,
      parsed
    )
  }

  /** Pages connector audit events this user can see. */
  listAuditEvents(
    query: Partial<PaginationQuery> = {}
  ): Promise<PaginatedResponse<EndUserConnectorAuditEvent>> {
    const parsed =
      listEndUserConnectorAuditEventsOperation.request.query.parse(query)
    return this.authorizedJson(
      listEndUserConnectorAuditEventsOperation.method,
      listEndUserConnectorAuditEventsOperation.path,
      undefined,
      listEndUserConnectorAuditEventsOperation.response.body,
      parsed
    )
  }

  /** Loads one approval request by id. */
  getApprovalRequest(approvalRequestId: string): Promise<ApprovalRequest> {
    const path = this.path(
      getEndUserApprovalRequestOperation.path,
      "approvalRequestId",
      approvalRequestId
    )
    return this.authorizedJson(
      getEndUserApprovalRequestOperation.method,
      path,
      undefined,
      getEndUserApprovalRequestOperation.response.body
    )
  }

  /** Approves or rejects an approval request. Idempotent via a client-generated key. */
  decide(
    approvalRequestId: string,
    input: DecideApprovalRequest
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
      randomId(this.cryptoImplementation)
    )
  }

  /** Authenticated event stream. Skips unknown event types; reconnects after drops. */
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
        retryNetwork: false,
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
    schema: ResponseSchema<T>
  ): Promise<T> {
    const url = this.url(path)
    const response = await fetchResponse(this.fetchImplementation, url, {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    })
    return parseJsonResponse(response, path, schema)
  }

  private async authorizedJson<T>(
    method: string,
    path: string,
    body: unknown,
    schema: ResponseSchema<T>,
    query?: Record<string, QueryValue>,
    idempotencyKey?: string
  ): Promise<T> {
    const response = await this.requestWithSession({
      method,
      path,
      query,
      body,
      lastEventId: undefined,
      retryNetwork: idempotencyKey !== undefined,
      signal: undefined,
      idempotencyKey,
    })
    return parseJsonResponse(response, path, schema)
  }

  private async requestWithSession(request: SessionRequest): Promise<Response> {
    let nonceRetried = false
    let networkRetried = false
    while (true) {
      const session = await this.requireSession()
      let response: Response
      try {
        response = await this.sendSessionRequest(request, session)
      } catch (error) {
        if (!shouldRetryNetwork(error, request, networkRetried)) throw error
        networkRetried = true
        continue
      }
      const challengedNonce = response.headers.get("dpop-nonce")
      const shouldRetryNonce =
        challengedNonce !== null &&
        challengedNonce !== session.dpopNonce &&
        response.status === 401 &&
        !nonceRetried
      if (challengedNonce && challengedNonce !== session.dpopNonce) {
        await this.updateNonce(challengedNonce, session.proofKeyId)
      }
      if (shouldRetryNonce) {
        nonceRetried = true
        continue
      }
      if (!response.ok) {
        const error = await parseErrorResponse(response, request.path)
        await this.clearTerminalSession(error.code, session.proofKeyId)
        throw error
      }
      return response
    }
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

  private async readExecution(executionId: string): Promise<PublicExecution> {
    const path = this.path(
      getEndUserExecutionOperation.path,
      "executionId",
      executionId
    )
    return this.authorizedJson(
      getEndUserExecutionOperation.method,
      path,
      undefined,
      getEndUserExecutionOperation.response.body
    )
  }

  private executionHandle(execution: PublicExecution): LineaExecutionHandle {
    return new LineaExecutionHandle(execution, (executionId) =>
      this.readExecution(executionId)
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

  private async save(state: StoredUserState): Promise<void> {
    await this.mutateState(() => this.saveState(state))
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
