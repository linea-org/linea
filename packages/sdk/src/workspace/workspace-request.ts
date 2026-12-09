import { LineaProtocolError } from "../http/errors.js"
import { request, type RequestConfig } from "../http/fetch-client.js"
import { parseResponse } from "../http/parse-response.js"
import { responseSchema } from "./response-schemas.js"

export type WorkspaceRequest = <T>(
  config: Omit<RequestConfig, "baseUrl" | "apiKey">
) => Promise<T>

export function workspaceRequest(
  baseUrl: string,
  apiKey: string
): WorkspaceRequest {
  return async <T>(config: Omit<RequestConfig, "baseUrl" | "apiKey">) => {
    const schema = responseSchema(config.method, config.path)
    if (!schema) {
      throw new Error(`No response schema for ${config.method} ${config.path}`)
    }
    const body = await request<unknown>({ baseUrl, apiKey, ...config })
    try {
      return parseResponse(schema, body) as T
    } catch (cause) {
      throw new LineaProtocolError({ endpoint: config.path, cause })
    }
  }
}

/** Builds a request path, URL-encoding every interpolated segment. */
export function path(
  strings: TemplateStringsArray,
  ...segments: string[]
): string {
  return strings.reduce(
    (built, part, index) =>
      built + encodeURIComponent(segments[index - 1] ?? "") + part
  )
}
