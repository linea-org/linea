import { LineaUserClient } from "@linealabs/sdk/user"
import { memoryPlatform } from "./memory-platform.js"
import { apiBaseUrl, environmentId, authorizationState } from "./server.js"

type FetchOverride = (
  input: Parameters<typeof fetch>[0],
  init: RequestInit | undefined
) => Promise<Response> | undefined

// The signal is dropped for the mock server; an override can answer a request itself and keep it.
export async function authenticatedClient(
  override?: FetchOverride
): Promise<LineaUserClient> {
  const client = new LineaUserClient({
    environmentId,
    baseUrl: apiBaseUrl,
    ...memoryPlatform(),
    fetch: (input, init) =>
      override?.(input, init) ?? fetch(input, { ...init, signal: undefined }),
  })
  await client.startAuthorization({
    redirectUri: "https://app.example/callback",
  })
  await client.completeAuthorization({
    code: "provider-authorization-code",
    state: authorizationState,
  })
  return client
}
