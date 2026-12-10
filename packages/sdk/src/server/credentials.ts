const environmentKeyPrefix = "lin_env_"
const workspaceKeyPrefix = "lin_"
const keyCharacters = /^[A-Za-z0-9_-]+$/
// Anything below space, DEL, and anything outside ASCII cannot appear in a header value.
const cookieCharacters = /^[\x20-\x7e]+$/
const credentialType: unique symbol = Symbol("linea.serverCredentialType")

/**
 * An Environment key that {@link environmentKey} has checked. A workspace key
 * cannot take its place by mistake.
 */
export type EnvironmentKey = {
  readonly value: string
  readonly [credentialType]: "environment"
}

export type WorkspaceKey = {
  readonly value: string
  readonly [credentialType]: "workspace"
}

// Messages describe the expected format and never repeat the value that was rejected.
/**
 * Checks an Environment key (`lin_env_...`) and wraps it for {@link
 * LineaEnvironment}.
 *
 * @throws {Error} The value is not shaped like an Environment key. The message
 * never repeats the value.
 */
export function environmentKey(value: string): EnvironmentKey {
  if (
    typeof value !== "string" ||
    !value.startsWith(environmentKeyPrefix) ||
    value.length === environmentKeyPrefix.length
  ) {
    throw new Error(`Environment keys must start with ${environmentKeyPrefix}`)
  }
  if (!keyCharacters.test(value)) {
    throw new Error(
      "Environment keys may contain only letters, digits, underscores and hyphens"
    )
  }
  const credential: EnvironmentKey = {
    value,
    [credentialType]: "environment",
  }
  return Object.freeze(credential)
}

export function workspaceKey(value: string): WorkspaceKey {
  if (typeof value !== "string") {
    throw new TypeError(`Workspace keys must start with ${workspaceKeyPrefix}`)
  }
  if (value.startsWith(environmentKeyPrefix))
    throw new Error("Environment keys cannot authenticate a Workspace client")
  if (
    !value.startsWith(workspaceKeyPrefix) ||
    value.length === workspaceKeyPrefix.length
  ) {
    throw new Error(`Workspace keys must start with ${workspaceKeyPrefix}`)
  }
  if (!keyCharacters.test(value)) {
    throw new Error(
      "Workspace keys may contain only letters, digits, underscores and hyphens"
    )
  }
  const credential: WorkspaceKey = { value, [credentialType]: "workspace" }
  return Object.freeze(credential)
}

/** Checks that a session cookie can be sent as a `Cookie` header, without repeating it in the error. */
export function sessionCookieValue(value: string): string {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    !cookieCharacters.test(value)
  ) {
    throw new Error(
      "A session cookie must be a non-empty string of printable ASCII characters"
    )
  }
  return value
}
