import type { PublicErrorCode, PublicIssue } from "@linealabs/protocol/errors"
import { withIssueSummary } from "./issue-summary.js"

/**
 * The base of every error the SDK throws on purpose; metadata that does not
 * apply is `undefined`. Argument and environment mistakes, such as a malformed
 * key, throw plain `Error`.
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
 * Thrown for any non-2xx response. An answer that is not the API's own, as from
 * a proxy, has no `code`, and `body` is a best-effort payload, so treat it as
 * `unknown`.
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

/** The cause's text is left out because messages are logged. */
export function networkErrorMessage(endpoint: string, cause: unknown): string {
  const suffix = cause instanceof Error && cause.name ? ` (${cause.name})` : ""
  return `Network error calling ${endpoint}${suffix}`
}

/**
 * Thrown when no response arrived, including at the `timeoutMs` deadline
 * (`cause.name` is `TimeoutError`). A call ended by the caller's `signal` rejects
 * with the signal's reason instead.
 */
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
 * A response did not match the protocol schema, as after a version mismatch;
 * `cause` holds the validation failure. Retrying will not help, so update the
 * SDK.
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
