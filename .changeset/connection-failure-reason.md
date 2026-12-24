---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

A failed Connection authorization now says why. `getAuthorization` returns `failureReason`, one of seven fixed codes, and `@linealabs/sdk/user` exports `connectionFailureMessages` with a message to show the user for each.
