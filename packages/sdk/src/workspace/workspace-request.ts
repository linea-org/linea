import type { OperationDefinition } from "@linealabs/protocol/operations"
import { LineaProtocolError } from "../http/errors.js"
import { request, type RequestConfig } from "../http/fetch-client.js"
import { parseResponse } from "../http/parse-response.js"
import { operationPath } from "../server/transport.js"

type WorkspaceCall = Omit<
  RequestConfig,
  "baseUrl" | "apiKey" | "method" | "path" | "fetch"
> & {
  path?: Record<string, string>
}

export type WorkspaceRequest = <T>(
  operation: OperationDefinition,
  call: WorkspaceCall
) => Promise<T>

export function workspaceRequest(
  baseUrl: string,
  apiKey: string,
  fetchImplementation?: typeof fetch
): WorkspaceRequest {
  return async <T>(operation: OperationDefinition, call: WorkspaceCall) => {
    // `request` adds the version prefix itself, and errors name the path without it.
    const path = operationPath(operation.path, call.path).slice("/v1".length)
    const body = await request<unknown>({
      ...call,
      baseUrl,
      apiKey,
      method: operation.method,
      path,
      fetch: fetchImplementation,
    })
    try {
      return parseResponse(operation.response.body, body) as T
    } catch (cause) {
      throw new LineaProtocolError({ endpoint: path, cause })
    }
  }
}
