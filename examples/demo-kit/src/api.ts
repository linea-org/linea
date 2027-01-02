import type {
  ApprovalDecision,
  ApprovalRequest,
  Conversation,
  EventEnvelope,
  Execution,
  LineaUserApiError,
  Message,
} from "@linealabs/sdk/user"

type ErrorCode = LineaUserApiError["code"]

/** How the demo API behaves. `loading` never answers, `empty` lists nothing. */
export type DemoMode = "normal" | "loading" | "empty" | "offline" | "error"

/** One message from the user and the run it started, for a scripted reply. */
export type DemoTurn = { message: Message; executionId: string }

export type DemoApiOptions = {
  /** Plays the part of the Workflow for each message the user sends. */
  onMessage?: (turn: DemoTurn) => Promise<void>
}

/** Someone who can sign in. Each sees only their own data. */
export type DemoPerson = { id: string; name: string }

type Stream = {
  personId: string
  conversationId: string | null
  eventTypes: string[]
  send: (event: EventEnvelope) => void
  close: () => void
}

type Failure = { method: string; pathname: RegExp; code: ErrorCode }

class Refusal extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

/** The `.invalid` domain never resolves, so a request that got past the demo could not reach anything. */
export const demoBaseUrl = "https://linea-demo.invalid"
export const demoEnvironmentId = "80000000-0000-4000-8000-000000000008"
const demoWorkflowId = "50000000-0000-4000-8000-000000000005"
export const people: readonly [DemoPerson, DemoPerson] = [
  { id: "90000000-0000-4000-8000-000000000009", name: "Nadia" },
  { id: "91000000-0000-4000-8000-000000000009", name: "Sam" },
]
const latencyMs = 350
const slowLatencyMs = 5_000
// The limits of the real API, for one person.
const maximumStreams = 3
const sessionLifetimeMs = 15 * 60_000

export function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString()
}

export function wait(durationMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, durationMs))
}

// Stops waiting when the SDK cancels the request, as fetch does.
function waitOrAbort(
  durationMs: number | undefined,
  signal: AbortSignal | null | undefined
): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () =>
      reject(new DOMException("The request was aborted", "AbortError"))
    if (signal?.aborted) return abort()
    signal?.addEventListener("abort", abort, { once: true })
    if (durationMs === undefined) return
    setTimeout(() => {
      signal?.removeEventListener("abort", abort)
      resolve()
    }, durationMs)
  })
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

function token(prefix: string): string {
  return `${prefix}${crypto.randomUUID().replaceAll("-", "")}`
}

// The last character says whose token it is, so one kept from before a reload still does.
function accessTokenFor(personId: string): string {
  const index = people.findIndex(({ id }) => id === personId)
  return `${token("lnu_").slice(0, -1)}${index}`
}

function ownerOf(accessToken: string): string {
  return (people[Number(accessToken.at(-1))] ?? people[0]).id
}

/**
 * Answers the end-user API in memory. Pass `fetch` to a real `LineaUser`: sign-in, DPoP proofs, retries,
 * response validation and the event stream all still run in the SDK.
 */
export class DemoApi {
  private mode: DemoMode = "normal"
  private isSlow = false
  private personId = people[0].id
  private readonly conversations = new Map<string, Conversation>()
  private readonly messages: Message[] = []
  private readonly executions = new Map<string, Execution>()
  private readonly approvals = new Map<string, ApprovalRequest>()
  private readonly settled = new Map<
    string,
    (request: ApprovalRequest) => void
  >()
  private readonly decisions = new Map<string, ApprovalDecision>()
  private readonly streams = new Set<Stream>()
  private readonly revokedTokens = new Set<string>()
  private readonly failures: Failure[] = []
  private latestToken: string | undefined

  constructor(private readonly options: DemoApiOptions = {}) {}

  setMode(mode: DemoMode): void {
    this.mode = mode
    if (mode === "offline") this.closeStreams()
  }

  /** Holds back each answer that is ready, so that it can arrive after the user has changed. */
  setSlow(isSlow: boolean): void {
    this.isSlow = isSlow
  }

  /** Who signs in next, and whose runs start outside a Conversation. */
  setPerson(personId: string): void {
    this.personId = personId
  }

  /** Makes the next matching request fail once. */
  failNext(failure: Failure): void {
    this.failures.push(failure)
  }

  endSession(): void {
    if (this.latestToken) this.revokedTokens.add(this.latestToken)
    this.closeStreams()
  }

  addConversation(
    title: string | null,
    lastActivityAt: string,
    personId = this.personId,
    workflowId = demoWorkflowId
  ): Conversation {
    const conversation: Conversation = {
      id: crypto.randomUUID(),
      environmentId: demoEnvironmentId,
      workflowId,
      externalSubjectId: personId,
      externalThreadKey: null,
      title,
      metadata: {},
      environment: "production",
      status: "active",
      lastActivityAt,
      createdAt: lastActivityAt,
      updatedAt: lastActivityAt,
    }
    this.conversations.set(conversation.id, conversation)
    return conversation
  }

  /** The Workflow that answers in a Conversation. */
  workflowOf(conversationId: string): string {
    return this.found(this.conversations.get(conversationId)).workflowId
  }

  addMessage(
    input: Pick<Message, "conversationId" | "role" | "content"> &
      Partial<Pick<Message, "executionId" | "respondsToMessageId">>,
    createdAt = new Date().toISOString()
  ): Message {
    const message: Message = {
      id: crypto.randomUUID(),
      clientMessageId: null,
      executionId: null,
      respondsToMessageId: null,
      ...input,
      sequence: this.messages.length + 1,
      createdAt,
    }
    this.messages.push(message)
    const conversation = this.conversations.get(input.conversationId)
    if (conversation) {
      this.conversations.set(conversation.id, {
        ...conversation,
        lastActivityAt: createdAt,
        updatedAt: createdAt,
      })
    }
    return message
  }

  startRun(
    conversationId: string | null,
    createdAt = new Date().toISOString(),
    personId = this.personId
  ): string {
    const id = crypto.randomUUID()
    const conversation = this.conversations.get(conversationId ?? "")
    this.executions.set(id, {
      id,
      environmentId: demoEnvironmentId,
      workflowId: conversation?.workflowId ?? demoWorkflowId,
      externalSubjectId: conversation?.externalSubjectId ?? personId,
      conversationId,
      status: "queued",
      output: null,
      error: null,
      createdAt,
      startedAt: null,
      completedAt: null,
    })
    return id
  }

  setRunning(executionId: string): void {
    this.updateRun(executionId, {
      status: "running",
      startedAt: new Date().toISOString(),
    })
  }

  succeed(executionId: string, output: Execution["output"] = null): void {
    this.finishRun(executionId, { status: "succeeded", output })
  }

  // The real API has one fixed message for each code, so give that one.
  fail(executionId: string, error: NonNullable<Execution["error"]>): void {
    this.finishRun(executionId, { status: "failed", error })
  }

  /** Writes the reply to a turn and finishes its run. */
  reply({ message, executionId }: DemoTurn, content: string): void {
    this.addMessage({
      conversationId: message.conversationId,
      role: "assistant",
      content,
      executionId,
      respondsToMessageId: message.id,
    })
    this.succeed(executionId)
  }

  /** Pauses a run on a new Approval Request; `settled` resolves once it is decided or cancelled. */
  requestApproval(
    executionId: string,
    display: ApprovalRequest["display"],
    { requestedAt = new Date().toISOString(), expiresInMinutes = 60 } = {}
  ): { id: string; settled: Promise<ApprovalRequest> } {
    const conversationId = this.run(executionId).conversationId
    const id = crypto.randomUUID()
    this.updateRun(executionId, {
      status: "paused",
      startedAt: this.run(executionId).startedAt ?? requestedAt,
    })
    this.approvals.set(id, {
      id,
      executionId,
      conversationId,
      status: "pending",
      version: 1,
      display,
      requestedAt,
      expiresAt: new Date(Date.now() + expiresInMinutes * 60_000).toISOString(),
      cancelledAt: null,
      decision: null,
    })
    const settled = new Promise<ApprovalRequest>((resolve) => {
      this.settled.set(id, resolve)
    })
    this.emit("approval_request.created", conversationId, {
      approvalRequestId: id,
      executionId,
    })
    return { id, settled }
  }

  /** The signed-in person's Approval Request that has waited longest. */
  firstWaiting(): string | undefined {
    return [...this.approvals.values()].find(
      (request) =>
        request.status === "pending" && this.owns(this.personId, request)
    )?.id
  }

  /** The Workflow decides what happens when nobody answers in time. */
  timeOut(
    approvalRequestId: string,
    outcome: ApprovalDecision["outcome"] = "rejected"
  ): void {
    this.decide(approvalRequestId, {
      id: crypto.randomUUID(),
      outcome,
      reason: "timeout",
      comment: null,
      decidedAt: new Date().toISOString(),
    })
  }

  cancel(approvalRequestId: string): void {
    const request = this.approvals.get(approvalRequestId)
    if (request?.status !== "pending") return
    this.settle(
      {
        ...request,
        status: "cancelled",
        version: request.version + 1,
        cancelledAt: new Date().toISOString(),
      },
      "approval_request.cancelled"
    )
  }

  readonly fetch: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input)
    const method = init?.method ?? "GET"
    const body: unknown =
      typeof init?.body === "string" ? JSON.parse(init.body) : undefined
    const headers = new Headers(init?.headers)
    if (this.mode === "offline") throw new TypeError("Failed to fetch")
    const isSignIn =
      method === "POST" && url.pathname.startsWith("/v1/user-sessions")
    await waitOrAbort(
      this.mode === "loading" && !isSignIn ? undefined : latencyMs,
      init?.signal
    )
    const response = this.respond(method, url, body, headers, init?.signal)
    const isStream = url.pathname === "/v1/user/events"
    if (this.isSlow && !isSignIn && !isStream) {
      await waitOrAbort(slowLatencyMs, init?.signal)
    }
    return response
  }

  private respond(
    method: string,
    url: URL,
    body: unknown,
    headers: Headers,
    signal: AbortSignal | null | undefined
  ): Response {
    try {
      if (method === "POST" && url.pathname.startsWith("/v1/user-sessions")) {
        return this.signIn(url.pathname, headers)
      }
      const accessToken = this.authorize(headers)
      if (method === "DELETE" && url.pathname === "/v1/user-sessions/current") {
        this.revokedTokens.add(accessToken)
        return new Response(null, { status: 204 })
      }
      const personId = ownerOf(accessToken)
      this.failIfAsked(method, url.pathname)
      if (url.pathname === "/v1/user/events") {
        return this.openStream(url, personId, signal)
      }
      return this.answer(personId, method, url, body, headers)
    } catch (cause) {
      if (!(cause instanceof Refusal)) throw cause
      return json(cause.status, {
        error: { code: cause.code, message: cause.message },
      })
    }
  }

  private owns(
    personId: string,
    item: Conversation | Execution | ApprovalRequest
  ): boolean {
    const owned = "executionId" in item ? this.run(item.executionId) : item
    return owned.externalSubjectId === personId
  }

  // Someone else's data answers as if it did not exist, as the real API does.
  private ownedBy<T extends Conversation | Execution | ApprovalRequest>(
    personId: string,
    item: T | undefined
  ): T {
    return this.found(item && this.owns(personId, item) ? item : undefined)
  }

  private approvalOf(personId: string, id: string): ApprovalRequest {
    const request = this.approvals.get(id)
    if (request && this.owns(personId, request)) return request
    throw new Refusal(
      "approval_request_wrong_subject",
      404,
      "Approval Request is unavailable"
    )
  }

  private signIn(pathname: string, headers: Headers): Response {
    const expiresAt = new Date(Date.now() + sessionLifetimeMs).toISOString()
    if (pathname.endsWith("/authorization")) {
      const state = `${token("s")}${token("s")}`.slice(0, 43)
      return json(201, {
        authorizationUrl: `${demoBaseUrl}/sign-in?state=${state}`,
      })
    }
    if (pathname.endsWith("/exchange")) {
      return json(201, {
        environmentId: demoEnvironmentId,
        externalSubjectId: this.personId,
        exchangeToken: token("lnx_"),
        dpopNonce: token("n"),
        expiresAt,
      })
    }
    const isRefresh = pathname.endsWith("/refresh")
    this.latestToken = accessTokenFor(
      isRefresh ? ownerOf(this.authorize(headers)) : this.personId
    )
    return json(isRefresh ? 200 : 201, {
      accessToken: this.latestToken,
      tokenType: "DPoP",
      dpopNonce: token("n"),
      expiresAt,
    })
  }

  private authorize(headers: Headers): string {
    const accessToken = headers.get("authorization")?.replace("DPoP ", "")
    if (!accessToken || !headers.has("dpop")) {
      throw new Refusal("authentication_failed", 401, "Sign in first")
    }
    if (this.revokedTokens.has(accessToken)) {
      throw new Refusal("session_revoked", 401, "The session was revoked")
    }
    // A session the browser kept from before a reload is still good here.
    this.latestToken = accessToken
    return accessToken
  }

  private failIfAsked(method: string, pathname: string): void {
    const index = this.failures.findIndex(
      (failure) => failure.method === method && failure.pathname.test(pathname)
    )
    const [failure] = index === -1 ? [] : this.failures.splice(index, 1)
    if (failure) {
      throw new Refusal(failure.code, 500, "The request could not be completed")
    }
    if (this.mode === "error") {
      throw new Refusal("internal_error", 500, "Something went wrong")
    }
  }

  private answer(
    personId: string,
    method: string,
    url: URL,
    body: unknown,
    headers: Headers
  ): Response {
    const [, , , resource, id = "", child] = url.pathname.split("/")
    const route = [`${method} ${resource}`, id && "id", child]
      .filter(Boolean)
      .join("/")
    switch (route) {
      case "GET conversations":
        return this.page(
          [...this.conversations.values()]
            .filter((conversation) => this.owns(personId, conversation))
            .sort((left, right) =>
              right.lastActivityAt.localeCompare(left.lastActivityAt)
            )
        )
      case "POST conversations": {
        const { title, workflowId } = (body ?? {}) as {
          title?: string
          workflowId?: string
        }
        const now = new Date().toISOString()
        return json(
          201,
          this.addConversation(title ?? null, now, personId, workflowId)
        )
      }
      case "GET conversations/id":
        return json(200, this.ownedBy(personId, this.conversations.get(id)))
      case "GET conversations/id/messages":
        this.ownedBy(personId, this.conversations.get(id))
        return json(200, this.messagePage(id, url.searchParams))
      case "POST conversations/id/messages":
        this.ownedBy(personId, this.conversations.get(id))
        return json(201, this.receiveMessage(id, body))
      case "GET executions/id":
        return json(200, this.ownedBy(personId, this.executions.get(id)))
      case "GET approval-requests": {
        const conversationId = url.searchParams.get("conversationId")
        return this.page(
          [...this.approvals.values()].filter(
            (request) =>
              request.status === "pending" &&
              this.owns(personId, request) &&
              (!conversationId || request.conversationId === conversationId)
          )
        )
      }
      case "GET approval-requests/id":
        return json(200, this.approvalOf(personId, id))
      case "POST approval-requests/id/decisions":
        this.approvalOf(personId, id)
        return json(201, this.receiveDecision(id, body, headers))
      default:
        throw new Refusal(
          "resource_not_found",
          404,
          `The demo does not answer ${method} ${url.pathname}`
        )
    }
  }

  // The newest Messages come first, a page at a time, each page in order.
  private messagePage(conversationId: string, query: URLSearchParams) {
    const all = this.messages.filter(
      (item) => item.conversationId === conversationId
    )
    const end = Number(query.get("cursor") ?? all.length)
    const start = Math.max(0, end - Number(query.get("limit") ?? 50))
    return {
      data: all.slice(start, end),
      nextCursor: start > 0 ? String(start) : null,
    }
  }

  private page(data: unknown[]): Response {
    return json(200, {
      data: this.mode === "empty" ? [] : data,
      nextCursor: null,
    })
  }

  private receiveMessage(conversationId: string, body: unknown): Message {
    const { content } = (body ?? {}) as { content?: unknown }
    if (typeof content !== "string" || content.trim() === "") {
      throw new Refusal("validation_failed", 400, "content must be some text")
    }
    const executionId = this.startRun(conversationId)
    const message = this.addMessage({
      conversationId,
      role: "user",
      content,
      executionId,
    })
    void this.options.onMessage?.({ message, executionId })
    return message
  }

  private receiveDecision(
    approvalRequestId: string,
    body: unknown,
    headers: Headers
  ): ApprovalDecision {
    const givenKey = headers.get("idempotency-key")
    const key = givenKey && `${approvalRequestId} ${givenKey}`
    const earlier = key && this.decisions.get(key)
    if (earlier) return earlier
    const { decision, comment } = (body ?? {}) as {
      decision?: unknown
      comment?: string
    }
    if (decision !== "approved" && decision !== "rejected") {
      throw new Refusal(
        "validation_failed",
        400,
        "decision must be approved or rejected"
      )
    }
    const recorded: ApprovalDecision = {
      id: crypto.randomUUID(),
      outcome: decision,
      reason: "human",
      comment: comment ?? null,
      decidedAt: new Date().toISOString(),
    }
    this.decide(approvalRequestId, recorded)
    if (key) this.decisions.set(key, recorded)
    return recorded
  }

  private decide(id: string, decision: ApprovalDecision): void {
    const request = this.found(this.approvals.get(id))
    if (request.status === "cancelled") {
      throw new Refusal(
        "approval_request_cancelled",
        409,
        "This request was cancelled"
      )
    }
    if (request.status === "decided") {
      throw new Refusal(
        "approval_request_already_decided",
        409,
        "This request was already decided"
      )
    }
    this.settle(
      { ...request, status: "decided", version: request.version + 1, decision },
      "approval_request.decided"
    )
  }

  private settle(
    request: ApprovalRequest,
    type: "approval_request.decided" | "approval_request.cancelled"
  ): void {
    this.approvals.set(request.id, request)
    this.updateRun(request.executionId, { status: "running" })
    this.emit(type, request.conversationId, {
      approvalRequestId: request.id,
      executionId: request.executionId,
    })
    this.settled.get(request.id)?.(request)
    this.settled.delete(request.id)
  }

  private finishRun(
    executionId: string,
    change: Pick<Execution, "status"> &
      Partial<Pick<Execution, "output" | "error">>
  ): void {
    this.updateRun(executionId, {
      ...change,
      completedAt: new Date().toISOString(),
    })
    this.emit(
      change.status === "succeeded"
        ? "execution.completed"
        : "execution.failed",
      this.run(executionId).conversationId,
      { executionId }
    )
  }

  private updateRun(
    executionId: string,
    change: Partial<
      Pick<
        Execution,
        "status" | "output" | "error" | "startedAt" | "completedAt"
      >
    >
  ): void {
    this.executions.set(executionId, { ...this.run(executionId), ...change })
  }

  private run(executionId: string): Execution {
    return this.found(this.executions.get(executionId))
  }

  private found<T>(value: T | undefined): T {
    if (value === undefined) {
      throw new Refusal("resource_not_found", 404, "Resource not found")
    }
    return value
  }

  private openStream(
    url: URL,
    personId: string,
    signal: AbortSignal | null | undefined
  ): Response {
    const open = [...this.streams].filter(
      (stream) => stream.personId === personId
    )
    if (open.length >= maximumStreams) {
      throw new Refusal("rate_limited", 429, "Too many event streams")
    }
    const encoder = new TextEncoder()
    let stream: Stream | undefined
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const opened: Stream = {
          personId,
          conversationId: url.searchParams.get("conversationId"),
          eventTypes: url.searchParams.getAll("eventType"),
          send: (event) =>
            controller.enqueue(
              encoder.encode(
                `id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`
              )
            ),
          close: () => {
            if (this.streams.delete(opened)) controller.close()
          },
        }
        stream = opened
        this.streams.add(opened)
        controller.enqueue(encoder.encode(": connected\n\n"))
        signal?.addEventListener("abort", opened.close, { once: true })
      },
      cancel: () => {
        if (stream) this.streams.delete(stream)
      },
    })
    return new Response(body, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    })
  }

  private closeStreams(): void {
    for (const stream of this.streams) stream.close()
  }

  private emit(
    type: EventEnvelope["type"],
    conversationId: string | null,
    data: { executionId: string; approvalRequestId?: string }
  ): void {
    const personId = this.run(data.executionId).externalSubjectId
    const event: EventEnvelope = {
      id: crypto.randomUUID(),
      type,
      version: 1,
      createdAt: new Date().toISOString(),
      environmentId: demoEnvironmentId,
      data: conversationId ? { ...data, conversationId } : data,
    }
    for (const stream of this.streams) {
      if (
        stream.personId === personId &&
        (!stream.conversationId || stream.conversationId === conversationId) &&
        (stream.eventTypes.length === 0 || stream.eventTypes.includes(type))
      ) {
        stream.send(event)
      }
    }
  }
}
