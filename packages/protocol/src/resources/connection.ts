import { z } from "zod"
import {
  paginationLimitSchema,
  paginationQuerySchema,
} from "../shared/pagination"
import { cursorSchema } from "../shared/cursor"
import { identifierSchema } from "../shared/identifier"
import { timestampSchema } from "../shared/timestamp"

/**
 * Zod schema for the external provider a Connection links to, such as GitHub.
 */
export const connectionProviderSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9_-]*$/)

/** Zod schema for one provider permission scope requested for a Connection. */
export const connectionScopeSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9._:/-]+$/)

/**
 * Zod schema for starting an authorization: a provider and the scopes to
 * request. Scopes are de-duplicated and sorted.
 */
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

/**
 * Zod schema for the response to starting an authorization: its id and the URL
 * to send the user to.
 */
export const connectionAuthorizationResponseSchema = z.strictObject({
  authorizationId: identifierSchema,
  authorizationUrl: z.url(),
})

/** Zod enum of authorization states: pending, succeeded, failed, expired. */
export const connectionAuthorizationStatusSchema = z.enum([
  "pending",
  "succeeded",
  "failed",
  "expired",
])

/**
 * Zod schema for a Connection authorization attempt, including its status and,
 * once it succeeds, the resulting Connection id.
 */
export const connectionAuthorizationSchema = z.strictObject({
  id: identifierSchema,
  provider: connectionProviderSchema,
  scopes: z.array(connectionScopeSchema).max(50),
  status: connectionAuthorizationStatusSchema,
  connectionId: identifierSchema.nullable(),
  createdAt: timestampSchema,
  expiresAt: timestampSchema,
  completedAt: timestampSchema.nullable(),
})

/**
 * Zod schema for asking for more scopes on an existing Connection. Scopes are
 * de-duplicated and sorted.
 */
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

/**
 * Zod schema for the provider's OAuth redirect query: either a `code` and
 * `state`, or an `error` and `state`.
 */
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

/** Zod enum of Connection states: active, reauthorization_required, revoked. */
export const connectionStatusSchema = z.enum([
  "active",
  "reauthorization_required",
  "revoked",
])

/**
 * Zod schema for a Connection, a stored link between an owner and an external
 * provider account, without any credential.
 */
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

/**
 * Zod schema for listing Connections; standard pagination with an optional
 * limit.
 */
export const listConnectionsQuerySchema = paginationQuerySchema.extend({
  limit: paginationLimitSchema.optional(),
})
/** Zod schema for a page of Connections, `{ data, nextCursor }`. */
export const connectionsResponseSchema = z.strictObject({
  data: z.array(connectionSchema),
  nextCursor: cursorSchema.nullable().optional(),
})

/** Zod enum separating a `read` from a `side_effect` use of a Connection. */
export const connectionUseClassificationSchema = z.enum(["read", "side_effect"])

/**
 * Zod enum of how one use of a Connection ended, such as succeeded, failed,
 * stale or outcome_unknown.
 */
export const connectionUseOutcomeSchema = z.enum([
  "succeeded",
  "failed",
  "stale",
  "rejected",
  "cancelled",
  "outcome_unknown",
])

/** Zod schema for one recorded use of a Connection by an Execution. */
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

/**
 * Zod schema for listing uses of a Connection; accepts the standard pagination
 * query.
 */
export const listConnectionUsesQuerySchema = paginationQuerySchema

/**
 * Body for starting a Connection authorization: `provider` and the `scopes` to
 * request.
 */
export type StartConnectionAuthorization = z.infer<
  typeof startConnectionAuthorizationSchema
>
/**
 * Result of starting an authorization: `authorizationId` and the
 * `authorizationUrl` to open for the user.
 */
export type ConnectionAuthorizationResponse = z.infer<
  typeof connectionAuthorizationResponseSchema
>
/**
 * State of one authorization attempt. Poll it until `status` leaves `pending`.
 */
export type ConnectionAuthorization = z.infer<
  typeof connectionAuthorizationSchema
>
/** Body for requesting additional scopes on an existing Connection. */
export type StartConnectionScopeUpgrade = z.infer<
  typeof startConnectionScopeUpgradeSchema
>
/**
 * Query a provider appends when redirecting back after consent: success
 * carries `code`, failure carries `error`.
 */
export type ConnectionOAuthCallback = z.infer<
  typeof connectionOAuthCallbackSchema
>
/**
 * A link between an owner and an external provider account. It never exposes
 * the credential; check `status` and `scopes`.
 */
export type Connection = z.infer<typeof connectionSchema>
/** One page of Connections with an optional `nextCursor`. */
export type ConnectionsResponse = z.infer<typeof connectionsResponseSchema>
/** Pagination query for listing Connections. */
export type ListConnectionsQuery = z.infer<typeof listConnectionsQuerySchema>
/**
 * One recorded use of a Connection by an Execution, with its classification
 * and outcome.
 */
export type ConnectionUse = z.infer<typeof connectionUseSchema>
/** Pagination query for listing the uses of a Connection. */
export type ListConnectionUsesQuery = z.infer<
  typeof listConnectionUsesQuerySchema
>

/**
 * Zod schema for the browser launch step of an authorization: the OAuth
 * `state` and a browser challenge.
 */
export const launchConnectionAuthorizationSchema = z.strictObject({
  state: z.string().min(1).max(2000),
  browserChallenge: z.string().regex(/^[a-f0-9]{64}$/),
})
/** Body for the browser launch step of a Connection authorization. */
export type LaunchConnectionAuthorization = z.infer<
  typeof launchConnectionAuthorizationSchema
>

/**
 * Zod schema for the `postMessage` payload the authorization popup sends back
 * to the opener window.
 */
export const connectionBrowserMessageSchema =
  launchConnectionAuthorizationSchema.extend({
    kind: z.literal("linea-connection-browser"),
    authorizationId: z.uuid(),
  })
