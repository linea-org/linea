// PROPOSED, not part of the Linea SDK. In a real app your server says who the user is. Here there are two demo
// people and no sign-in: the chat is always Nadia, and the team page is always Sam.
import {
  LineaUser,
  LineaUserApiError,
  LineaUserSessionError,
} from "@linealabs/sdk/user"

// The simulated API has one Environment.
const environmentId = "80000000-0000-4000-8000-000000000008"

export function chatClient(): LineaUser {
  return new LineaUser({ environmentId, baseUrl: location.origin })
}

/** The team has an API of its own, so its session and its requests stay apart from the chat's. */
export function teamClient(): LineaUser {
  const baseUrl = `${location.origin}/team-api`
  return new LineaUser({
    environmentId,
    baseUrl,
    // The SDK keeps only the origin of `baseUrl` when it makes a request.
    fetch: (input, init) => {
      const { pathname, search } = new URL(
        input instanceof Request ? input.url : input
      )
      return fetch(`${baseUrl}${pathname}${search}`, init)
    },
  })
}

export async function signIn(client: LineaUser): Promise<void> {
  const { authorizationUrl } = await client.session.startAuthorization({
    redirectUri: `${location.origin}/`,
  })
  await client.session.completeAuthorization({
    code: "prototype-authorization-code",
    state: new URL(authorizationUrl).searchParams.get("state") ?? "",
  })
}

export function isSignedOut(cause: unknown): boolean {
  return (
    cause instanceof LineaUserSessionError ||
    (cause instanceof LineaUserApiError && cause.status === 401)
  )
}
