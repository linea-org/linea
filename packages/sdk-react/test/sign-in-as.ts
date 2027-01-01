import type { LineaUser } from "@linealabs/sdk/user"
import { http, HttpResponse } from "msw"
import {
  apiBaseUrl,
  authorizationState,
  environmentId,
  firstNonce,
  server,
  sessionNonce,
} from "./server.js"

export const otherSubjectId = "91000000-0000-4000-8000-000000000009"
export const revokeUrl = `${apiBaseUrl}/v1/user-sessions/current`
const firstToken = `lnu_${"a".repeat(32)}`

export function deferred<T>(): {
  promise: Promise<T>
  resolve: (value: T) => void
} {
  let complete: (value: T) => void = () => undefined
  const promise = new Promise<T>((resolve) => {
    complete = resolve
  })
  return { promise, resolve: (value) => complete(value) }
}

// True for a call by the user the client was first signed in as.
export function isFirstUser(request: Request): boolean {
  return request.headers.get("authorization") === `DPoP ${firstToken}`
}

export async function signInAs(
  client: LineaUser,
  subject: string
): Promise<void> {
  server.use(
    http.post(`${apiBaseUrl}/v1/user-sessions/exchange`, () =>
      HttpResponse.json(
        {
          environmentId,
          externalSubjectId: subject,
          exchangeToken: `lnx_${"e".repeat(32)}`,
          dpopNonce: firstNonce,
          expiresAt: "2099-01-01T00:00:00.000Z",
        },
        { status: 201 }
      )
    ),
    http.post(`${apiBaseUrl}/v1/user-sessions`, () =>
      HttpResponse.json(
        {
          accessToken: `lnu_${"b".repeat(32)}`,
          tokenType: "DPoP",
          dpopNonce: sessionNonce,
          expiresAt: "2099-01-01T00:00:00.000Z",
        },
        { status: 201 }
      )
    )
  )
  await client.session.startAuthorization({
    redirectUri: "https://app.example/callback",
  })
  await client.session.completeAuthorization({
    code: "provider-authorization-code",
    state: authorizationState,
  })
}
