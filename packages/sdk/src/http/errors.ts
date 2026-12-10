import type { PublicErrorCode } from "@linealabs/protocol/errors"

/**
 * Thrown for any non-2xx HTTP response from the platform API. `body` is the best-effort parsed
 * JSON error payload — its shape is NOT uniform: most Nest exceptions produce
 * `{ statusCode, message, error }` with `message: string`, but a request rejected by Zod
 * validation produces `{ statusCode, message }` where `message` is an array of Zod issue objects,
 * not a string. Treat `body` as `unknown` and inspect it defensively; `message` on this error
 * itself is always a plain, readable string regardless of which shape the body was.
 */
export class LineaApiError extends Error {
  readonly status: number
  readonly endpoint: string
  readonly body: unknown
  readonly code: PublicErrorCode | undefined
  readonly retryAfter: number | undefined

  constructor(params: {
    status: number
    endpoint: string
    body: unknown
    message: string
    code?: PublicErrorCode
    retryAfter?: number
  }) {
    super(params.message)
    this.name = "LineaApiError"
    this.status = params.status
    this.endpoint = params.endpoint
    this.body = params.body
    this.code = params.code
    this.retryAfter = params.retryAfter
  }

  override toString(): string {
    return `LineaApiError: ${this.status} on ${this.endpoint} — ${this.message}`
  }
}

/** The cause stays on `cause`; its text is left out of the message because messages are logged. */
export function networkErrorMessage(endpoint: string, cause: unknown): string {
  const suffix = cause instanceof Error && cause.name ? ` (${cause.name})` : ""
  return `Network error calling ${endpoint}${suffix}`
}

/** Thrown when a request never reached the server (DNS failure, connection refused, the
 * `timeoutMs` deadline) — distinct from `LineaApiError`, which means the server responded, just
 * with an error status. When the deadline ended the call, `cause.name` is `TimeoutError`. A call
 * ended by the caller's `signal` does not throw this; it rejects with the signal's own reason. */
export class LineaNetworkError extends Error {
  readonly endpoint: string
  override readonly cause: unknown

  constructor(params: { endpoint: string; cause: unknown }) {
    super(networkErrorMessage(params.endpoint, params.cause))
    this.name = "LineaNetworkError"
    this.endpoint = params.endpoint
    this.cause = params.cause
  }
}

export class LineaProtocolError extends Error {
  readonly endpoint: string
  override readonly cause: unknown

  constructor(params: { endpoint: string; cause: unknown }) {
    super(`Invalid protocol response from ${params.endpoint}`)
    this.name = "LineaProtocolError"
    this.endpoint = params.endpoint
    this.cause = params.cause
  }
}

/** Thrown by `executions.wait` when the execution is still unfinished at the deadline. */
export class LineaTimeoutError extends Error {
  readonly executionId: string
  /** The last status read, or undefined when no read finished before the deadline. */
  readonly status: string | undefined

  constructor(params: { executionId: string; status: string | undefined }) {
    super(
      `Execution ${params.executionId} was still ${params.status ?? "unread"} when the wait timed out`
    )
    this.name = "LineaTimeoutError"
    this.executionId = params.executionId
    this.status = params.status
  }
}
