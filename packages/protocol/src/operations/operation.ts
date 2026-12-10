import { z } from "zod"
import type { PublicErrorCode } from "../errors/error-code"
import type { EnvironmentKeyScope } from "../resources/environment-key"
import type { WorkspaceKeyScope } from "../resources/workspace-key"

export const httpMethodSchema = z.enum([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
])
export const operationPlaneSchema = z.enum(["control", "end_user"])
export const operationAuthKindSchema = z.enum([
  "none",
  "workspace_session",
  "workspace_key",
  "environment_key",
  "end_user_session",
])

export type HttpMethod = z.infer<typeof httpMethodSchema>
export type OperationPlane = z.infer<typeof operationPlaneSchema>
export type OperationAuthKind = z.infer<typeof operationAuthKindSchema>

export type OperationRequestSchemas = {
  readonly path: z.ZodType
  readonly query: z.ZodType
  readonly headers: z.ZodType
  readonly body: z.ZodType
}

export type OperationResponseSchema = {
  readonly status: number
  readonly contentType?: "text/event-stream"
  readonly body: z.ZodType
}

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
