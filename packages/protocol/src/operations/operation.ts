import { z } from "zod"
import type { PublicErrorCode } from "../errors/error-code"
import type { EnvironmentKeyScope } from "../resources/environment-key"
import type { WorkspaceKeyScope } from "../resources/workspace-key"

/**
 * Zod enum of the HTTP methods an operation can use: GET, POST, PUT, PATCH,
 * DELETE.
 */
export const httpMethodSchema = z.enum([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
])
/**
 * Zod enum of the two API planes: `control` for workspace and Environment
 * administration, `end_user` for requests made on behalf of an end user.
 */
export const operationPlaneSchema = z.enum(["control", "end_user"])
/**
 * Zod enum of the credential kinds an operation can require, from `none` to
 * `end_user_session`.
 */
export const operationAuthKindSchema = z.enum([
  "none",
  "workspace_session",
  "workspace_key",
  "environment_key",
  "end_user_session",
])

/** HTTP method of an operation, such as `"GET"`. */
export type HttpMethod = z.infer<typeof httpMethodSchema>
/** Which API plane an operation belongs to: `control` or `end_user`. */
export type OperationPlane = z.infer<typeof operationPlaneSchema>
/**
 * Kind of credential an operation requires: none, workspace session, workspace
 * key, Environment key or end-user session.
 */
export type OperationAuthKind = z.infer<typeof operationAuthKindSchema>

/**
 * Zod schemas for the four parts of a request: path parameters, query, headers
 * and body.
 */
export type OperationRequestSchemas = {
  readonly path: z.ZodType
  readonly query: z.ZodType
  readonly headers: z.ZodType
  readonly body: z.ZodType
}

/**
 * Zod schema for a successful response: its HTTP status, body and, for
 * streams, the `text/event-stream` content type.
 */
export type OperationResponseSchema = {
  readonly status: number
  readonly contentType?: "text/event-stream"
  readonly body: z.ZodType
}

/**
 * Complete description of one API route: id, method, path, plane, required
 * auth and scopes, request and response schemas, and the error codes it can
 * return. The OpenAPI document is generated from these.
 */
export type OperationDefinition = {
  readonly operationId: string
  readonly method: HttpMethod
  readonly path: "/v1" | `/v1/${string}`
  readonly plane: OperationPlane
  readonly auth:
    | {
        readonly kind: "environment_key"
        readonly scopes: readonly EnvironmentKeyScope[]
      }
    | {
        readonly kind: "workspace_key"
        readonly scopes: readonly WorkspaceKeyScope[]
      }
    | {
        readonly kind: Exclude<
          OperationAuthKind,
          "environment_key" | "workspace_key"
        >
        readonly scopes: readonly string[]
      }
  /** A workspace session is accepted in addition to the credential in `auth`. */
  readonly alsoAcceptsWorkspaceSession?: true
  readonly request: OperationRequestSchemas
  readonly response: OperationResponseSchema
  readonly errors: readonly PublicErrorCode[]
}
