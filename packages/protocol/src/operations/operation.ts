import { z } from "zod"
import type { PublicErrorCode } from "../errors/error-code"
import type { EnvironmentKeyScope } from "../resources/environment-key"
import type { WorkspaceKeyScope } from "../resources/workspace-key"

/** Validates an {@link HttpMethod}. */
export const httpMethodSchema = z.enum([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
])
/** Validates an {@link OperationPlane}. */
export const operationPlaneSchema = z.enum(["control", "end_user"])
/** Validates an {@link OperationAuthKind}. */
export const operationAuthKindSchema = z.enum([
  "none",
  "workspace_session",
  "workspace_key",
  "environment_key",
  "end_user_session",
])

/** Verb of an operation's route: `GET`, `POST`, `PUT`, `PATCH` or `DELETE`. */
export type HttpMethod = z.infer<typeof httpMethodSchema>
/**
 * Which API an operation belongs to: `control` for administration, `end_user`
 * for requests made as a signed-in user.
 */
export type OperationPlane = z.infer<typeof operationPlaneSchema>
/**
 * Credential an operation needs: none, an Operator session, a workspace API key,
 * an Environment key or an end-user session.
 */
export type OperationAuthKind = z.infer<typeof operationAuthKindSchema>

/**
 * Schemas for the four inputs of an operation: path, query, headers and body.
 */
export type OperationRequestSchemas = {
  readonly path: z.ZodType
  readonly query: z.ZodType
  readonly headers: z.ZodType
  readonly body: z.ZodType
}

/**
 * Success status, body schema and, for streams, the `text/event-stream`
 * content type of an operation.
 */
export type OperationResponseSchema = {
  readonly status: number
  readonly contentType?: "text/event-stream"
  readonly body: z.ZodType
}

/**
 * Everything that defines one API route: id, method, path, credential, request
 * and response schemas, and the error codes it can return. The OpenAPI file is
 * generated from these.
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
  /** A route the dashboard builder also calls: it keeps the framework error
   * body and may return unlisted fields. */
  readonly surface?: "builder"
  readonly request: OperationRequestSchemas
  readonly response: OperationResponseSchema
  readonly errors: readonly PublicErrorCode[]
}
