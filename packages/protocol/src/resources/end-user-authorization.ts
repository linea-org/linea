import { z } from "zod"
import { identifierSchema } from "../shared/identifier"
import { timestampSchema } from "../shared/timestamp"

const authorizationCodeSchema = z.string().min(20).max(4096)

/**
 * Zod schema for beginning the end-user authorization flow: Environment,
 * redirect URI and PKCE code challenge.
 */
export const startEndUserAuthorizationSchema = z.strictObject({
  environmentId: identifierSchema,
  redirectUri: z.url().max(2000),
  codeChallenge: z
    .string()
    .length(43)
    .regex(/^[A-Za-z0-9_-]+$/),
})

/**
 * Zod schema for the response that carries the `authorizationUrl` to send the
 * user to.
 */
export const endUserAuthorizationResponseSchema = z.strictObject({
  authorizationUrl: z.url(),
})

/**
 * Zod schema for exchanging the returned authorization `code` and `state` plus
 * the PKCE verifier for an identity exchange.
 */
export const exchangeEndUserAuthorizationSchema = z.strictObject({
  environmentId: identifierSchema,
  redirectUri: z.url().max(2000),
  code: authorizationCodeSchema,
  state: z
    .string()
    .length(43)
    .regex(/^[A-Za-z0-9_-]+$/),
  codeVerifier: z
    .string()
    .min(43)
    .max(128)
    .regex(/^[A-Za-z0-9._~-]+$/),
})

/**
 * Zod schema for a short-lived exchange token (`lnx_` prefix) and the nonce
 * used to create the session.
 */
export const endUserIdentityExchangeSchema = z.strictObject({
  environmentId: identifierSchema,
  externalSubjectId: identifierSchema,
  exchangeToken: z.string().startsWith("lnx_"),
  dpopNonce: z.string().min(32).max(256),
  expiresAt: timestampSchema,
})

/** Zod schema for creating an end-user session from an exchange token. */
export const createEndUserSessionSchema = z.strictObject({
  exchangeToken: z.string().startsWith("lnx_").max(256),
})

/**
 * Zod schema for a new session credential: a DPoP-bound `lnu_` access token, a
 * nonce and an expiry.
 */
export const endUserSessionCredentialSchema = z.strictObject({
  accessToken: z.string().startsWith("lnu_"),
  tokenType: z.literal("DPoP"),
  dpopNonce: z.string().min(32).max(256),
  expiresAt: timestampSchema,
})

/**
 * Zod schema for the headers on every end-user request: `Authorization: DPoP
 * <token>`, a DPoP proof and an optional `Origin`.
 */
export const endUserSessionHeadersSchema = z.strictObject({
  authorization: z.string().startsWith("DPoP "),
  dpop: z.string().min(1).max(8192),
  origin: z.url().optional(),
})

/**
 * Zod schema for the headers when creating a session: a DPoP proof and an
 * optional `Origin`.
 */
export const createEndUserSessionHeadersSchema = z.strictObject({
  dpop: z.string().min(1).max(8192),
  origin: z.url().optional(),
})

/** Body for starting end-user authorization. */
export type StartEndUserAuthorization = z.infer<
  typeof startEndUserAuthorizationSchema
>
/** Body for exchanging an authorization code for an identity exchange. */
export type ExchangeEndUserAuthorization = z.infer<
  typeof exchangeEndUserAuthorizationSchema
>
/** Response to starting authorization: the URL to open for the user. */
export type EndUserAuthorizationResponse = z.infer<
  typeof endUserAuthorizationResponseSchema
>
/**
 * Short-lived exchange token returned after authorization; trade it for a
 * session with `CreateEndUserSession`.
 */
export type EndUserIdentityExchange = z.infer<
  typeof endUserIdentityExchangeSchema
>
/** Body for creating an end-user session from an exchange token. */
export type CreateEndUserSession = z.infer<typeof createEndUserSessionSchema>
/**
 * A session's access token and nonce. The token is bound to the client's DPoP
 * key and expires at `expiresAt`.
 */
export type EndUserSessionCredential = z.infer<
  typeof endUserSessionCredentialSchema
>
