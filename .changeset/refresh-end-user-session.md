---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

An End User session can now be refreshed. `POST /v1/user-sessions/current/refresh` (`refreshEndUserSession`) swaps the current session for a new one on the same DPoP key and returns the same credential as creating a session. It works only while the current session is valid, and the API limits how long one sign-in can be extended. `LineaUser` has a new `session.refresh()`: concurrent calls share one request, the new token, nonce and expiry replace the old ones in one storage write, and a refused refresh removes the session and rejects with `LineaUserSessionError` (`session_expired`, with the API error as `cause`). `useApprovalRequests` and `useDecision` refresh the session in the last minute before it expires. New error codes: `session_rotated` and `session_refresh_limit_reached`, both 401.
