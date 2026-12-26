---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

A failed Execution can now say why. `error.code` is one of the new `executionErrorCodes`, `error.failedStep` names the step that failed, and `Execution.approval` reports the pending or newest Approval Request with its outcome. `@linealabs/sdk` and `@linealabs/sdk/user` export `executionErrorCodes`, `isExecutionErrorCode` and the `ExecutionErrorCode` type.
