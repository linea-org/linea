---
"@linealabs/protocol": patch
"@linealabs/sdk": patch
---

The shared Connection operations and `GET /v1/audit-events` now list `rate_limited` (429) among their documented errors, like the other operations that take a workspace API key or a dashboard session.
