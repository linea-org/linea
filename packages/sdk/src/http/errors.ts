import type { PublicErrorCode, PublicIssue } from "@linealabs/protocol/errors"
import { withIssueSummary } from "./issue-summary.js"

/**
 * The base of every error the SDK throws on purpose, from both the workspace/environment classes
 * and the End User classes: `catch (error) { if (error instanceof LineaError) ... }` handles
 * either. Metadata that does not apply is `undefined`; subclasses narrow its types.
 * Argument and environment mistakes (a malformed key, a missing runtime) throw plain `Error`.
 */
export class LineaError extends Error {
  declare readonly code: string | undefined
  declare readonly status: number | string | undefined
  declare readonly endpoint: string | undefined

  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "LineaError"
  }
}

/**
 * Thrown for any non-2xx HTTP response from the platform API. `body` is the best-effort parsed
 * JSON error payload — its shape is NOT uniform: most Nest exceptions produce
 * `{ statusCode, message, error }` with `message: string`, but a request rejected by Zod
 * validation produces `{ statusCode, message }` where `message` is an array of Zod issue objects,
 * not a string. Treat `body` as `unknown` and inspect it defensively; `message` on this error
 * itself is always a plain, readable string regardless of which shape the body was.
 *
 * `code` is the one the API sent. On `Linea` workflows, executions and signals, where most
 * responses carry none, it follows from the status, so read `message` for the reason: any 403
 * is `scope_denied`, also when the key's scopes are fine.
 */
export class LineaApiError extends LineaError {
  override readonly status: number
  override readonly endpoint: string
  readonly body: unknown
  override readonly code: PublicErrorCode | undefined
  readonly retryAfter: number | undefined
  /** The fields a `validation_failed` request got wrong, when the API names them. */
  readonly issues: readonly PublicIssue[] | undefined

  constructor(params: {
    status: number
    endpoint: string
    body: unknown
    message: string
    code?: PublicErrorCode
    retryAfter?: number
    issues?: readonly PublicIssue[]
  }) {
    super(params.message)
    this.name = "LineaApiError"
    this.status = params.status
    this.endpoint = params.endpoint
    this.body = params.body
    this.code = params.code
    this.retryAfter = params.retryAfter
    this.issues = params.issues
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
export class LineaNetworkError extends LineaError {
  override readonly endpoint: string
  override readonly cause: unknown

  constructor(params: { endpoint: string; cause: unknown }) {
    super(networkErrorMessage(params.endpoint, params.cause))
    this.name = "LineaNetworkError"
    this.endpoint = params.endpoint
    this.cause = params.cause
  }
}

/**
 * A response arrived but did not match the protocol schema, as after a version
 * mismatch.
 *
 * `cause` holds the validation failure, and the message names the first field
 * that failed. Retrying the same call will not help;
 * update the SDK.
 */
export class LineaProtocolError extends LineaError {
  override readonly endpoint: string
  override readonly cause: unknown

  constructor(params: { endpoint: string; cause: unknown }) {
    super(
      withIssueSummary(
        `Invalid protocol response from ${params.endpoint}`,
        params.cause
      )
    )
    this.name = "LineaProtocolError"
    this.endpoint = params.endpoint
    this.cause = params.cause
  }
}

/** Thrown by `executions.wait` when the execution is still unfinished at the deadline. */
export class LineaTimeoutError extends LineaError {
  readonly executionId: string
  /** The last status read, or undefined when no read finished before the deadline. */
  override readonly status: string | undefined

  constructor(params: { executionId: string; status: string | undefined }) {
    super(
      `Execution ${params.executionId} was still ${params.status ?? "unread"} when the wait timed out`
    )
    this.name = "LineaTimeoutError"
    this.executionId = params.executionId
    this.status = params.status
  }
}
