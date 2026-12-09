import { publicErrorResponseSchema } from "@linealabs/protocol/errors"
import type { OperationDefinition } from "@linealabs/protocol/operations"
import type { z } from "zod"
import {
  LineaApiError,
  LineaNetworkError,
  LineaProtocolError,
} from "../http/errors.js"
import { parseResponse, safeParseResponse } from "../http/parse-response.js"
import {
  abortable,
  sleep,
  throwIfInterrupted,
  withRequestControl,
  type RequestControl,
  type RequestOptions,
} from "../http/request-control.js"
import {
  maximumAttempts,
  retryableStatuses,
  retryDelay,
} from "../http/retry.js"

type QueryValue = string | number | boolean | undefined

type OperationCall = RequestOptions & {
  path?: Record<string, string>
  query?: Record<string, QueryValue>
  body?: unknown
  idempotencyKey?: string
}

type ParseableOperation<TResponse> = Omit<OperationDefinition, "response"> & {
  readonly response: Omit<OperationDefinition["response"], "body"> & {
    readonly body: z.ZodType<TResponse>
  }
}

function operationPath(
  template: string,
  values: Record<string, string> | undefined
): string {
  const segments = template.split("{")
  let path = segments[0] ?? ""
  for (const segment of segments.slice(1)) {
    const closingBrace = segment.indexOf("}")
    if (closingBrace < 1) throw new Error(`Invalid path template: ${template}`)
    const name = segment.slice(0, closingBrace)
    const value = values?.[name]
    if (!value) throw new Error(`Missing path parameter: ${name}`)
    path += `${encodeURIComponent(value)}${segment.slice(closingBrace + 1)}`
  }
  return path
}

function operationUrl(
  baseUrl: string,
  path: string,
  query: Record<string, QueryValue> | undefined
): string {
  const url = new URL(path, `${baseUrl.replace(/\/$/, "")}/`)
  if (query) {
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(name, String(value))
    }
  }
  return url.toString()
}

function readableError(body: unknown, fallback: string): string {
  const parsed = safeParseResponse(publicErrorResponseSchema, body)
  if (parsed.success) return parsed.data.error.message
  if (body && typeof body === "object" && "message" in body) {
    const message = body.message
    if (typeof message === "string" && message.length > 0) return message
  }
  return fallback || "Request failed"
}

function serializeBody(
  body: unknown,
  headers: Record<string, string>,
  endpoint: string
): string | undefined {
  if (body === undefined) return undefined
  headers["Content-Type"] = "application/json"
  try {
    return JSON.stringify(body)
  } catch (cause) {
    throw new LineaNetworkError({ endpoint, cause })
  }
}

async function sendRequest(
  url: string,
  endpoint: string,
  init: RequestInit,
  control: RequestControl,
  fetchImplementation: typeof fetch
): Promise<{ response: Response; text: string }> {
  const signal = control.signal
  throwIfInterrupted(control, (reason) => networkError(endpoint, reason))
  try {
    // Reading the body counts as part of the request: a stalled body must not outlive the deadline.
    return await abortable(
      (async () => {
        const response = await fetchImplementation(url, { ...init, signal })
        return { response, text: await response.text() }
      })(),
      signal
    )
  } catch (cause) {
    throwIfInterrupted(control, (reason) => networkError(endpoint, reason))
    throw networkError(endpoint, cause)
  }
}

function networkError(endpoint: string, cause: unknown): LineaNetworkError {
  return new LineaNetworkError({ endpoint, cause })
}

// An abort or deadline must end the call, never be retried as if the network had failed.
async function pause(
  milliseconds: number,
  endpoint: string,
  control: RequestControl
): Promise<void> {
  try {
    await sleep(milliseconds, control.signal)
  } catch (cause) {
    throwIfInterrupted(control, (reason) => networkError(endpoint, reason))
    throw cause
  }
}

function parseBody(text: string): unknown {
  try {
    return text ? JSON.parse(text) : undefined
  } catch {
    return { raw: text }
  }
}

function retryAfterSeconds(response: Response): number | undefined {
  const value = response.headers.get("retry-after")
  if (!value) return undefined
  const seconds = Number(value)
  return Number.isFinite(seconds) ? seconds : undefined
}

function apiError(
  response: Response,
  endpoint: string,
  body: unknown
): LineaApiError {
  const parsed = safeParseResponse(publicErrorResponseSchema, body)
  return new LineaApiError({
    status: response.status,
    endpoint,
    body,
    message: readableError(body, response.statusText),
    code: parsed.success ? parsed.data.error.code : undefined,
    retryAfter: retryAfterSeconds(response),
  })
}

function shouldRetryResponse(
  response: Response,
  canRetry: boolean,
  attempt: number
): boolean {
  return (
    canRetry &&
    retryableStatuses.has(response.status) &&
    attempt < maximumAttempts
  )
}

export class ServerTransport {
  private readonly credentialHeaders: Record<string, string>
  constructor(
    private readonly baseUrl: string,
    credential: string | { sessionCookie: string },
    // Looked up per call so a fetch installed or replaced after construction is still honoured.
    private readonly fetchImplementation: typeof fetch = (input, init) =>
      fetch(input, init)
  ) {
    this.credentialHeaders =
      typeof credential === "string"
        ? { Authorization: `Bearer ${credential}` }
        : { Cookie: credential.sessionCookie }
  }

  execute<TResponse>(
    operation: ParseableOperation<TResponse>,
    call: OperationCall = {}
  ): Promise<TResponse> {
    return withRequestControl(call, (control) =>
      this.run(operation, call, control)
    )
  }

  private async run<TResponse>(
    operation: ParseableOperation<TResponse>,
    call: OperationCall,
    control: RequestControl
  ): Promise<TResponse> {
    const endpoint = operationPath(operation.path, call.path)
    const url = operationUrl(this.baseUrl, endpoint, call.query)
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...this.credentialHeaders,
    }
    if (call.idempotencyKey) headers["Idempotency-Key"] = call.idempotencyKey
    const body = serializeBody(call.body, headers, endpoint)
    const canRetry =
      operation.method === "GET" || call.idempotencyKey !== undefined
    for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
      let result: { response: Response; text: string }
      try {
        result = await sendRequest(
          url,
          endpoint,
          { method: operation.method, headers, body },
          control,
          this.fetchImplementation
        )
      } catch (cause) {
        if (!canRetry || attempt === maximumAttempts || isInterrupted(control))
          throw cause
        await pause(retryDelay(undefined, attempt), endpoint, control)
        continue
      }
      const responseBody = parseBody(result.text)
      if (shouldRetryResponse(result.response, canRetry, attempt)) {
        await pause(
          retryDelay(result.response.headers.get("retry-after"), attempt),
          endpoint,
          control
        )
        continue
      }
      if (!result.response.ok)
        throw apiError(result.response, endpoint, responseBody)
      if (result.response.status !== operation.response.status) {
        throw new LineaProtocolError({
          endpoint,
          cause: new Error(
            `Expected HTTP ${operation.response.status}, received ${result.response.status}`
          ),
        })
      }
      try {
        return parseResponse(operation.response.body, responseBody)
      } catch (cause) {
        throw new LineaProtocolError({ endpoint, cause })
      }
    }
    throw new Error("Retry loop ended without a response")
  }
}

function isInterrupted(control: RequestControl): boolean {
  return control.signal?.aborted === true
}
