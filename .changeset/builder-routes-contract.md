---
"@linealabs/protocol": minor
"@linealabs/sdk": minor
"@linealabs/sdk-react": minor
---

The routes behind `linea.workflows`, `linea.executions` and `linea.signals` are now part of the public protocol and the OpenAPI file, and `workflowGraphSchema` is exported so a graph can be checked before it is sent.

`LineaApiError.code` is now set on those calls, from the status when the API sends no code. Every 403 without a code of its own is `scope_denied`, so read `message` for the reason.

A Workflow Execution type no longer lists `leasedBy`, `leaseExpiresAt` or `enqueueAttempts`, which describe the worker and not the run.
