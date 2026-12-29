import type { HttpMethod } from "@linealabs/protocol/operations"
import { safeParseErrorBody } from "./error-body.js"
import { LineaApiError, LineaNetworkError } from "./errors.js"
import {
  abortable,
  throwIfInterrupted,
  withRequestControl,
  type RequestControl,
  type RequestOptions,
} from "./request-control.js"

export type RequestConfig = RequestOptions & {
  baseUrl: string
  apiKey: string
  method: HttpMethod
  path: string
  query?: Record<string, string | undefined>
  body?: unknown
  /** Sent as `Idempotency-Key`, so a repeat of the same call can be recognised. */
  idempotencyKey?: string
  /** Used instead of the global `fetch`. */
  fetch?: typeof fetch
}

function buildQueryString(
  query: Record<string, string | undefined> | undefined
): string {
  if (!query) return ""
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, value)
  }
  const serialized = params.toString()
  return serialized ? `?${serialized}` : ""
}

/**
 * The one place every `Linea` resource method routes through. Deliberately has no retry/backoff —
 * retrying a non-idempotent call like `executions.start` (`POST /v1/workflows/:id/executions`) on a
 * transient 5xx or 429 risks a duplicate execution, which is a bigger decision than a v0 client
 * should make silently. The API does rate-limit (`Retry-After`); `ServerTransport` retries
 * idempotent calls. Callers who want retries here should add their own, scoped to the calls that
 * are actually safe to repeat. `signal` and `timeoutMs` still apply to the one attempt.
 */
export function request<T>(config: RequestConfig): Promise<T> {
  return withRequestControl(config, (control) => send<T>(config, control))
}

async function send<T>(
  config: RequestConfig,
  control: RequestControl
): Promise<T> {
  const url = `${config.baseUrl.replace(/\/$/, "")}/v1${config.path}${buildQueryString(config.query)}`
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    Accept: "application/json",
  }
  const init: RequestInit = {
    method: config.method,
    headers,
    signal: control.signal,
  }
  if (config.body !== undefined) {
    headers["Content-Type"] = "application/json"
    try {
      init.body = JSON.stringify(config.body)
    } catch (cause) {
      throw new LineaNetworkError({ endpoint: config.path, cause })
    }
  }

  if (config.idempotencyKey) headers["Idempotency-Key"] = config.idempotencyKey

  // fetch() and reading the body are treated as one unit — a stream failure while reading
  // the response is just as much a "never got a usable response" case as fetch() itself
  // rejecting, and callers should only ever see LineaNetworkError/LineaApiError, never a raw
  // fetch/stream error.
  const fetchImplementation = config.fetch ?? fetch
  let response: Response
  let text: string
  throwIfInterrupted(
    control,
    (reason) => new LineaNetworkError({ endpoint: config.path, cause: reason })
  )
  try {
    ;({ response, text } = await abortable(
      (async () => {
        const received = await fetchImplementation(url, init)
        return { response: received, text: await received.text() }
      })(),
      control.signal
    ))
  } catch (cause) {
    throwIfInterrupted(
      control,
      (reason) =>
        new LineaNetworkError({ endpoint: config.path, cause: reason })
    )
    throw new LineaNetworkError({ endpoint: config.path, cause })
  }

  if (!response.ok) {
    let parsedBody: unknown
    try {
      parsedBody = text ? JSON.parse(text) : undefined
    } catch {
      parsedBody = { raw: text }
    }
    const publicBody = safeParseErrorBody(parsedBody)
    const sent = publicBody.success ? publicBody.data.error : undefined
    throw new LineaApiError({
      status: response.status,
      endpoint: config.path,
      body: parsedBody,
      message: sent?.message ?? (response.statusText || "Request failed"),
      code: sent?.code,
      issues: sent?.issues,
    })
  }

  // Every endpoint this SDK wraps always returns a real JSON payload (including the bare-number
  // response from GET /v1/executions/new-count) — an empty 2xx body means something is wrong
  // upstream, not a legitimate "no content" case to swallow as `undefined`.
  if (!text) {
    throw new LineaApiError({
      status: response.status,
      endpoint: config.path,
      body: undefined,
      message: "Expected a JSON response body but received an empty one",
    })
  }

  try {
    return JSON.parse(text) as T
  } catch (cause) {
    throw new LineaApiError({
      status: response.status,
      endpoint: config.path,
      body: { raw: text },
      message: `Received a 2xx response with a body that isn't valid JSON: ${String(cause)}`,
    })
  }
}
