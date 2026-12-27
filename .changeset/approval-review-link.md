---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

A pending Approval Request that a workspace member decides can now be handed to them. `Execution.approval` carries an optional `reviewUrl`, the page in Linea where they decide it, and `expiresAt`, and the `approval_request.created` webhook carries the same `reviewUrl`. The fields are absent until the API you call sends them.
