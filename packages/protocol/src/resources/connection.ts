import { z } from "zod"
import {
  paginationLimitSchema,
  paginationQuerySchema,
} from "../shared/pagination"
import { cursorSchema } from "../shared/cursor"
import { identifierSchema } from "../shared/identifier"
import { timestampSchema } from "../shared/timestamp"

/** Validates the external provider a Connection links to, such as GitHub. */
export const connectionProviderSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9_-]*$/)

/** Validates one provider permission scope requested for a Connection. */
export const connectionScopeSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9._:/-]+$/)

/** Validates a {@link StartConnectionAuthorization}. */
export const startConnectionAuthorizationSchema = z.strictObject({
  provider: connectionProviderSchema,
  returnUri: z.url().max(2000),
  scopes: z
    .array(connectionScopeSchema)
    .min(1)
    .max(50)
    .transform((scopes) =>
      [...new Set(scopes)].sort((left, right) => left.localeCompare(right))
    )
    .optional(),
})

/** Validates a {@link ConnectionAuthorizationResponse}. */
export const connectionAuthorizationResponseSchema = z.strictObject({
  authorizationId: identifierSchema,
  authorizationUrl: z.url(),
})

/**
 * Validates how an authorization attempt stands: `pending`, `succeeded`,
 * `failed` or `expired`.
 */
export const connectionAuthorizationStatusSchema = z.enum([
  "pending",
  "succeeded",
  "failed",
  "expired",
])

/**
 * Validates why an authorization attempt failed: `consent_denied`,
 * `scope_mismatch`, `account_not_accepted`, `expired`, `provider_error`,
 * `configuration_error` or `unknown`.
 */
export const connectionAuthorizationFailureReasonSchema = z.enum([
  "consent_denied",
  "scope_mismatch",
  "account_not_accepted",
  "expired",
  "provider_error",
  "configuration_error",
  "unknown",
])

/** Validates a {@link ConnectionAuthorization}. */
export const connectionAuthorizationSchema = z.strictObject({
  id: identifierSchema,
  provider: connectionProviderSchema,
  scopes: z.array(connectionScopeSchema).max(50),
  status: connectionAuthorizationStatusSchema,
  failureReason: connectionAuthorizationFailureReasonSchema.optional(),
  connectionId: identifierSchema.nullable(),
  createdAt: timestampSchema,
  expiresAt: timestampSchema,
  completedAt: timestampSchema.nullable(),
})

/** Validates a {@link StartConnectionScopeUpgrade}. */
export const startConnectionScopeUpgradeSchema = z.strictObject({
  returnUri: z.url().max(2000),
  scopes: z
    .array(connectionScopeSchema)
    .min(1)
    .max(50)
    .transform((scopes) =>
      [...new Set(scopes)].sort((left, right) => left.localeCompare(right))
    ),
})

const connectionOAuthCallbackStateSchema = z.string().min(1).max(2000)

/** Validates a {@link ConnectionOAuthCallback}. */
export const connectionOAuthCallbackSchema = z.union([
  z.strictObject({
    code: z.string().min(1).max(2000),
    state: connectionOAuthCallbackStateSchema,
  }),
  z.strictObject({
    error: z.string().min(1).max(200),
    error_description: z.string().min(1).max(1000).optional(),
    state: connectionOAuthCallbackStateSchema,
  }),
])

/**
 * Validates a Connection state: `active`, `reauthorization_required` or
 * `revoked`.
 */
export const connectionStatusSchema = z.enum([
  "active",
  "reauthorization_required",
  "revoked",
])

/** Validates a {@link Connection}. */
export const connectionSchema = z.strictObject({
  ownership: z.enum(["personal", "environment"]).default("personal"),
  authorizationKind: z
    .enum(["delegated_user", "github_app_installation"])
    .default("delegated_user"),
  id: identifierSchema,
  provider: connectionProviderSchema,
  providerAccountId: z.string().min(1).max(500),
  accountLabel: z.string().min(1).max(500),
  status: connectionStatusSchema,
  scopes: z.array(connectionScopeSchema).max(50),
  credentialVersion: z.number().int().positive(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  revokedAt: timestampSchema.nullable(),
})

/** Validates a {@link ListConnectionsQuery}. */
export const listConnectionsQuerySchema = paginationQuerySchema.extend({
  limit: paginationLimitSchema.optional(),
})
/** Validates a {@link ConnectionsResponse}. */
export const connectionsResponseSchema = z.strictObject({
  data: z.array(connectionSchema),
  nextCursor: cursorSchema.nullable().optional(),
})

/**
 * Validates whether a use only read (`read`) or changed something
 * (`side_effect`).
 */
export const connectionUseClassificationSchema = z.enum(["read", "side_effect"])

/**
 * Validates how a use ended, such as `succeeded`, `failed`, `stale` or
 * `outcome_unknown`.
 */
export const connectionUseOutcomeSchema = z.enum([
  "succeeded",
  "failed",
  "stale",
  "rejected",
  "cancelled",
  "outcome_unknown",
])

/** Validates a {@link ConnectionUse}. */
export const connectionUseSchema = z.strictObject({
  id: identifierSchema,
  connectionId: identifierSchema,
  executionId: identifierSchema,
  actionIntentId: identifierSchema.nullable(),
  operation: z.string().min(1).max(200),
  classification: connectionUseClassificationSchema,
  outcome: connectionUseOutcomeSchema,
  occurredAt: timestampSchema,
})

/** Validates a {@link ListConnectionUsesQuery}. */
export const listConnectionUsesQuerySchema = paginationQuerySchema

/**
 * Starts a provider sign-in: the `provider` and the `scopes` to request.
 * Scopes are de-duplicated and sorted.
 */
export type StartConnectionAuthorization = z.infer<
  typeof startConnectionAuthorizationSchema
>
/**
 * The `authorizationId` to poll and the `authorizationUrl` to open for the
 * user.
 */
export type ConnectionAuthorizationResponse = z.infer<
  typeof connectionAuthorizationResponseSchema
>
/** Why an authorization attempt failed, as a fixed code without provider text. */
export type ConnectionAuthorizationFailureReason = z.infer<
  typeof connectionAuthorizationFailureReasonSchema
>
/**
 * One provider sign-in attempt. Poll it until `status` leaves `pending`; on
 * success `connectionId` names the new Connection, and on failure
 * `failureReason` says why.
 */
export type ConnectionAuthorization = z.infer<
  typeof connectionAuthorizationSchema
>
/**
 * Asks for more scopes on an existing Connection, or renews one that needs
 * reauthorization.
 */
export type StartConnectionScopeUpgrade = z.infer<
  typeof startConnectionScopeUpgradeSchema
>
/**
 * The query a provider appends when it redirects back: `code` and `state` on
 * success, `error` and `state` on failure.
 */
export type ConnectionOAuthCallback = z.infer<
  typeof connectionOAuthCallbackSchema
>
/**
 * A link between an owner and an external provider account. It never exposes
 * the credential; check `status` and `scopes` before relying on it.
 */
export type Connection = z.infer<typeof connectionSchema>
/** One page of Connections, with `nextCursor` when more follow. */
export type ConnectionsResponse = z.infer<typeof connectionsResponseSchema>
/** Pagination parameters for listing Connections. */
export type ListConnectionsQuery = z.infer<typeof listConnectionsQuerySchema>
/**
 * One use of a Connection by an Execution, with its classification and
 * outcome.
 */
export type ConnectionUse = z.infer<typeof connectionUseSchema>
/** Pagination parameters for listing the uses of a Connection. */
export type ListConnectionUsesQuery = z.infer<
  typeof listConnectionUsesQuerySchema
>

/** Validates a {@link LaunchConnectionAuthorization}. */
export const launchConnectionAuthorizationSchema = z.strictObject({
  state: z.string().min(1).max(2000),
  browserChallenge: z.string().regex(/^[a-f0-9]{64}$/),
})
/**
 * Ties an authorization to the browser that opened it, with the OAuth `state`
 * and a browser challenge.
 */
export type LaunchConnectionAuthorization = z.infer<
  typeof launchConnectionAuthorizationSchema
>

/**
 * Validates the `postMessage` the authorization popup sends back to the window
 * that opened it.
 */
export const connectionBrowserMessageSchema =
  launchConnectionAuthorizationSchema.extend({
    kind: z.literal("linea-connection-browser"),
    authorizationId: z.uuid(),
  })
