---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

`Linea`, `LineaEnvironment` and `LineaOperator` take a `fetch` option.

`@linealabs/sdk/testing` is new: `createFakeEnvironment` returns a `LineaEnvironment` answered from memory, so code that uses it can be tested without a server.
