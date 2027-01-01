---
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

Security: `useApprovalRequests`, `useConversation`, `useExecution`, `useDecision` and the CopilotKit adapter no longer show a user's data after they sign out with `session.revoke()`, or after a different user signs in on the same `LineaUser`. Answers that arrive late are ignored too. A session that only expires keeps the data, and the same user signing in again carries on with it.

`LineaUser` has a new `session.onUserChange(listener)`, so you can do the same for data you load yourself. From the moment `session.revoke()` is called, other calls reject with `LineaUserSessionError` (`session_unavailable`) and `session.get()` returns `undefined`, without waiting for the API. A call that was waiting to retry when a different user signed in rejects with `session_expired` instead of being sent as the new user.
