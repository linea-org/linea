import {
  publicErrorResponseSchema,
  type PublicErrorCode,
} from "@linealabs/protocol/errors"
import type { z } from "zod"
import { parseResponse, safeParseResponse } from "../http/parse-response.js"
import {
  abortable,
  throwIfInterrupted,
  withRequestControl,
  type RequestOptions,
} from "../http/request-control.js"
import {
  LineaUserApiError,
  LineaUserNetworkError,
  LineaUserProtocolError,
} from "./errors.js"

async function readText(response: Response, endpoint: string): Promise<string> {
  try {
    return await response.text()
  } catch (cause) {
    throw new LineaUserNetworkError(endpoint, cause)
  }
}

export async function parseErrorResponse(
  response: Response,
  endpoint: string
): Promise<LineaUserApiError> {
  const text = await readText(response, endpoint)
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch (cause) {
    throw new LineaUserProtocolError(endpoint, cause)
  }
  const parsed = safeParseResponse(publicErrorResponseSchema, body)
  if (!parsed.success) throw new LineaUserProtocolError(endpoint, parsed.error)
  const retryAfterHeader = response.headers.get("retry-after")
  const retryAfter = retryAfterHeader
    ? Number.parseInt(retryAfterHeader, 10)
    : undefined
  return new LineaUserApiError({
    code: parsed.data.error.code,
    status: response.status,
    endpoint,
    message: parsed.data.error.message,
    retryAfter:
      retryAfter !== undefined && Number.isFinite(retryAfter)
        ? retryAfter
        : undefined,
  })
}

export async function fetchResponse(
  fetchImplementation: typeof fetch,
  url: string,
  init: RequestInit
): Promise<Response> {
  try {
    return await abortable(
      fetchImplementation(url, init),
      init.signal ?? undefined
    )
  } catch (cause) {
    throw new LineaUserNetworkError(new URL(url).pathname, cause)
  }
}

/** Runs a call under the caller's `signal` and `timeoutMs`. A caller abort rejects with the
 * signal's own reason; the deadline rejects with a `LineaUserNetworkError` whose cause is a
 * `TimeoutError`. Whatever the call threw once interrupted is replaced by that outcome. */
export function withUserRequestControl<T>(
  options: RequestOptions | undefined,
  endpoint: string,
  run: (signal: AbortSignal | undefined) => Promise<T>
): Promise<T> {
  return withRequestControl(options, async (control) => {
    try {
      return await run(control.signal)
    } catch (error) {
      throwIfInterrupted(
        control,
        (reason) => new LineaUserNetworkError(endpoint, reason)
      )
      throw error
    }
  })
}

export async function parseJsonResponse<T>(
  response: Response,
  endpoint: string,
  schema: z.ZodType<T>
): Promise<T> {
  if (!response.ok) throw await parseErrorResponse(response, endpoint)
  const text = await readText(response, endpoint)
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch (cause) {
    throw new LineaUserProtocolError(endpoint, cause)
  }
  try {
    return parseResponse(schema, body)
  } catch (cause) {
    throw new LineaUserProtocolError(endpoint, cause)
  }
}

export function isTerminalSessionCode(code: PublicErrorCode): boolean {
  return code === "session_expired" || code === "session_revoked"
}
