import type { PublicErrorCode, PublicIssue } from "@linealabs/protocol/errors"
import { LineaError, networkErrorMessage } from "../http/errors.js"
import { withIssueSummary } from "../http/issue-summary.js"

/**
 * The API rejected an end-user call. Branch on `code`; `status` and
 * `retryAfter` come from the response.
 *
 * @see {@link LineaUserSessionError}
 */
export class LineaUserApiError extends LineaError {
  override readonly code: PublicErrorCode
  override readonly status: number
  override readonly endpoint: string
  readonly retryAfter: number | undefined
  /** The fields a `validation_failed` request got wrong, when the API names them. */
  readonly issues: readonly PublicIssue[] | undefined

  constructor(input: {
    code: PublicErrorCode
    status: number
    endpoint: string
    message: string
    retryAfter: number | undefined
    issues?: readonly PublicIssue[]
  }) {
    super(input.message)
    this.name = "LineaUserApiError"
    this.code = input.code
    this.status = input.status
    this.endpoint = input.endpoint
    this.retryAfter = input.retryAfter
    this.issues = input.issues
  }
}

/** The request never produced a response (offline, connection lost) or hit its `timeoutMs`
 * deadline, in which case `cause.name` is `TimeoutError`. A call ended by the caller's `signal`
 * rejects with the signal's own reason instead. */
export class LineaUserNetworkError extends LineaError {
  override readonly endpoint: string
  override readonly cause: unknown

  constructor(endpoint: string, cause: unknown) {
    super(networkErrorMessage(endpoint, cause))
    this.name = "LineaUserNetworkError"
    this.endpoint = endpoint
    this.cause = cause
  }
}

/**
 * A response to an end-user call did not match the protocol schema. `cause`
 * holds the validation failure, and the message names the first field that
 * failed.
 */
export class LineaUserProtocolError extends LineaError {
  override readonly endpoint: string
  override readonly cause: unknown

  constructor(endpoint: string, cause: unknown) {
    super(withIssueSummary(`Invalid response from ${endpoint}`, cause))
    this.name = "LineaUserProtocolError"
    this.endpoint = endpoint
    this.cause = cause
  }
}

/**
 * There is no usable end-user session. `session_expired` means sign in again,
 * including when `session.refresh` was refused (`cause` then holds the API
 * error); `session_unavailable` means none is stored.
 */
export class LineaUserSessionError extends LineaError {
  override readonly code: "session_expired" | "session_unavailable"
  override readonly status: number | undefined
  override readonly endpoint: string | undefined

  constructor(
    code: "session_expired" | "session_unavailable",
    options?: ErrorOptions
  ) {
    super(
      code === "session_expired"
        ? "End-user session expired"
        : "End-user session is unavailable",
      options
    )
    this.name = "LineaUserSessionError"
    this.code = code
    const apiError =
      options?.cause instanceof LineaUserApiError ? options.cause : undefined
    this.status = apiError?.status
    this.endpoint = apiError?.endpoint
  }
}
