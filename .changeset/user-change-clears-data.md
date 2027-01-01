---
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

Security: when a different user signs in on the same `LineaUser`, `useApprovalRequests`, `useConversation`, `useExecution`, `useDecision` and the CopilotKit adapter no longer show the previous user's data, including answers that arrive late. The same user signing in again keeps it.

`LineaUser` has a new `session.onUserChange(listener)`, so you can do the same for data you load yourself. A call that was waiting to retry when the user changed now rejects with `LineaUserSessionError` (`session_expired`) instead of being sent as the new user.
