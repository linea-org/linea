---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

Cancelling an Execution now sends an `execution.cancelled` event on the event stream and to webhooks, with `data.status` set to `cancelled`. `useExecution` follows it, and the fake Environment in `@linealabs/sdk/testing` emits it.
