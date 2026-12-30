---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

A backend can now read a Conversation's Messages with an Environment key that has the `conversations:read` scope. `LineaEnvironment` has `messages.list(conversationId)`, with the same paging as the other lists, and the fake Environment in `@linealabs/sdk/testing` saves the Messages of a chat run. The API you call has to support it.
