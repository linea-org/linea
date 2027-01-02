---
"@linealabs/sdk": patch
"@linealabs/sdk-react": patch
---

Security: signing out, or signing someone else in, in one browser tab now ends the earlier user's session in every other tab of the app. Before, another tab kept showing that user's requests as "Reconnecting", could write their ended session back to storage, and could send a call from their page as the next user.

- `session.onUserChange` also fires for a sign-out or sign-in in another tab, so the hooks and components clear there too. A call from a tab that has not heard yet rejects with `LineaUserSessionError` and is not sent.
- `session.revoke()` removes the stored session when it starts, not when the API has answered. A tab closed during a slow sign-out is no longer signed in when it is opened again.
- Two tabs that refresh the session together send one request. Before, the second was refused and signed the user out of both.
- The client reads its storage before each call instead of once. This includes a `storage` you pass yourself.
