import { z } from "zod"
import { identifierSchema } from "../shared/identifier"
import { timestampSchema } from "../shared/timestamp"

const authorizationCodeSchema = z.string().min(20).max(4096)

/** Validates a {@link StartEndUserAuthorization}. */
export const startEndUserAuthorizationSchema = z.strictObject({
  environmentId: identifierSchema,
  redirectUri: z.url().max(2000),
  codeChallenge: z
    .string()
    .length(43)
    .regex(/^[A-Za-z0-9_-]+$/),
})

/** Validates an {@link EndUserAuthorizationResponse}. */
export const endUserAuthorizationResponseSchema = z.strictObject({
  authorizationUrl: z.url(),
})

/** Validates an {@link ExchangeEndUserAuthorization}. */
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

/** Validates an {@link EndUserIdentityExchange}. */
export const endUserIdentityExchangeSchema = z.strictObject({
  environmentId: identifierSchema,
  externalSubjectId: identifierSchema,
  exchangeToken: z.string().startsWith("lnx_"),
  dpopNonce: z.string().min(32).max(256),
  expiresAt: timestampSchema,
})

/** Validates a {@link CreateEndUserSession}. */
export const createEndUserSessionSchema = z.strictObject({
  exchangeToken: z.string().startsWith("lnx_").max(256),
})

/** Validates an {@link EndUserSessionCredential}. */
export const endUserSessionCredentialSchema = z.strictObject({
  accessToken: z.string().startsWith("lnu_"),
  tokenType: z.literal("DPoP"),
  dpopNonce: z.string().min(32).max(256),
  expiresAt: timestampSchema,
})

/**
 * Validates the headers of every end-user call: `Authorization: DPoP <token>`,
 * a DPoP proof and an optional `Origin`.
 */
export const endUserSessionHeadersSchema = z.strictObject({
  authorization: z.string().startsWith("DPoP "),
  dpop: z.string().min(1).max(8192),
  origin: z.url().optional(),
})

/**
 * Validates the headers for creating a session: a DPoP proof and an optional
 * `Origin`.
 */
export const createEndUserSessionHeadersSchema = z.strictObject({
  dpop: z.string().min(1).max(8192),
  origin: z.url().optional(),
})

/**
 * Begins end-user sign-in: the Environment, your redirect URI and the PKCE
 * code challenge.
 */
export type StartEndUserAuthorization = z.infer<
  typeof startEndUserAuthorizationSchema
>
/**
 * Finishes sign-in with the returned `code` and `state` and the PKCE
 * `codeVerifier`.
 */
export type ExchangeEndUserAuthorization = z.infer<
  typeof exchangeEndUserAuthorizationSchema
>
/** The `authorizationUrl` to send the user to. */
export type EndUserAuthorizationResponse = z.infer<
  typeof endUserAuthorizationResponseSchema
>
/**
 * Short-lived `lnx_` exchange token. Trade it for a session with {@link
 * CreateEndUserSession}.
 */
export type EndUserIdentityExchange = z.infer<
  typeof endUserIdentityExchangeSchema
>
/** Turns an exchange token into a session. */
export type CreateEndUserSession = z.infer<typeof createEndUserSessionSchema>
/**
 * Session access token (`lnu_`), tied to the client's DPoP key, with its nonce
 * and expiry. It is useless without a matching proof.
 */
export type EndUserSessionCredential = z.infer<
  typeof endUserSessionCredentialSchema
>
