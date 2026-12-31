import type { ConnectionAuthorizationFailureReason } from "@linealabs/protocol/resources"

/**
 * A message for each `failureReason`. An `expired` attempt has none, so use the
 * `expired` message.
 */
export const connectionFailureMessages: Readonly<
  Record<ConnectionAuthorizationFailureReason, string>
> = {
  consent_denied: "You didn't give access. Try again if you want to connect.",
  scope_mismatch:
    "Not all permissions were granted as requested. Try again and leave every box ticked.",
  account_not_accepted:
    "This account can't be used. Verify its email, or sign in with the account you connected before.",
  expired: "This took too long. Start again.",
  provider_error: "The provider isn't responding properly. Try again later.",
  configuration_error:
    "This connection isn't set up correctly. Contact support.",
  unknown: "Something went wrong. Try again.",
}
