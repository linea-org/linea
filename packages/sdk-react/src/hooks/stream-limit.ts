import { LineaUserApiError } from "@linealabs/sdk/user"

// The API allows few concurrent streams per session, so some hooks cannot open one and poll instead.
export function isStreamLimit(cause: unknown): boolean {
  return cause instanceof LineaUserApiError && cause.code === "rate_limited"
}
