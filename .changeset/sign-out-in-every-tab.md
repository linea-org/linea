---
"@linealabs/sdk": patch
"@linealabs/sdk-react": patch
---

Security: signing out, or signing someone else in, in one browser tab now ends the earlier user's session in every other tab of the app. Before, another tab kept showing that user's requests as "Reconnecting", could write their ended session back to storage, and could send a call from their page as the next user.

- `session.onUserChange` also fires for a sign-out or sign-in in another tab, so the hooks and components clear there too. A call from a tab that has not heard yet rejects with `LineaUserSessionError` and is not sent.
- `session.revoke()` removes the stored session when it starts, not when the API has answered. A tab closed during a slow sign-out is no longer signed in when it is opened again.
- Two tabs that refresh the session together send one request, and other calls wait until it is answered. Before, a call sent during a refresh, also in a single tab, could make the API end the session in every tab. A call that has waited 15 seconds rejects with `LineaUserNetworkError` and is not sent. A refresh without an answer fails after 30 seconds.
- **Everyone signs in once more after this update.** The session is stored under a new name, so that a tab still running the earlier version cannot bring back a user who signed out. The client removes the earlier record and its key at the next sign-in or sign-out. Ask users to reload tabs they left open.
- In Firefox, a second tab gets live updates too. Before, its event stream waited until the first tab closed.
- The client reads its storage before each call instead of once. This includes a `storage` you pass yourself, so its `getItem` must return the latest value and its `setItem` and `removeItem` must reject when they fail.
