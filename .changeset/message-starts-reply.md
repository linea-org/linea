---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": patch
---

Sending a Message as an end user now starts the Workflow that replies to it. The Message's `executionId` is that Execution, and the operation can also answer `workflow_start_not_allowed` and `workflow_binding_incompatible`.
