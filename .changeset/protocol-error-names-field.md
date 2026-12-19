---
"@linealabs/sdk": patch
---

`LineaProtocolError` and `LineaUserProtocolError` now name the first field that failed validation in the message, for example `Invalid protocol response from /workspace/executions/exec-1 (execution: Invalid input: expected object, received undefined)`.
