import { publicErrorResponseSchema } from "@linealabs/protocol/errors"
import { safeParseResponse } from "./parse-response.js"

/** A list of issues this SDK cannot read is dropped, so the code and message survive it. */
export function safeParseErrorBody(body: unknown) {
  const parsed = safeParseResponse(publicErrorResponseSchema, body)
  return parsed.success
    ? parsed
    : safeParseResponse(publicErrorResponseSchema, withoutIssues(body))
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function withoutIssues(body: unknown): unknown {
  if (!isObject(body) || !isObject(body.error)) return body
  return { ...body, error: { ...body.error, issues: undefined } }
}
