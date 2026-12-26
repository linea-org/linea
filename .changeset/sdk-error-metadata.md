---
"@linealabs/sdk": patch
---

`LineaError` now exposes `code`, `status` and `endpoint` where an error has them, and a refused session refresh keeps the API error's `status` and `endpoint`. A protocol error for an invalid Execution now names the failing field instead of `response body`. The remaining SDK samples pass `baseUrl`.
